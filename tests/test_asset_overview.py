import re
import unittest
from io import BytesIO
from datetime import UTC, date, datetime
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import ZipFile
from docx import Document as WordDocument
from openpyxl import Workbook, load_workbook
from openpyxl.utils.datetime import to_excel

from fastapi import HTTPException, Response
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.asset_overview import AssetOverviewRead, AssetOverviewUpdate, OverviewMilestone, OverviewScenarioExport, intake_scenario_snapshot, sync_case_milestones, with_case_milestones
from app.config import Settings
from app.main import CaseCreate, app, save_case_asset_overview, download_asset_overview_scenario
from app.models import Case
from app.offer_documents import _append_overview_chart
from app.property_tracing import DatedAssetValue, DocumentAssetRow


class AssetOverviewTests(unittest.TestCase):
    def test_intake_update_preserves_each_earlier_date_and_updates_only_latest(self):
        self.case.wizard_intake_json = {"role":"petitioner", "finances":[{
            "id":"savings", "kind":"asset", "description":"Savings", "amount":"100.00",
            "acquired_date":"2024-01-01", "owners":"Petitioner",
        }]}
        overview = self.payload.overview.model_copy(update={"snapshots": [], "milestones": []}, deep=True)
        overview = with_case_milestones(self.case, overview)
        overview.milestones = [
            OverviewMilestone(label="Earlier", date=date(2023, 1, 1)),
            OverviewMilestone(label="Middle", date=date(2025, 1, 1)),
            OverviewMilestone(label="Latest", date=date(2026, 1, 1)),
        ]
        overview.intake_assets[0].comparison_values[date(2025, 1, 1)] = DatedAssetValue(
            amount_cents=8000, you_cents=8000, other_cents=0,
        )
        overview.intake_assets.append(overview.intake_assets[0].model_copy(update={
            "id":uuid4(), "intake_baseline":False, "as_of_date":date(2026, 1, 1),
            "amount_cents":7500, "you_cents":7500, "other_cents":0, "comparison_values":{},
        }))
        self.case.metadata_json["asset_overview"] = AssetOverviewRead(overview=overview).model_dump(mode="json")
        self.case.wizard_intake_json["finances"][0]["amount"] = "200.00"
        sync_case_milestones(self.case)
        saved = AssetOverviewRead.model_validate(self.case.metadata_json["asset_overview"]).overview
        def amount(day):
            return sum(item.you_cents for item in intake_scenario_snapshot(saved.intake_assets, date.fromisoformat(day)).balances)
        self.assertEqual(amount("2023-01-01"), 0)
        self.assertEqual(amount("2024-01-01"), 10000)
        self.assertEqual(amount("2025-01-01"), 8000)
        self.assertEqual(amount("2026-01-01"), 20000)

    def test_selected_date_values_are_used_by_scenario_without_changing_other_dates(self):
        self.case.wizard_intake_json = {"role":"petitioner", "finances":[{
            "id":"savings", "kind":"asset", "description":"Savings", "amount":"100.00",
            "acquired_date":"2024-01-01", "owners":"Petitioner",
        }]}
        overview = with_case_milestones(
            self.case, self.payload.overview.model_copy(update={"snapshots": [], "milestones": []}, deep=True),
        )
        overview.intake_assets[0].comparison_values[date(2025, 1, 1)] = DatedAssetValue(
            amount_cents=8000, you_cents=8000, other_cents=0,
        )
        selection = OverviewScenarioExport(
            expected_revision=1, attempt_ordinal=1, start_date=date(2025, 1, 1),
            end_date=date(2026, 1, 1), community_share_bps=5000,
        )
        start, end = selection.snapshots(overview)
        self.assertEqual(start.balances[0].you_cents, 8000)
        self.assertEqual(end.balances[0].you_cents, 10000)

    def test_category_edit_is_only_applied_to_the_selected_date(self):
        from app.asset_overview import OverviewBalance, OverviewSnapshot
        overview = self.payload.overview.model_copy(update={
            "snapshots":[OverviewSnapshot(date=date(2024, 1, 1), balances=[
                OverviewBalance(category="Savings", you_cents=10000, other_cents=0),
            ])],
            "dated_category_values":{date(2025, 1, 1):[
                OverviewBalance(category="Savings", you_cents=8000, other_cents=0),
            ]},
        }, deep=True)
        selection = OverviewScenarioExport(
            expected_revision=1, attempt_ordinal=1, start_date=date(2025, 1, 1),
            end_date=date(2026, 1, 1), community_share_bps=5000,
        )
        start, end = selection.snapshots(overview)
        self.assertEqual(start.balances[0].you_cents, 8000)
        self.assertEqual(end.balances[0].you_cents, 10000)

    def test_entered_ownership_seeds_exact_allocations_without_changing_manual_overrides(self):
        for role, owner, title, kind, expected in [
            ("petitioner", "Petitioner", "individual", "asset", (10001, 0)),
            ("petitioner", "Respondent", "individual", "asset", (0, 10001)),
            ("respondent", "Respondent", "individual", "asset", (10001, 0)),
            ("petitioner", "Joint", "joint", "asset", (5000, 5001)),
            ("petitioner", "Petitioner", "joint", "asset", (5000, 5001)),
            ("petitioner", "Joint", "joint", "debt", (-5000, -5001)),
            ("petitioner", "Someone else", "joint", "asset", (None, None)),
        ]:
            with self.subTest(role=role, owner=owner, title=title, kind=kind):
                self.case.wizard_intake_json = {"role":role, "finances":[{
                    "id":"entered", "kind":kind, "category":"Savings", "description":"Entered value",
                    "amount":"100.01", "owners":owner, "holding":title,
                    "acquired_date":"2024-01-01",
                }]}
                projected = with_case_milestones(self.case, self.payload.overview)
                row = projected.intake_assets[0]
                self.assertEqual((row.you_cents, row.other_cents), expected)
                self.assertEqual((row.category, row.description), ("Savings", "Entered value"))
                self.assertEqual(str(row.acquisition_date), "2024-01-01")
                override = row.model_copy(update={
                    "id":uuid4(), "intake_baseline":False, "you_cents":6000, "other_cents":4001,
                    "kind":"asset",
                })
                projected.intake_assets.append(override)
                self.assertIn(override, with_case_milestones(self.case, projected).intake_assets)

    def test_entered_transaction_basis_without_a_date_keeps_both_transaction_fields_unknown(self):
        self.case.wizard_intake_json = {"finances":[{
            "id":"entered", "kind":"asset", "description":"Undated agreement",
            "amount":"100.01", "acquired_date_basis":"agreement",
        }]}
        row = with_case_milestones(self.case, self.payload.overview).intake_assets[0]
        self.assertIsNone(row.transaction_date)
        self.assertIsNone(row.transaction_date_kind)

    def test_manual_finances_project_without_document_sources_and_keep_dated_overrides(self):
        self.case.wizard_intake_json = {"finances":[
            {"id":"home", "kind":"asset", "description":"Manual home", "amount":"123.45",
             "acquired_date":"2024-01-01", "owners":"Petitioner"},
            {"id":"loan", "kind":"debt", "description":"Manual loan", "amount":"50.00",
             "acquired_date":"2024-02-01"},
        ]}
        original = self.payload.overview.model_dump(mode="json")
        projected = with_case_milestones(self.case, self.payload.overview)
        self.assertEqual(self.payload.overview.model_dump(mode="json"), original)
        home, loan = projected.intake_assets
        self.assertEqual((home.finance_id, home.name, home.amount_cents, str(home.as_of_date)),
                         ("home", "Manual home", 12345, "2024-01-01"))
        self.assertEqual((loan.kind, loan.amount_cents), ("liability", 5000))
        self.assertEqual((home.sources, home.evidence), ([], []))
        self.assertEqual((home.you_cents, home.other_cents), (None, None))
        override = home.model_copy(update={
            "id":uuid4(), "intake_baseline":False, "as_of_date":date(2025, 1, 1), "amount_cents":20000,
        })
        projected.intake_assets.append(override)
        self.case.metadata_json["asset_overview"] = AssetOverviewRead(overview=projected).model_dump(mode="json")
        sync_case_milestones(self.case)
        saved = AssetOverviewRead.model_validate(self.case.metadata_json["asset_overview"])
        self.assertEqual(len(saved.overview.intake_assets), 3)
        self.assertIn(override, saved.overview.intake_assets)
        self.assertEqual(saved.overview.snapshots, self.payload.overview.snapshots)
        revision = saved.revision
        sync_case_milestones(self.case)
        self.assertEqual(self.case.metadata_json["asset_overview"]["revision"], revision)
        self.payload = AssetOverviewUpdate(expected_revision=revision, overview=saved.overview)
        self.response = Response()
        result = self.save()
        self.assertEqual(len(result.overview.intake_assets), 3)
        self.assertEqual(next(row for row in result.overview.intake_assets if row.id == home.id).amount_cents, 12345)

    def test_saved_wizard_dates_populate_standard_milestones_without_changing_balances(self):
        self.case.metadata_json["asset_overview"] = AssetOverviewRead(overview=self.payload.overview).model_dump(mode="json")
        self.case.wizard_intake_json = {"dates":{
            "marriage":{"date":"2025-01-01", "unknown":False},
            "petition":{"date":"2026-01-01", "unknown":False},
        }}
        sync_case_milestones(self.case)
        saved = AssetOverviewRead.model_validate(self.case.metadata_json["asset_overview"])
        self.assertEqual({item.intake_key:str(item.date) for item in saved.overview.milestones if item.intake_key},
                         {"marriage":"2025-01-01", "petition":"2026-01-01"})
        self.assertEqual(saved.overview.snapshots, self.payload.overview.snapshots)
        self.assertEqual(self.case.relationship_milestones["marriage_date"], "2025-01-01")
        revision = saved.revision
        sync_case_milestones(self.case)
        self.assertEqual(self.case.metadata_json["asset_overview"]["revision"], revision)
        self.payload = AssetOverviewUpdate(expected_revision=revision, overview=saved.overview)
        next(item for item in self.payload.overview.milestones if item.intake_key == "marriage").date = date(2025, 2, 1)
        self.response = Response()
        self.save()
        self.assertEqual(self.case.wizard_intake_json["dates"]["marriage"]["date"], "2025-02-01")
        self.assertEqual(self.case.wizard_intake_json["dates"]["petition"]["date"], "2026-01-01")
        self.assertEqual(self.case.relationship_milestones["marriage_date"], "2025-02-01")

    def test_existing_profile_dates_are_visible_without_mutating_a_frozen_snapshot(self):
        self.case.relationship_milestones = {"marriage_date":"2025-01-01", "divorce_filing_date":"2026-01-01"}
        original = self.payload.overview.model_dump(mode="json")
        projected = with_case_milestones(self.case, self.payload.overview)
        self.assertEqual(len([item for item in projected.milestones if item.intake_key]), 2)
        self.assertEqual(self.payload.overview.model_dump(mode="json"), original)

    def test_selecting_your_role_maps_existing_named_assets_and_preserves_intake(self) -> None:
        caption = "Petitioner:\nMORGAN CASE\nAnd Respondent:\nTAYLOR M. EXAMPLE"
        self.case.wizard_intake_json = {"filed": "yes"}
        self.db.execute.return_value.all.return_value = [(
            SimpleNamespace(pages_json=[{"text": caption, "page_number": None}]),
            SimpleNamespace(id=uuid4(), sha256="b" * 64),
        )]
        asset = {
            "kind": "asset", "asset_type": "house", "name": "Fictional home",
            "identity": "100 Fictional Lane", "amount_cents": 50_000_000,
            "amount_basis": "purchase_price", "ownership": "Buyer: Morgan Case",
            "holding_status": "proposed", "explanation": "Named buyer in a proposed purchase.",
            "uncertainty": "Not evidence of closing.",
            "evidence": [{"field": field, "source_quote": "Fictional evidence", "source_page_number": 1}
                         for field in ("identity", "amount", "ownership", "status")],
        }
        self.payload.overview.document_assets = [DocumentAssetRow(
            **asset, id=uuid4(), sources=[{
                "document_id": uuid4(), "source_sha256": "a" * 64, "asset": asset,
            }],
        )]
        second_asset = {**asset, "identity": "100 Fictional Ln", "ownership": "Proposed insured: MORGAN CASE"}
        self.payload.overview.document_assets.append(DocumentAssetRow(
            **second_asset, id=uuid4(), sources=[{
                "document_id": uuid4(), "source_sha256": "c" * 64, "asset": second_asset,
            }],
        ))
        self.payload.your_role = "respondent"
        self.response = Response()
        result = self.save()
        self.assertEqual(self.case.wizard_intake_json["role"], "respondent")
        self.assertEqual(self.case.wizard_intake_json["filed"], "yes")
        self.assertEqual(self.case.wizard_intake_revision, 1)
        self.assertEqual(result.party_context.petitioner, "MORGAN CASE")
        self.assertEqual(len(result.overview.document_assets), 1)
        row = result.overview.document_assets[0]
        self.assertEqual(len(row.sources), 2)
        self.assertFalse(row.conflict)
        self.assertEqual(row.party_match.role, "petitioner")
        self.assertEqual((row.you_cents, row.other_cents), (0, 50_000_000))
        self.assertNotIn("party_context", self.case.metadata_json["asset_overview"])

    def test_document_asset_user_overrides_round_trip_with_original_evidence_and_manual_snapshots(self) -> None:
        source_id = uuid4()
        extracted = {
            "kind": "asset", "asset_type": "house", "name": "Fictional home",
            "identity": "100 Fictional Lane", "amount_cents": None,
            "amount_basis": "unknown", "as_of_date": None, "ownership": None,
            "holding_status": "unknown", "explanation": "The source identifies a property.",
            "uncertainty": "The value and ownership are unknown.",
            "evidence": [{"field": "identity", "source_quote": "100 Fictional Lane",
                          "source_page_number": 1}],
        }
        record = DocumentAssetRow(
            **{**extracted, "amount_cents": 10_000, "as_of_date": "2026-03-01",
               "ownership": "User-entered owner"},
            id=uuid4(), you_cents=7500, other_cents=2500, user_edited=True,
            sources=[{"document_id": source_id, "source_sha256": "a" * 64, "asset": extracted}],
        )
        self.payload.overview.document_assets = [record]
        self.case.wizard_intake_json = {"finances":[{
            "id":"linked-home", "kind":"asset", "description":"100 Fictional Lane",
            "amount":"100.00", "source_document_id":str(source_id),
        }]}
        self.response = Response()
        self.save()
        loaded = AssetOverviewRead.model_validate(self.case.metadata_json["asset_overview"])
        self.assertEqual(loaded.overview.document_assets[0].you_cents, 7500)
        self.assertEqual(loaded.overview.document_assets[0].ownership, "User-entered owner")
        self.assertIsNone(loaded.overview.document_assets[0].sources[0].asset.amount_cents)
        self.assertEqual(loaded.overview.snapshots[0].balances[0].you_cents, 12345)
        self.assertEqual(loaded.overview.intake_assets, [])

    def setUp(self) -> None:
        self.case = Case(
            id=uuid4(), status="draft", metadata_json={"case_title": "Synthetic"},
            property_assets=[], relationship_milestones={}, asset_liability_inventory={},
        )
        self.user = SimpleNamespace(id=uuid4())
        self.db = MagicMock(spec=Session)
        self.db.scalar.side_effect = [self.case, None]
        self.payload = AssetOverviewUpdate.model_validate({
            "expected_revision": 0,
            "overview": {
                "snapshots": [{"date": "2025-01-01", "balances": [
                    {"category": "Savings", "you_cents": 12345, "other_cents": None},
                ]}],
                "milestones": [{"label": "User-entered date", "date": "2025-01-01"}],
            },
        })

    def save(self, membership: str | None = "owner") -> AssetOverviewRead:
        role = None if membership is None else SimpleNamespace(role=membership)
        with patch("app.main.resolve_case_access", return_value=role):
            return save_case_asset_overview(self.case.id, self.payload, self.response, self.user, self.db)

    def test_saves_explicit_cents_and_missing_values_without_changing_source_records(self) -> None:
        self.response = Response()
        result = self.save()
        self.assertEqual(result.revision, 1)
        self.assertEqual(result.overview.snapshots[0].balances[0].you_cents, 12345)
        self.assertIsNone(result.overview.snapshots[0].balances[0].other_cents)
        self.assertEqual(self.case.metadata_json["case_title"], "Synthetic")
        self.assertEqual(self.case.metadata_json["asset_overview"]["revision"], 1)
        self.assertEqual(self.case.property_assets, [])
        self.assertEqual(self.response.headers["Cache-Control"], "no-store")
        self.assertIsNotNone(self.db.scalar.call_args_list[0].args[0]._for_update_arg)
        self.db.commit.assert_called_once()

    def test_conflict_preserves_existing_values(self) -> None:
        self.response = Response()
        self.case.metadata_json["asset_overview"] = {"revision": 1, "overview": {}}
        with self.assertRaises(HTTPException) as error:
            self.save()
        self.assertEqual(error.exception.status_code, 409)
        self.db.commit.assert_not_called()
        self.assertEqual(self.case.metadata_json["asset_overview"]["revision"], 1)

    def test_non_members_and_non_owners_cannot_write(self) -> None:
        self.response = Response()
        for membership, status in [(None, 404), ("delegate", 403)]:
            with self.subTest(membership=membership):
                self.db.scalar.side_effect = [self.case, None]
                with self.assertRaises(HTTPException) as error:
                    self.save(membership)
                self.assertEqual(error.exception.status_code, status)
        self.db.commit.assert_not_called()

    def test_closed_and_finalized_cases_cannot_write(self) -> None:
        self.response = Response()
        for closed, status in [(datetime.now(UTC), "draft"), (None, "finalized")]:
            with self.subTest(status=status):
                self.case.closed_at, self.case.status = closed, status
                self.db.scalar.side_effect = [self.case, None]
                with self.assertRaises(HTTPException) as error:
                    self.save()
                self.assertEqual(error.exception.status_code, 409)
        self.db.commit.assert_not_called()

    def test_frozen_and_finalized_attempts_cannot_write(self) -> None:
        self.response = Response()
        for frozen, finalized in [(datetime.now(UTC), None), (None, datetime.now(UTC))]:
            with self.subTest(frozen=frozen):
                self.db.scalar.side_effect = [self.case, SimpleNamespace(frozen_at=frozen, finalized_at=finalized)]
                with self.assertRaises(HTTPException) as error:
                    self.save()
                self.assertEqual(error.exception.status_code, 409)
        self.db.commit.assert_not_called()

    def test_reopened_case_cannot_edit_asset_values_even_without_a_frozen_attempt(self) -> None:
        self.response = Response()
        self.case.attempts_locked_at = datetime.now(UTC)
        with self.assertRaises(HTTPException) as error:
            self.save()
        self.assertEqual(error.exception.status_code, 409)
        self.db.commit.assert_not_called()
        self.assertNotIn("asset_overview", self.case.metadata_json)

    def test_storage_failure_is_logged_rolled_back_and_retryable(self) -> None:
        self.response = Response()
        self.db.commit.side_effect = SQLAlchemyError("Synthetic")
        with patch("app.main.log_failure_event") as log:
            with self.assertRaises(HTTPException) as error:
                self.save()
        self.assertEqual(error.exception.status_code, 503)
        self.db.rollback.assert_called_once()
        log.assert_called_once()

    def test_invalid_dates_duplicate_categories_and_non_integer_cents_are_rejected(self) -> None:
        for snapshot in [
            {"date": "invalid", "balances": []},
            {"date": "2025-01-01", "balances": [{"category": "A"}, {"category": "A"}]},
            {"date": "2025-01-01", "balances": [{"category": "A", "you_cents": True}]},
            {"date": "2025-01-01", "balances": [{"category": "A", "you_cents": 1.5}]},
            {"date": "2025-01-01", "balances": [{"category": " ", "you_cents": 1}]},
            {"date": "2025-01-01", "balances": [{"category": "A", "you_cents": 10**14 + 1}]},
        ]:
            with self.subTest(snapshot=snapshot), self.assertRaises(ValidationError):
                AssetOverviewUpdate.model_validate({"expected_revision": 0, "overview": {"snapshots": [snapshot]}})

    def test_duplicate_snapshot_dates_and_overflow_totals_are_rejected(self) -> None:
        for snapshots in [
            [{"date": "2025-01-01"}, {"date": "2025-01-01"}],
            [{"date": "2025-01-01", "balances": [
                {"category": str(index), "you_cents": 10**14, "other_cents": 0} for index in range(100)
            ]}],
        ]:
            with self.subTest(count=len(snapshots)), self.assertRaises(ValidationError):
                AssetOverviewUpdate.model_validate({"expected_revision": 0, "overview": {"snapshots": snapshots}})

    def test_case_creation_cannot_bypass_the_revisioned_write_endpoint(self) -> None:
        with self.assertRaises(ValidationError):
            CaseCreate.model_validate({"metadata": {"asset_overview": {"revision": 999}}})

    def test_endpoint_requires_authentication(self) -> None:
        settings = Settings(
            auth_enabled=True, case_data_enabled=True,
            auth_jwt_secret="synthetic-signing-secret-that-is-long-enough",
            s3_endpoint_url="http://127.0.0.1:5000",
        )
        with patch("app.main.settings", settings):
            response = TestClient(app).put(f"/cases/{self.case.id}/asset-overview", json=self.payload.model_dump(mode="json"))
        self.assertEqual(response.status_code, 401)


