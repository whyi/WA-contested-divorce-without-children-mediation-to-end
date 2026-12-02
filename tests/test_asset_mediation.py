import unittest
import asyncio
from io import BytesIO
from copy import deepcopy
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import patch

from fastapi import HTTPException, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from openpyxl import Workbook

from app.asset_mediation import (
    get_mediation_state, record_download, update_mediation_state, MediationUpdate,
    upload_counteroffer,
)
from app.asset_overview import OverviewScenarioExport
from app.models import Case, Document, SettlementNegotiationAttempt
import test_attachment_limits as quota_fixtures
from test_documents import create_legacy_doc


class AssetMediationTests(unittest.TestCase):
    def setUp(self) -> None:
        quota_fixtures.AttachmentLimitTests.setUp(self)
        self.user.attempt_plan = "pro"
        for target in ("app.asset_mediation.storage", "app.main.storage"):
            item = patch(target, self.storage)
            item.start()
            self.addCleanup(item.stop)
        for target in ("app.asset_mediation._require_real_case_exports", "app.main._require_real_case_exports"):
            item = patch(target)
            item.start()
            self.addCleanup(item.stop)
        self.case.metadata_json = {"asset_overview": {
            "revision": 1, "overview": {"snapshots": [
                {"date": date, "balances": [
                    {"category": category, "you_cents": value if index == 0 else 0, "other_cents": value if index == 0 else 0}
                    for index, category in enumerate(("Home equity", "Retirement accounts", "Cash and savings", "Vehicles", "Debt"))
                ]}
                for date, value in (("2020-01-01", 10000), ("2023-01-01", 50000))
            ]},
        }}
        self.db.commit()
        self.selection = OverviewScenarioExport.model_validate({
            "expected_revision": 1, "attempt_ordinal": 1, "start_date": "2020-01-01",
            "end_date": "2023-01-01", "community_share_bps": 5000,
        })

    def tearDown(self) -> None:
        quota_fixtures.AttachmentLimitTests.tearDown(self)

    def state(self, ordinal=1):
        return get_mediation_state(self.case.id, ordinal, Response(), self.user, self.db)

    def update(self, action, ordinal=1, **extra):
        return update_mediation_state(
            self.case.id, MediationUpdate(
                expected_revision=self.state(ordinal).revision, attempt_ordinal=ordinal,
                action=action, **extra,
            ), Response(), self.user, self.db,
        )

    def send(self):
        for format in ("docx", "xlsx"):
            record_download(self.db, self.case, self.selection, format)
        return self.update("sent", selection=self.selection, confirm=True)

    def upload(self, document_id, name, content, overwrite=None):
        return asyncio.run(upload_counteroffer(
            self.case.id, 1, document_id, UploadFile(filename=name, file=BytesIO(content)),
            self.user, self.db, overwrite,
        ))

    def test_reopened_case_continues_within_plan_and_preserves_old_snapshot(self):
        from app.case_lifecycle import close_case, CaseCloseRequest, reopen_case

        self.user.attempt_plan = "essential"
        self.send()
        self.update("response", outcome="accepted")
        self.update("complete", confirm=True)
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        locked_at = self.case.attempts_locked_at
        reopen_case(self.case.id, self.user, self.db)
        self.update("response_outcome", outcome="rejected")
        result = self.update("continue")
        self.assertEqual(result.attempt_ordinal, 2)
        self.assertFalse(result.attempts_locked)
        self.assertEqual(self.case.attempts_locked_at, locked_at)
        self.assertEqual(attempt.frozen_snapshot_json, snapshot)
        self.assertTrue(self.state(1).attempts_locked)
        self.assertFalse(self.state(2).attempts_locked)
        with self.assertRaises(HTTPException):
            self.update("response_outcome", ordinal=1, outcome="accepted")
        with self.assertRaises(HTTPException):
            record_download(self.db, self.case, self.selection, "docx")
        next_selection = self.selection.model_copy(update={"attempt_ordinal": 2})
        record_download(self.db, self.case, next_selection, "docx")
        record_download(self.db, self.case, next_selection, "xlsx")
        self.update("sent", ordinal=2, selection=next_selection, confirm=True)
        self.update("response", ordinal=2, outcome="rejected")
        self.assertEqual(self.update("continue", ordinal=2).attempt_ordinal, 3)
        self.user.attempt_plan = "essential"
        self.db.commit()
        close_case(self.case.id, CaseCloseRequest(), self.user, self.db)
        reopen_case(self.case.id, self.user, self.db)
        self.assertTrue(self.state(3).attempts_locked)

    def test_reopened_case_cannot_continue_beyond_plan(self):
        from app.case_lifecycle import reopen_case

        self.user.attempt_plan = "free"
        self.send()
        self.update("response", outcome="accepted")
        self.update("complete", confirm=True)
        reopen_case(self.case.id, self.user, self.db)
        self.update("response_outcome", outcome="counteroffer")
        with self.assertRaises(HTTPException) as error:
            self.update("continue")
        self.assertEqual(error.exception.status_code, 403)
        self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 1)

    def test_reopened_stopped_case_can_continue_without_rewriting_response(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="rejected", notes="Preserved")
        self.update("stop", confirm=True)
        original = deepcopy(self.case.metadata_json["asset_mediation"]["1"])
        reopen_case(self.case.id, self.user, self.db)
        with self.assertRaises(HTTPException) as error:
            self.update("continue", notes="Replace")
        self.assertEqual(error.exception.status_code, 422)
        self.assertEqual(self.case.metadata_json["asset_mediation"]["1"], original)
        self.assertEqual(self.update("continue").attempt_ordinal, 2)
        self.assertEqual(self.case.metadata_json["asset_mediation"]["1"], original)

    def test_delivery_requires_both_current_downloads_and_freezes_real_snapshot_idempotently(self):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as error:
            self.update("sent", selection=self.selection, confirm=True)
        self.assertEqual(error.exception.status_code, 409)
        record_download(self.db, self.case, self.selection, "docx")
        with self.assertRaises(HTTPException):
            self.update("sent", selection=self.selection, confirm=True)
        record_download(self.db, self.case, self.selection, "xlsx")
        self.assertTrue(self.update("sent", selection=self.selection, confirm=True).sent)
        self.assertTrue(self.update("sent", selection=self.selection, confirm=True).sent)
        attempts = self.db.scalars(select(SettlementNegotiationAttempt)).all()
        self.assertEqual(len(attempts), 1)
        self.assertIsNotNone(attempts[0].sent_confirmed_at)
        self.assertIsNotNone(attempts[0].frozen_at)
        self.assertEqual(attempts[0].frozen_snapshot_json["case_profile"]["metadata"]["asset_overview"]["revision"], 1)
        self.assertFalse(attempts[0].frozen_snapshot_json["externally_sent"])

    def test_delivery_captures_existing_manual_intake_in_frozen_profile_without_rewriting_it_later(self):
        self.case.wizard_intake_json = {"finances":[
            {"id":"manual", "kind":"asset", "description":"Entered savings",
             "amount":"123.45", "acquired_date":"2022-01-01"},
        ]}
        self.db.commit()
        self.send()
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        captured = deepcopy(attempt.frozen_snapshot_json)
        rows = captured["case_profile"]["metadata"]["asset_overview"]["overview"]["intake_assets"]
        self.assertEqual((rows[0]["name"], rows[0]["amount_cents"], rows[0]["as_of_date"]),
                         ("Entered savings", 12345, "2022-01-01"))
        self.case.wizard_intake_json = {"finances":[]}
        self.db.commit()
        self.assertEqual(attempt.frozen_snapshot_json, captured)

    def test_changed_selection_resets_download_receipts_and_stale_values_cannot_be_sent(self):
        from fastapi import HTTPException
        record_download(self.db, self.case, self.selection, "docx")
        changed = self.selection.model_copy(update={"community_share_bps": 5500})
        record_download(self.db, self.case, changed, "xlsx")
        self.assertEqual(self.state().downloaded_formats, ["xlsx"])
        with self.assertRaises(HTTPException):
            self.update("sent", selection=changed, confirm=True)
        record_download(self.db, self.case, changed, "docx")
        metadata = deepcopy(self.case.metadata_json)
        metadata["asset_overview"]["revision"] = 2
        self.case.metadata_json = metadata
        self.db.commit()
        with self.assertRaises(HTTPException) as error:
            self.update("sent", selection=changed, confirm=True)
        self.assertEqual(error.exception.status_code, 409)
        self.assertFalse(self.state().sent)

    def test_plan_limits_preserve_work_and_block_creation(self):
        self.user.attempt_plan = "essential"
        self.send()
        self.assertEqual(self.state().attempt_limit, 3)
        for ordinal in range(1, 4):
            self.update("response", ordinal=ordinal, outcome="rejected")
            if ordinal == 3:
                before = deepcopy(self.case.metadata_json)
                with self.assertRaises(HTTPException) as error:
                    self.update("continue", ordinal=ordinal)
                self.assertEqual(error.exception.status_code, 403)
                self.assertEqual(self.case.metadata_json, before)
                self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 3)
                break
            self.assertEqual(self.update("continue", ordinal=ordinal).attempt_ordinal, ordinal + 1)
            self.selection = self.selection.model_copy(update={"attempt_ordinal": ordinal + 1})
            for format in ("docx", "xlsx"):
                record_download(self.db, self.case, self.selection, format)
            self.update("sent", ordinal=ordinal + 1, selection=self.selection, confirm=True)
        self.user.attempt_plan = "pro"
        self.db.commit()
        self.assertEqual(self.state(3).attempt_limit, 10)
        self.assertEqual(self.update("continue", ordinal=3).attempt_ordinal, 4)

    def assert_limit_blocks_next(self, plan, ordinal):
        self.user.attempt_plan = plan
        self.send()
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        attempt.attempt_ordinal = ordinal
        state = self.state(1)
        state.attempt_ordinal = ordinal
        state.outcome = "counteroffer"
        state.selection = self.selection.model_copy(update={"attempt_ordinal": ordinal})
        from app.asset_mediation import _save
        _save(self.case, state)
        self.db.commit()
        with self.assertRaises(HTTPException) as error:
            self.update("continue", ordinal=ordinal)
        self.assertEqual(error.exception.status_code, 403)
        self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 1)

    def test_pro_tenth_attempt_blocks_eleventh(self):
        self.assert_limit_blocks_next("pro", 10)

    def test_free_attempt_blocks_second(self):
        self.assert_limit_blocks_next("free", 1)

    def test_paid_continuation_creates_one_next_attempt_and_preserves_prior_response(self):
        self.send()
        self.update("response", outcome="counteroffer", notes="Received proposal " * 10)
        next_state = self.update("continue")
        self.assertEqual(next_state.attempt_ordinal, 2)
        self.assertEqual(next_state.notes, "Received proposal " * 10)
        retry = self.update("continue")
        self.assertEqual(retry.attempt_ordinal, 2)
        attempts = self.db.scalars(select(SettlementNegotiationAttempt).order_by(SettlementNegotiationAttempt.attempt_ordinal)).all()
        self.assertEqual(len(attempts), 2)
        self.assertEqual(attempts[1].predecessor_id, attempts[0].id)
        self.assertIsNone(attempts[1].frozen_at)
        self.assertEqual(self.state(1).outcome, "counteroffer")

    def test_accepted_completion_and_rejection_stop_preserve_data_and_close_case(self):
        self.send()
        self.update("response", outcome="accepted")
        self.assertTrue(self.update("complete", confirm=True).completed)
        self.assertTrue(self.update("complete", confirm=True).completed)
        self.assertEqual(self.case.status, "finalized")
        self.assertEqual(self.case.closed_reason, "accepted")
        self.assertIsNotNone(self.case.attempts_locked_at)
        self.assertIn("asset_overview", self.case.metadata_json)

    def test_return_to_attempt_clears_acceptance_without_changing_sent_proposal_or_files(self):
        self.send()
        self.update("response", outcome="accepted", notes="Retained response notes")
        self.upload(uuid4(), "agreement.pdf", quota_fixtures.PDF)
        before = self.state()
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        payload = MediationUpdate(
            action="reset_response", attempt_ordinal=1, expected_revision=before.revision,
        )
        for _ in range(2):
            cleared = update_mediation_state(self.case.id, payload, Response(), self.user, self.db)
            self.assertIsNone(cleared.outcome)
            self.assertTrue(cleared.sent)
            self.assertEqual(cleared.notes, before.notes)
            self.assertEqual(cleared.accepted_document_ids, before.accepted_document_ids)
            self.assertEqual(cleared.selection, before.selection)
            self.assertEqual(cleared.downloaded_formats, before.downloaded_formats)
        self.assertEqual(attempt.frozen_snapshot_json, snapshot)
        self.assertIsNotNone(attempt.sent_confirmed_at)
        self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 1)
        self.assertIsNone(self.case.attempts_locked_at)

    def test_reopened_return_to_attempt_retains_locks_and_response_only_editing(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="accepted")
        self.update("complete", confirm=True)
        with self.assertRaises(HTTPException) as error:
            self.update("reset_response")
        self.assertEqual(error.exception.status_code, 409)
        reopen_case(self.case.id, self.user, self.db)
        locked_at = self.case.attempts_locked_at
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        cleared = self.update("reset_response")
        self.assertIsNone(cleared.outcome)
        self.assertTrue(cleared.completed)
        self.assertTrue(cleared.attempts_locked)
        self.assertEqual(self.update("response_outcome", outcome="rejected").outcome, "rejected")
        self.assertEqual(self.case.attempts_locked_at, locked_at)
        self.assertEqual(attempt.frozen_snapshot_json, snapshot)
        for action in ("response", "sent"):
            with self.assertRaises(HTTPException) as error:
                self.update(action, outcome="accepted", confirm=True)
            self.assertEqual(error.exception.status_code, 409)

    def test_acceptance_reset_rejects_nonaccepted_stale_historical_and_proposal_changes(self):
        self.send()
        with self.assertRaises(HTTPException):
            self.update("reset_response")
        self.update("response", outcome="accepted")
        revision = self.state().revision
        with self.assertRaises(HTTPException) as error:
            update_mediation_state(
                self.case.id, MediationUpdate(
                    action="reset_response", attempt_ordinal=1, expected_revision=revision - 1,
                ), Response(), self.user, self.db,
            )
        self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            self.update("reset_response", notes="Do not overwrite")
        self.assertEqual(error.exception.status_code, 422)
        with patch("app.asset_mediation.latest_attempt", return_value=SimpleNamespace(attempt_ordinal=2)):
            with self.assertRaises(HTTPException) as error:
                self.update("reset_response")
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.state().outcome, "accepted")

    def test_acceptance_reset_failure_keeps_the_saved_response(self):
        self.send()
        self.update("response", outcome="accepted")
        with patch.object(self.db, "commit", side_effect=SQLAlchemyError("Synthetic")):
            with self.assertRaises(HTTPException) as error:
                self.update("reset_response")
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(self.state().outcome, "accepted")

    def test_selection_acceptance_reset_updates_workspace_and_reopened_response_controls(self):
        from app.case_lifecycle import close_case_record, reopen_case
        from app.main import read_case_workspace
        from app.models import SettlementOfferResponse
        from app.offer_response import OfferSentConfirmation, reset_accepted_response

        self.send()
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        record = SettlementOfferResponse(
            case_id=self.case.id, selection_id=attempt.selection_id,
            user_id=self.user.id, user_id_snapshot=self.user.id, outcome="accepted",
        )
        self.db.add(record)
        close_case_record(self.db, self.case, self.user.id, "accepted")
        self.case.status = "finalized"
        self.db.commit()
        reopen_case(self.case.id, self.user, self.db)
        locked_at = self.case.attempts_locked_at
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        payload = OfferSentConfirmation(expected_attempt_revision=attempt.revision)
        with patch("app.offer_response._read_response", side_effect=lambda *args: SimpleNamespace(
            sent_confirmed=True, outcome=record.outcome, attachments=[],
        )):
            for _ in range(2):
                result = reset_accepted_response(
                    self.case.id, attempt.selection_id, payload, Response(), self.user, self.db,
                )
                self.assertIsNone(result.outcome)
        with patch("app.main._require_case", return_value=self.case):
            saved = read_case_workspace(self.case.id, Response(), self.db)
        self.assertIsNone(saved.accepted_offer_url)
        self.assertTrue(self.state().sent)
        self.assertTrue(self.state().completed)
        self.assertIsNone(self.state().outcome)
        self.assertEqual(self.update("response_outcome", outcome="accepted").outcome, "accepted")
        self.assertEqual(self.case.attempts_locked_at, locked_at)
        self.assertEqual(attempt.frozen_snapshot_json, snapshot)
        with patch("app.offer_response._read_response", return_value=SimpleNamespace(
            sent_confirmed=True, outcome=None, attachments=[],
        )):
            with self.assertRaises(HTTPException) as error:
                reset_accepted_response(
                    self.case.id, attempt.selection_id, payload, Response(), self.user, self.db,
                )
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.state().outcome, "accepted")

    def test_rejection_stop_uses_existing_reversible_closure(self):
        self.send()
        self.update("response", outcome="rejected")
        self.assertTrue(self.update("stop", confirm=True).stopped)
        self.assertTrue(self.update("stop", confirm=True).stopped)
        self.assertEqual(self.case.closed_reason, "stopped")
        self.assertIsNotNone(self.case.closed_at)
        self.assertIn("asset_overview", self.case.metadata_json)

    def test_stopped_case_reopens_without_unlocking_or_changing_saved_attempt(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="rejected", notes="Retain this response")
        stopped = self.update("stop", confirm=True)
        self.assertTrue(stopped.attempts_locked)
        snapshot = deepcopy(self.case.metadata_json)
        locked_at = self.case.attempts_locked_at
        reopen_case(self.case.id, self.user, self.db)
        for action in ("response", "response_outcome", "counteroffer_details", "sent"):
            with self.subTest(action=action), self.assertRaises(HTTPException) as error:
                self.update(action, outcome="counteroffer", notes="Do not save", confirm=True)
            self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            record_download(self.db, self.case, self.selection, "docx")
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.case.metadata_json, snapshot)
        self.assertEqual(self.case.attempts_locked_at, locked_at)
        self.assertTrue(self.state().stopped)

    def test_counteroffer_continuation_does_not_require_notes_or_attachment(self):
        self.send()
        self.update("response", outcome="counteroffer")
        result = self.update("continue")
        self.assertEqual(result.attempt_ordinal, 2)

    def test_itemized_counteroffer_saves_separately_and_preserves_frozen_proposal(self):
        row = {
            "key": "category:Home equity", "name": "Home equity", "kind": "asset",
            "category": "Home equity", "you_cents": 50000, "other_cents": 50000,
            "amount_cents": 100000,
        }
        self.selection = OverviewScenarioExport.model_validate({
            **self.selection.model_dump(mode="json"), "proposal_date": "2023-01-01",
            "proposal_rows": [row],
        })
        self.send()
        self.update("response", outcome="counteroffer", notes="Old notes remain")
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        frozen = deepcopy(attempt.frozen_snapshot_json)
        details = {"key": row["key"], "ownership": "Joint", "title_status": "joint",
                   "you_cents": 25000, "other_cents": 75000, "amount_cents": 100000}
        saved = self.update("counteroffer_row", counteroffer_row=details)
        self.assertEqual(saved.counteroffer_rows[0].model_dump(), details)
        self.assertEqual(saved.selection.proposal_rows[0].you_cents, 50000)
        self.assertEqual(saved.notes, "Old notes remain")
        self.assertEqual(attempt.frozen_snapshot_json, frozen)
        with self.assertRaises(HTTPException):
            self.update("response", outcome="accepted", counteroffer_row=details)
        self.assertEqual(self.state().outcome, "counteroffer")
        for invalid in (
            {**details, "key": "category:Unknown"},
            {**details, "you_cents": 25001},
            {**details, "you_cents": -1, "other_cents": 100001},
        ):
            with self.assertRaises(HTTPException):
                self.update("counteroffer_row", counteroffer_row=invalid)
            self.assertEqual(self.state().counteroffer_rows[0].model_dump(), details)
        self.update("continue")
        self.assertEqual(self.state(1).counteroffer_rows[0].model_dump(), details)
        with self.assertRaises(HTTPException):
            self.update("counteroffer_row", ordinal=1, counteroffer_row=details)

    def test_legacy_counteroffer_copies_reference_once_without_altering_old_proposal(self):
        self.send()
        self.update("response", outcome="counteroffer")
        basis = [{"key":"category:Home equity", "name":"Home equity", "kind":"asset",
                  "category":"Home equity", "you_cents":50000, "other_cents":50000,
                  "amount_cents":100000}]
        details = {"key":"category:Home equity", "you_cents":25000, "other_cents":75000,
                   "amount_cents":100000, "ownership":None, "title_status":None}
        with self.assertRaises(HTTPException):
            self.update("counteroffer_row", counteroffer_row=details,
                        counteroffer_basis=[{**basis[0], "key":"category:Unknown"}])
        saved = self.update("counteroffer_row", counteroffer_row=details, counteroffer_basis=basis)
        self.assertEqual(saved.counteroffer_basis[0].you_cents, 50000)
        self.assertEqual(saved.selection.proposal_rows, [])
        with self.assertRaises(HTTPException):
            self.update("counteroffer_row", counteroffer_row=details, counteroffer_basis=basis)
        self.assertEqual(self.state().counteroffer_rows[0].other_cents, 75000)

    def test_counteroffer_continuation_accepts_saved_file_without_long_notes(self):
        self.send()
        self.update("response", outcome="counteroffer", notes="a")
        self.upload(uuid4(), "Counteroffer.pdf", quota_fixtures.PDF)
        self.assertEqual(self.update("continue").attempt_ordinal, 2)

    def test_reopened_accepted_case_can_close_again_without_unlocking_attempts(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="accepted")
        self.update("complete", confirm=True)
        locked_at = self.case.attempts_locked_at
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        reopen_case(self.case.id, self.user, self.db)
        self.assertIsNone(self.case.closed_at)
        with self.assertRaises(HTTPException):
            self.update("complete", confirm=False)
        result = self.update("complete", confirm=True)
        self.assertTrue(result.completed)
        self.assertIsNotNone(self.case.closed_at)
        self.assertEqual(self.case.status, "finalized")
        self.assertEqual(self.case.closed_reason, "accepted")
        self.assertEqual(self.case.attempts_locked_at, locked_at)
        self.assertEqual(attempt.frozen_snapshot_json, snapshot)
        with self.assertRaises(HTTPException):
            self.update("response", outcome="accepted")

    def test_accepted_closure_keeps_all_attempts_read_only_after_reopen(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="accepted")
        completed = self.update("complete", confirm=True)
        self.assertTrue(completed.attempts_locked)
        self.assertIsNotNone(self.case.attempts_locked_at)

        reopen_case(self.case.id, self.user, self.db)
        self.assertTrue(self.state().attempts_locked)
        with self.assertRaises(HTTPException) as error:
            self.update("response", outcome="accepted")
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 1)

    def test_reopened_outcome_changes_preserve_notes_and_proposal_locks(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="accepted", notes="Retain these saved notes")
        self.update("complete", confirm=True)
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        locked_at = self.case.attempts_locked_at
        with self.assertRaises(HTTPException):
            self.update("response_outcome", outcome="rejected")
        reopen_case(self.case.id, self.user, self.db)
        for outcome in ("rejected", "counteroffer", "accepted"):
            result = self.update("response_outcome", outcome=outcome)
            self.assertEqual(self.state().outcome, outcome)
            self.assertEqual(result.notes, "Retain these saved notes")
            self.assertTrue(result.completed)
            self.assertTrue(result.attempts_locked)
            self.assertEqual(attempt.frozen_snapshot_json, snapshot)
            self.assertEqual(self.case.attempts_locked_at, locked_at)
            for action in ("stop", "response", "sent"):
                with self.assertRaises(HTTPException):
                    self.update(action, outcome=outcome, confirm=True)
        self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 1)
        self.assertTrue(self.update("complete", confirm=True).completed)
        self.assertIsNotNone(self.case.closed_at)

    def test_outcome_only_update_rejects_fields_and_stale_revision(self):
        from app.case_lifecycle import reopen_case

        with self.assertRaises(HTTPException):
            self.update("response_outcome", outcome="accepted")
        self.send()
        self.update("response", outcome="accepted")
        self.update("complete", confirm=True)
        reopen_case(self.case.id, self.user, self.db)
        for extra in ({"notes": ""}, {"document_ids": []}, {"selection": self.selection}, {"confirm": True}):
            with self.assertRaises(HTTPException) as error:
                self.update("response_outcome", outcome="rejected", **extra)
            self.assertEqual(error.exception.status_code, 422)
            self.assertEqual(self.state().outcome, "accepted")
        revision = self.state().revision
        self.update("response_outcome", outcome="counteroffer")
        with self.assertRaises(HTTPException) as error:
            update_mediation_state(
                self.case.id, MediationUpdate(expected_revision=revision, attempt_ordinal=1,
                    action="response_outcome", outcome="rejected"),
                Response(), self.user, self.db,
            )
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.state().outcome, "counteroffer")
        with self.assertRaises(HTTPException) as error:
            update_mediation_state(
                self.case.id, MediationUpdate(expected_revision=self.state().revision, attempt_ordinal=1,
                    action="response_outcome", outcome="accepted"),
                Response(), self.stranger, self.db,
            )
        self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(self.state().outcome, "counteroffer")

    def test_reopened_counteroffer_restores_and_saves_details_without_unlocking_proposals(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="counteroffer", notes="Original counteroffer")
        original_id = uuid4()
        self.upload(original_id, "Original.pdf", quota_fixtures.PDF)
        self.update("response", outcome="accepted", notes="Original counteroffer", document_ids=[original_id])
        self.update("complete", confirm=True)
        attempt = self.db.scalar(select(SettlementNegotiationAttempt))
        snapshot = deepcopy(attempt.frozen_snapshot_json)
        locked_at = self.case.attempts_locked_at
        reopen_case(self.case.id, self.user, self.db)
        restored = self.update("response_outcome", outcome="counteroffer")
        self.assertEqual(restored.notes, "Original counteroffer")
        self.assertEqual(restored.document_ids, [original_id])
        saved = self.update("counteroffer_details", notes="Revised counteroffer")
        self.assertEqual(saved.notes, "Revised counteroffer")
        self.assertEqual(saved.document_ids, [original_id])
        added_id = uuid4()
        self.upload(added_id, "Revised.pdf", quota_fixtures.PDF)
        self.assertEqual(self.state().document_ids, [original_id, added_id])
        self.assertEqual(self.state().notes, "Revised counteroffer")
        for action in ("sent", "response", "stop"):
            with self.assertRaises(HTTPException):
                self.update(action, outcome="counteroffer", confirm=True)
        self.assertEqual(attempt.frozen_snapshot_json, snapshot)
        self.assertEqual(self.case.attempts_locked_at, locked_at)
        self.assertEqual(len(self.db.scalars(select(SettlementNegotiationAttempt)).all()), 1)

    def test_outcome_only_update_rejects_historical_attempt(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="rejected")
        self.update("continue")
        self.selection = self.selection.model_copy(update={"attempt_ordinal": 2})
        for format in ("docx", "xlsx"):
            record_download(self.db, self.case, self.selection, format)
        self.update("sent", ordinal=2, selection=self.selection, confirm=True)
        self.update("response", ordinal=2, outcome="accepted")
        self.update("complete", ordinal=2, confirm=True)
        reopen_case(self.case.id, self.user, self.db)
        with self.assertRaises(HTTPException) as error:
            self.update("response_outcome", ordinal=1, outcome="accepted")
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.state(1).outcome, "rejected")
        with self.assertRaises(HTTPException) as error:
            self.update("counteroffer_details", ordinal=1, notes="Forbidden history edit")
        self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            self.upload(uuid4(), "Historical.pdf", quota_fixtures.PDF)
        self.assertEqual(error.exception.status_code, 409)

    def test_reopened_counteroffer_details_enforce_scope_revision_and_allowed_fields(self):
        from app.case_lifecycle import reopen_case

        with self.assertRaises(HTTPException):
            self.update("counteroffer_details", notes="Unsent")
        self.send()
        self.update("response", outcome="accepted", notes="Keep")
        self.update("complete", confirm=True)
        with self.assertRaises(HTTPException):
            self.update("counteroffer_details", notes="Closed")
        with self.assertRaises(HTTPException):
            self.upload(uuid4(), "Closed.pdf", quota_fixtures.PDF)
        reopen_case(self.case.id, self.user, self.db)
        for outcome in ("accepted", "rejected"):
            self.update("response_outcome", outcome=outcome)
            with self.assertRaises(HTTPException):
                self.update("counteroffer_details", notes="Wrong outcome")
            with self.assertRaises(HTTPException):
                self.upload(uuid4(), "Wrong outcome.pdf", quota_fixtures.PDF)
        self.update("response_outcome", outcome="counteroffer")
        with self.assertRaises(HTTPException) as error:
            self.update("counteroffer_details")
        self.assertEqual(error.exception.status_code, 422)
        for extra in ({"outcome": "accepted"}, {"document_ids": []}, {"selection": self.selection}, {"confirm": True}):
            with self.assertRaises(HTTPException) as error:
                self.update("counteroffer_details", notes="Invalid fields", **extra)
            self.assertEqual(error.exception.status_code, 422)
        revision = self.state().revision
        self.update("counteroffer_details", notes="Saved")
        for user, expected_revision, status in (
            (self.user, revision, 409), (self.stranger, self.state().revision, 404),
        ):
            with self.assertRaises(HTTPException) as error:
                update_mediation_state(
                    self.case.id, MediationUpdate(action="counteroffer_details", attempt_ordinal=1,
                        expected_revision=expected_revision, notes="Forbidden"),
                    Response(), user, self.db,
                )
            self.assertEqual(error.exception.status_code, status)
        self.assertEqual(self.state().notes, "Saved")
        with self.assertRaises(HTTPException) as error:
            asyncio.run(upload_counteroffer(
                self.case.id, 1, uuid4(), UploadFile(filename="Other.pdf", file=BytesIO(quota_fixtures.PDF)),
                self.stranger, self.db, None,
            ))
        self.assertEqual(error.exception.status_code, 404)

    def test_reopened_counteroffer_overwrite_cannot_change_other_case_materials(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="counteroffer", notes="Keep")
        original = uuid4()
        self.upload(original, "Counteroffer.pdf", quota_fixtures.PDF)
        self.update("response", outcome="accepted", notes="Keep", document_ids=[original])
        self.update("complete", confirm=True)
        reopen_case(self.case.id, self.user, self.db)
        self.update("response_outcome", outcome="counteroffer")
        replacement = uuid4()
        self.upload(replacement, "Counteroffer.pdf", quota_fixtures.PDF + b" revised", original)
        self.assertEqual(self.state().document_ids, [replacement])
        metadata = deepcopy(self.case.metadata_json)
        metadata["existing_offer"] = {"document_ids": [str(replacement)]}
        self.case.metadata_json = metadata
        self.db.commit()
        with self.assertRaises(HTTPException) as error:
            self.upload(uuid4(), "Counteroffer.pdf", quota_fixtures.PDF + b" again", replacement)
        self.assertEqual(error.exception.status_code, 409)
        self.assertIn("read-only case materials", error.exception.detail)
        self.assertIsNotNone(self.db.get(Document, replacement))
        self.assertEqual(self.state().document_ids, [replacement])

    def test_reopened_counteroffer_upload_preserves_quota_and_file_validation(self):
        from app.case_lifecycle import reopen_case

        self.send()
        self.update("response", outcome="counteroffer")
        for index in range(20):
            self.upload(uuid4(), f"Counteroffer {index}.pdf", quota_fixtures.PDF)
        document_ids = self.state().document_ids[:5]
        self.update("response", outcome="accepted", document_ids=document_ids)
        self.update("complete", confirm=True)
        reopen_case(self.case.id, self.user, self.db)
        self.update("response_outcome", outcome="counteroffer")
        for filename, content, status in (
            ("Extra.pdf", quota_fixtures.PDF, 409),
            ("Invalid.txt", b"invalid", 415),
            ("Oversized.pdf", b"%PDF-1.4" + b"x" * (10 * 1024 * 1024), 413),
        ):
            with self.assertRaises(HTTPException) as error:
                self.upload(uuid4(), filename, content)
            self.assertEqual(error.exception.status_code, status)
        self.assertEqual(self.state().document_ids, document_ids)

    def test_counteroffer_upload_accepts_original_legacy_word_document(self):
        self.send()
        self.update("response", outcome="counteroffer")
        document_id = uuid4()
        content = create_legacy_doc()
        response = self.upload(document_id, "Received.DOC", content)
        document = self.db.get(Document, document_id)
        self.assertEqual(document.extension, "doc")
        self.assertEqual(document.media_type, "application/msword")
        self.assertEqual(document.original_filename, "Received.DOC")
        self.assertEqual(response["state"]["document_ids"], [str(document_id)])

    def test_counteroffer_upload_preserves_filename_and_links_file_with_retry_identity(self):
        self.send()
        self.update("response", outcome="counteroffer")
        document_id = uuid4()
        name = "Received \uc81c\uc548.pdf"
        for _ in range(2):
            response = self.upload(document_id, name, quota_fixtures.PDF)
            self.assertEqual(response["state"]["document_ids"], [str(document_id)])
            self.assertEqual(response["state"]["attempt_limit"], 10)
        self.assertEqual(self.db.get(Document, document_id).original_filename, name)
        self.assertEqual(len(self.stored), 1)
        self.assertEqual(self.state().document_ids, [document_id])

    def test_counteroffer_upload_rejects_other_case_documents_and_unsupported_files(self):
        self.send()
        self.update("response", outcome="counteroffer")
        with self.assertRaises(HTTPException) as error:
            self.upload(uuid4(), "bad.txt", b"text")
        self.assertEqual(error.exception.status_code, 415)
        other = Case(status="draft", metadata_json={})
        self.db.add(other)
        self.db.flush()
        document = Document(
            id=uuid4(), case_id=other.id, object_key="other.pdf", extension="pdf",
            media_type="application/pdf", sha256="f" * 64, size_bytes=1, original_filename="Other.pdf",
        )
        self.db.add(document)
        self.db.commit()
        with self.assertRaises(HTTPException) as error:
            self.upload(document.id, "Other.pdf", quota_fixtures.PDF)
        self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(len(self.stored), 0)

    def test_xlsx_is_validated_stored_and_linked_to_accepted_response(self):
        self.send()
        self.update("response", outcome="accepted")
        output = BytesIO()
        Workbook().save(output)
        document_id = uuid4()
        result = self.upload(document_id, "Accepted offer.xlsx", output.getvalue())
        self.assertEqual(result["state"]["accepted_document_ids"], [str(document_id)])
        self.assertEqual(self.db.get(Document, document_id).extension, "xlsx")
        self.assertEqual(self.state().document_ids, [])

    def test_full_quota_overwrite_requires_confirmation_and_retargets_response_file(self):
        self.send()
        self.update("response", outcome="counteroffer")
        first_id = uuid4()
        self.upload(first_id, "Received.pdf", quota_fixtures.PDF)
        quota_fixtures.AttachmentLimitTests.fill(self, 4)
        second_id = uuid4()
        with self.assertRaises(HTTPException) as error:
            self.upload(second_id, "Received.pdf", quota_fixtures.PDF + b"new")
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(error.exception.detail["code"], "filename_conflict")
        result = self.upload(second_id, "Received.pdf", quota_fixtures.PDF + b"new", first_id)
        self.assertEqual(result["state"]["document_ids"], [str(second_id)])
        self.assertIsNone(self.db.get(Document, first_id))
        self.assertEqual(len(self.db.scalars(select(Document)).all()), 5)

    def test_storage_failure_preserves_counteroffer_state_and_retry_identity(self):
        self.send()
        self.update("response", outcome="counteroffer", notes="Keep these notes")
        document_id = uuid4()
        original_put = self.storage.put.side_effect
        self.storage.put.side_effect = RuntimeError("Synthetic upload failure")
        with self.assertRaises(HTTPException) as error:
            self.upload(document_id, "Retry.pdf", quota_fixtures.PDF)
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(self.state().notes, "Keep these notes")
        self.assertEqual(self.state().document_ids, [])
        self.storage.put.side_effect = original_put
        self.upload(document_id, "Retry.pdf", quota_fixtures.PDF)
        self.assertEqual(self.state().document_ids, [document_id])

    def test_stale_response_revision_and_database_failure_preserve_saved_state(self):
        self.send()
        before = self.state()
        with self.assertRaises(HTTPException) as error:
            update_mediation_state(
                self.case.id, MediationUpdate(
                    expected_revision=before.revision - 1, attempt_ordinal=1, action="response", outcome="rejected",
                ), Response(), self.user, self.db,
            )
        self.assertEqual(error.exception.status_code, 409)
        self.assertIsNone(self.state().outcome)
        with patch.object(self.db, "commit", side_effect=SQLAlchemyError("Synthetic")):
            with self.assertRaises(HTTPException) as error:
                self.update("response", outcome="accepted")
        self.assertEqual(error.exception.status_code, 503)
        self.assertIsNone(self.state().outcome)

    def test_non_members_and_non_owners_cannot_read_or_write_mediation(self):
        from types import SimpleNamespace
        for role, status in [(None, 404), ("viewer", 403)]:
            with patch("app.asset_mediation.resolve_case_access", return_value=None if role is None else SimpleNamespace(role=role)):
                with self.assertRaises(HTTPException) as error:
                    self.state()
                self.assertEqual(error.exception.status_code, status)