class ScenarioDraftDownloadTests(unittest.TestCase):
    def setUp(self) -> None:
        self.saved = {"revision": 3, "overview": {"snapshots": [
            {"date": "2020-01-01", "balances": [
                {"category": "Home equity", "you_cents": 10000, "other_cents": 20000},
                *[{"category": category, "you_cents": 0, "other_cents": 0} for category in (
                    "Retirement accounts", "Cash and savings", "Vehicles", "Debt", "=Unsafe formula",
                )],
            ]},
            {"date": "2023-01-01", "balances": [
                {"category": "Home equity", "you_cents": 40000, "other_cents": 50000},
                *[{"category": category, "you_cents": 0, "other_cents": 0} for category in (
                    "Retirement accounts", "Cash and savings", "Vehicles", "Debt", "=Unsafe formula",
                )],
            ]},
        ]}}
        self.case = Case(id=uuid4(), status="draft", metadata_json={"asset_overview": self.saved})
        self.user = SimpleNamespace(id=uuid4())
        self.db = MagicMock(spec=Session)
        self.db.scalar.return_value = None
        self.selection = OverviewScenarioExport.model_validate({
            "expected_revision": 3, "attempt_ordinal": 1, "start_date": "2020-01-01",
            "end_date": "2023-01-01", "community_share_bps": 5500,
        })

    def download(self, format, role="owner"):
        membership = SimpleNamespace(role=role) if role is not None else None
        self.db.scalar.side_effect = [self.case, self.db.scalar.return_value]
        with patch("app.main.record_download"), patch("app.main._require_real_case_exports"), patch(
            "app.main.resolve_case_access", return_value=membership,
        ):
            return download_asset_overview_scenario(
                self.case.id, format, self.selection, self.user, self.db,
            )

    def test_word_and_excel_contain_saved_dates_selected_share_and_exact_totals(self) -> None:
        word = self.download("docx")
        self.assertEqual(word.headers["Cache-Control"], "no-store")
        self.assertIn("cr2a-proposal-draft.docx", word.headers["Content-Disposition"])
        text = "\n".join(p.text for p in WordDocument(BytesIO(word.body)).paragraphs)
        for expected in ("2020-01-01", "2023-01-01", "55%", "$430.00", "$470.00", "UNSIGNED", "not legal classifications"):
            self.assertIn(expected, text)
        excel = self.download("xlsx")
        self.assertIn("property-schedule-draft.xlsx", excel.headers["Content-Disposition"])
        workbook = load_workbook(BytesIO(excel.body))
        rows = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
        self.assertEqual(rows["Illustrative net to you"], "$430.00")
        self.assertEqual(rows["Illustrative net to other party"], "$470.00")
        self.assertEqual(workbook["Property schedule"]["C2"].value, 100)
        self.assertEqual(workbook["Property schedule"]["C8"].value, 400)
        self.assertEqual(workbook["Property schedule"]["B7"].data_type, "s")
        self.db.commit.assert_not_called()
        self.assertEqual(self.case.metadata_json["asset_overview"], self.saved)

    def test_all_three_scenario_shares_use_net_change_not_entire_balance(self) -> None:
        for share, you, other in [(4500, "$370.00", "$530.00"), (5000, "$400.00", "$500.00"), (5500, "$430.00", "$470.00")]:
            self.selection = self.selection.model_copy(update={"community_share_bps": share})
            workbook = load_workbook(BytesIO(self.download("xlsx").body))
            rows = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
            self.assertEqual(rows["Illustrative net to you"], you)
            self.assertEqual(rows["Illustrative net to other party"], other)

    def test_itemized_proposal_is_exported_separately_from_illustrative_scenario(self) -> None:
        rows = [
            {"key":"document:home", "name":"=Home", "kind":"asset", "category":"Home equity",
             "description":"Residence", "ownership":"Joint", "title_status":"joint", "observed_date":"2019-01-01",
             "you_cents":50000, "other_cents":30000, "amount_cents":80000},
            {"key":"document:loan", "name":"Mortgage", "kind":"liability", "category":"Home equity",
             "you_cents":-20000, "other_cents":-20000, "amount_cents":-40000},
        ]
        self.selection = OverviewScenarioExport.model_validate({
            **self.selection.model_dump(mode="json"), "proposal_date":"2020-01-01",
            "proposal_rows":rows,
        })
        word = WordDocument(BytesIO(self.download("docx").body))
        paragraphs = "\n".join(p.text for p in word.paragraphs)
        self.assertIn("Itemized proposed net balances: $300.00", paragraphs)
        self.assertIn("Illustrative net to you: $430.00", paragraphs)
        table = next(table for table in word.tables if table.rows[0].cells[0].text == "Asset or debt")
        self.assertEqual([cell.text for cell in table.rows[1].cells],
                         ["=Home", "Home equity", "Residence", "Joint", "joint", "$500.00", "$300.00"])
        workbook = load_workbook(BytesIO(self.download("xlsx").body))
        proposal = workbook["Itemized proposal"]
        self.assertEqual([proposal[f"{column}1"].value for column in "HIJ"], ["You", "Other party", "Combined"])
        self.assertEqual(list(proposal.values)[1][1:10], (
            "=Home", "asset", "Home equity", "Residence", "Joint", "joint", 500, 300, 800,
        ))
        self.assertEqual(proposal["B2"].data_type, "s")
        self.assertEqual(list(proposal.values)[2][7:10], (-200, -200, -400))
        self.assertEqual(proposal["K2"].value, "2019-01-01")
        self.assertEqual(list(proposal.values)[3][7:10], (300, 100, 400))
        summary = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
        self.assertEqual(summary["Itemized proposal net to you"], "$300.00")
        self.assertEqual(summary["Illustrative net to you"], "$430.00")

    def test_excel_charts_use_the_full_timeline_and_distinguish_selected_dates(self) -> None:
        self.saved["overview"]["milestones"] = [{"date":"2021-06-01", "label":"Marriage"}]
        self.selection = OverviewScenarioExport.model_validate({
            **self.selection.model_dump(mode="json"), "proposal_date":"2022-01-01",
            "proposal_rows":[{
                "key":"category:Home equity", "name":"Home equity", "kind":"asset",
                "you_cents":50000, "other_cents":30000, "amount_cents":80000,
            }],
        })
        workbook = load_workbook(BytesIO(self.download("xlsx").body))
        for sheet in workbook:
            with self.subTest(sheet=sheet.title):
                chart, = sheet._charts
                self.assertEqual(chart.x_axis.tagname, "dateAx")
                self.assertEqual(len(chart.series), 7)
                rows = {row[0].date().isoformat():row[1:8] for row in sheet.values if isinstance(row[0], datetime)}
                self.assertEqual(rows["2020-01-01"][3], 300)
                self.assertIn("Marriage", rows["2021-06-01"][-1])
                self.assertEqual(rows["2022-01-01"][5], 800)
                self.assertEqual(rows["2023-01-01"][4], 900)
                self.assertTrue(chart.series[0].cat.numRef.f.endswith(f"$A${sheet.max_row}"))
                self.assertLess(chart.anchor._from.row, sheet.max_row - len(rows))

    def test_excel_timeline_chart_line_fills_are_exclusive(self) -> None:
        self.selection = OverviewScenarioExport.model_validate({
            **self.selection.model_dump(mode="json"), "proposal_date":"2022-01-01",
            "proposal_rows":[{
                "key":"category:Home equity", "name":"Home equity", "kind":"asset",
                "you_cents":50000, "other_cents":30000, "amount_cents":80000,
            }],
        })
        namespaces = {
            "c":"http://schemas.openxmlformats.org/drawingml/2006/chart",
            "a":"http://schemas.openxmlformats.org/drawingml/2006/main",
        }
        with ZipFile(BytesIO(self.download("xlsx").body)) as archive:
            chart_paths = [name for name in archive.namelist()
                           if re.fullmatch(r"xl/charts/chart\d+\.xml", name)]
            self.assertEqual(len(chart_paths), 3)
            for path in chart_paths:
                root = ElementTree.fromstring(archive.read(path))
                self.assertEqual(root.find(".//c:dateAx/c:tickLblPos", namespaces).get("val"), "none")
                series = root.findall(".//c:lineChart/c:ser", namespaces)
                self.assertEqual(len(series), 7)
                for index, item in enumerate(series):
                    with self.subTest(path=path, series=index):
                        line = item.find("c:spPr/a:ln", namespaces)
                        self.assertIsNotNone(line)
                        fills = [child.tag.rsplit("}", 1)[-1] for child in line
                                 if child.tag.rsplit("}", 1)[-1] in {"noFill", "solidFill", "gradFill", "pattFill"}]
                        self.assertEqual(fills, ["solidFill"] if index < 3 else ["noFill"])
                        if index < 6:
                            self.assertIsNotNone(item.find("c:marker/c:spPr/a:solidFill", namespaces))

    def test_excel_y_axis_explicitly_shows_readable_tick_labels(self) -> None:
        namespaces = {
            "c":"http://schemas.openxmlformats.org/drawingml/2006/chart",
            "a":"http://schemas.openxmlformats.org/drawingml/2006/main",
        }
        with ZipFile(BytesIO(self.download("xlsx").body)) as archive:
            chart_paths = [name for name in archive.namelist()
                           if re.fullmatch(r"xl/charts/chart\d+\.xml", name)]
            self.assertEqual(len(chart_paths), 3)
            for path in chart_paths:
                with self.subTest(path=path):
                    root = ElementTree.fromstring(archive.read(path))
                    self.assertEqual(root.find(".//c:valAx/c:delete", namespaces).get("val"), "0")
                    self.assertEqual(root.find(".//c:valAx/c:tickLblPos", namespaces).get("val"), "nextTo")
                    color = root.find(".//c:valAx/c:txPr/a:p/a:pPr/a:defRPr/a:solidFill/a:srgbClr", namespaces)
                    self.assertEqual(color.get("val"), "000000")

    def test_excel_legend_has_separate_space_below_timeline_dates(self) -> None:
        for itemized in (False, True):
            if itemized:
                self.selection = OverviewScenarioExport.model_validate({
                    **self.selection.model_dump(mode="json"), "proposal_date":"2022-01-01",
                    "proposal_rows":[{
                        "key":"category:Home equity", "name":"Home equity", "kind":"asset",
                        "you_cents":50000, "other_cents":30000, "amount_cents":80000,
                    }],
                })
            workbook = load_workbook(BytesIO(self.download("xlsx").body))
            for sheet in workbook:
                with self.subTest(itemized=itemized, sheet=sheet.title):
                    chart, = sheet._charts
                    plot = chart.layout.manualLayout
                    legend = chart.legend.layout.manualLayout
                    self.assertEqual(plot.layoutTarget, "inner")
                    self.assertGreaterEqual(legend.y - (plot.y + plot.h), 0.12)
                    self.assertLessEqual(legend.y + legend.h, 1)
                    self.assertFalse(chart.legend.overlay)
                    self.assertEqual(chart.legend.legendEntry[0].idx, len(chart.series) - 1)
                    self.assertTrue(chart.legend.legendEntry[0].delete)

    def test_timeline_axes_show_dates_and_cover_values_including_negative_and_zero(self) -> None:
        for values in [
            (100.25, 900.75, 1200.50),
            (-100.25, 100.75, -200.50),
            (-100.25, -5.0, -200.50),
            (0.0, 0.0, 0.0),
        ]:
            with self.subTest(values=values):
                dates = [date(2020, 1, 1), date(2021, 6, 1), date(2023, 1, 1)]
                rows = [
                    [dates[0], values[0], 0.0, values[0], values[0], None, None, "Start date"],
                    [dates[1], None, None, None, None, None, None, "No dated scenario balances"],
                    [dates[2], values[1], 0.0, values[1], None, values[1], values[2], "Division date"],
                ]
                sheet = Workbook().active
                _append_overview_chart(sheet, rows)
                output = BytesIO()
                sheet.parent.save(output)
                with ZipFile(BytesIO(output.getvalue())) as archive:
                    root = ElementTree.fromstring(archive.read("xl/charts/chart1.xml"))
                    ns = {"c":"http://schemas.openxmlformats.org/drawingml/2006/chart"}
                    self.assertEqual(root.find(".//c:dateAx/c:tickLblPos", ns).get("val"), "none")
                exported = load_workbook(BytesIO(output.getvalue())).active
                chart, = exported._charts
                self.assertFalse(chart.y_axis.delete)
                self.assertEqual(chart.y_axis.tickLblPos, "nextTo")
                self.assertLessEqual(chart.x_axis.scaling.min, to_excel(dates[0]))
                self.assertGreaterEqual(chart.x_axis.scaling.max, to_excel(dates[-1]))
                self.assertLess(chart.x_axis.scaling.min, to_excel(dates[0]))
                self.assertGreater(chart.x_axis.scaling.max, to_excel(dates[-1]))
                self.assertGreater(chart.x_axis.majorUnit, 0)
                self.assertLessEqual((chart.x_axis.scaling.max - chart.x_axis.scaling.min) / chart.x_axis.majorUnit, 10)
                self.assertEqual(chart.y_axis.scaling.min, min(0, *values))
                self.assertEqual(chart.y_axis.scaling.max, max(0, *values) if any(values) else 1)
                self.assertGreaterEqual(chart.y_axis.majorUnit, 0.01)
                self.assertLessEqual((chart.y_axis.scaling.max - chart.y_axis.scaling.min) / chart.y_axis.majorUnit, 10)
                self.assertAlmostEqual(
                    (chart.y_axis.scaling.max - chart.y_axis.scaling.min) / chart.y_axis.majorUnit,
                    round((chart.y_axis.scaling.max - chart.y_axis.scaling.min) / chart.y_axis.majorUnit),
                )
                self.assertIn("0.00", chart.y_axis.numFmt.formatCode)
                date_series = chart.series[-1]
                self.assertTrue(date_series.dLbls.showCatName)
                self.assertEqual(date_series.dLbls.numFmt, "yyyy-mm-dd")
                self.assertEqual(date_series.dLbls.dLblPos, "b")
                date_label_values = [
                    exported.cell(row, 16).value for row in range(exported.max_row - 2, exported.max_row + 1)
                ]
                self.assertEqual(date_label_values, [chart.y_axis.scaling.min, None, chart.y_axis.scaling.min])
                self.assertEqual([point.v for point in date_series.cat.numRef.numCache.pt],
                                 [to_excel(day) for day in dates])
                self.assertTrue(chart.legend.legendEntry[-1].delete)

    def test_timeline_axes_handle_one_date_and_cent_values(self) -> None:
        day = date(2024, 1, 1)
        sheet = Workbook().active
        _append_overview_chart(sheet, [[day, 0.01, 0.0, 0.01, 0.01, 0.01, None, ""]])
        output = BytesIO()
        sheet.parent.save(output)
        chart, = load_workbook(BytesIO(output.getvalue())).active._charts
        self.assertLess(chart.x_axis.scaling.min, chart.x_axis.scaling.max)
        self.assertLess(chart.x_axis.scaling.min, to_excel(day))
        self.assertGreater(chart.x_axis.scaling.max, to_excel(day))
        self.assertEqual(chart.y_axis.scaling.min, 0)
        self.assertEqual(chart.y_axis.scaling.max, 0.01)
        self.assertAlmostEqual(chart.y_axis.majorUnit, 0.01)
        date_points = [row[15] for row in load_workbook(BytesIO(output.getvalue())).active.values if row[15] is not None]
        self.assertEqual(len(date_points), 2)

    def test_scenario_exports_dated_intake_without_debt_and_includes_debt_when_added(self) -> None:
        self.saved["overview"]["snapshots"] = []
        self.case.wizard_intake_json = {"role": "petitioner", "finances": [
            {"id": str(index), "kind": "asset", "category": category, "acquired_date": "2020-01-01",
             "owners": "Petitioner", "amount": "100.00"}
            for index, category in enumerate(("Home equity", "Retirement accounts", "Cash and savings", "Vehicles"))
        ]}
        word = self.download("docx")
        self.assertIn("Illustrative net to you: $400.00",
                      "\n".join(p.text for p in WordDocument(BytesIO(word.body)).paragraphs))
        self.case.wizard_intake_json["finances"].append({
            "id": "loan", "kind": "debt", "category": "Vehicles", "acquired_date": "2023-01-01",
            "owners": "Petitioner", "amount": "20.00",
        })
        workbook = load_workbook(BytesIO(self.download("xlsx").body))
        rows = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
        self.assertEqual(rows["Combined net-asset change"], "$-20.00")
        self.assertEqual(rows["Illustrative net to you"], "$389.00")
        self.case.wizard_intake_json["finances"][2]["owners"] = ""
        with self.assertRaises(HTTPException) as error:
            self.download("xlsx")
        self.assertIn("Cash and savings: verify and save both party amounts", error.exception.detail)
        self.db.commit.assert_not_called()

    def test_missing_balances_wrong_dates_and_stale_revision_fail_without_mutation(self) -> None:
        for changes, status in [
            ({"expected_revision": 2}, 409),
            ({"start_date": "2019-01-01"}, 422),
            ({"attempt_ordinal": 2}, 409),
        ]:
            original = self.selection
            self.selection = OverviewScenarioExport.model_validate({
                **original.model_dump(mode="json"), **changes,
            })
            with self.assertRaises(HTTPException) as error:
                self.download("docx")
            self.assertEqual(error.exception.status_code, status)
            self.selection = original
        self.saved["overview"]["snapshots"][0]["balances"][0]["other_cents"] = None
        with self.assertRaises(HTTPException) as error:
            self.download("xlsx")
        self.assertEqual(error.exception.status_code, 422)
        self.db.commit.assert_not_called()

    def test_scenario_exports_treat_absent_categories_as_zero_without_backfilling(self) -> None:
        self.saved["overview"]["snapshots"] = []
        self.case.wizard_intake_json = {"role": "petitioner", "finances": [
            {"id": str(index), "kind": "asset", "category": category, "acquired_date": observed,
             "owners": "Petitioner", "amount": "100.00"}
            for index, (category, observed) in enumerate((
                ("Retirement accounts", "2020-01-01"), ("Home equity", "2023-01-01"),
            ))
        ]}
        workbook = load_workbook(BytesIO(self.download("xlsx").body))
        rows = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
        self.assertEqual(rows["Start-date net to you"], "$100.00")
        self.assertEqual(rows["Combined net-asset change"], "$100.00")
        self.assertEqual(rows["Illustrative net to you"], "$155.00")
        self.assertNotIn(("2020-01-01", "Home equity", 100, 0), list(
            workbook["Property schedule"].values,
        ))
        word = WordDocument(BytesIO(self.download("docx").body))
        self.assertIn("Illustrative net to you: $155.00", [p.text for p in word.paragraphs])
        self.db.commit.assert_not_called()

    def test_saved_snapshots_without_intake_can_omit_categories(self) -> None:
        for snapshot in self.saved["overview"]["snapshots"]:
            snapshot["balances"] = snapshot["balances"][:1]
        word = WordDocument(BytesIO(self.download("docx").body))
        self.assertIn("Illustrative net to you: $430.00", [p.text for p in word.paragraphs])

    def test_fractional_share_of_loss_and_half_cent_rounding(self) -> None:
        for start, end, share, expected in [
            (150000000, 125000000, 3725, "$1,406,875.00"),
            (1, 0, 5000, "$0.01"),
        ]:
            for snapshot, value in zip(self.saved["overview"]["snapshots"], (start, end), strict=True):
                snapshot["balances"] = [{"category":"Home equity", "you_cents":value, "other_cents":0}]
            self.selection = OverviewScenarioExport.model_validate({
                **self.selection.model_dump(mode="json"), "community_share_bps":share,
            })
            workbook = load_workbook(BytesIO(self.download("xlsx").body))
            rows = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
            self.assertEqual(rows["Illustrative net to you"], expected)

    def test_arbitrary_slider_shares_export_with_carried_forward_end_date(self) -> None:
        for share, you in [(0, "$100.00"), (3700, "$322.00"), (10000, "$700.00")]:
            self.selection = OverviewScenarioExport.model_validate({
                **self.selection.model_dump(mode="json"), "community_share_bps":share,
                "end_date":"2026-11-19",
            })
            workbook = load_workbook(BytesIO(self.download("xlsx").body))
            rows = dict(workbook["Selected scenario"].iter_rows(min_row=5, max_col=2, values_only=True))
            self.assertEqual(rows["Illustrative net to you"], you)
            self.assertEqual(rows["Division date"], "2026-11-19")
        for share in (-1, 10001, 50.5, "5000"):
            with self.subTest(share=share), self.assertRaises(ValueError):
                OverviewScenarioExport.model_validate({
                    **self.selection.model_dump(mode="json"), "community_share_bps":share,
                })

    def test_downloads_reject_non_members_and_non_owners(self) -> None:
        for role, status in [(None, 404), ("viewer", 403)]:
            with self.assertRaises(HTTPException) as error:
                self.download("docx", role)
            self.assertEqual(error.exception.status_code, status)

    def test_frozen_attempt_exports_its_saved_snapshot_not_new_live_values(self) -> None:
        self.db.scalar.return_value = SimpleNamespace(
            attempt_ordinal=1, frozen_at=datetime.now(UTC), finalized_at=None,
            finalized_snapshot_json=None,
            frozen_snapshot_json={"case_profile": {"metadata": {"asset_overview": self.saved}}},
            snapshot_json={},
        )
        self.case.metadata_json = {"asset_overview": {"revision": 99, "overview": {}}}
        text = "\n".join(p.text for p in WordDocument(BytesIO(self.download("docx").body)).paragraphs)
        self.assertIn("$430.00", text)
        self.db.commit.assert_not_called()

    def test_database_failure_is_logged_and_download_remains_retryable(self) -> None:
        self.db.scalar.return_value = None
        with patch("app.main.render_overview_scenario_draft", side_effect=SQLAlchemyError("Synthetic")):
            with patch("app.main.log_failure_event") as log, self.assertRaises(HTTPException) as error:
                self.download("docx")
        self.assertEqual(error.exception.status_code, 503)
        self.db.rollback.assert_called_once()
        log.assert_called_once()
