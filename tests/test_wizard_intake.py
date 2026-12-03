import importlib.util
import unittest
from datetime import UTC, date, datetime
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Response
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.database import get_db
from app.auth_routes import require_current_user
from app.models import Case, CaseMembership, Document, User
from app.documents import DocumentExtractionError
from test_documents import create_pdf
from app.wizard_intake import (
    WizardIntakeDraft,
    WizardIntakeUpdate,
    PetitionRoleRequest,
    extract_petition_dates,
    read_petition_role,
    read_wizard_intake,
    router,
    update_wizard_intake,
)


@compiles(JSONB, "sqlite")
def _jsonb_for_sqlite(_type, _compiler, **_kwargs) -> str:
    return "JSON"


MIGRATION_PATH = (
    Path(__file__).resolve().parents[1]
    / "migrations"
    / "versions"
    / "0025_account_backed_wizard_intake.py"
)
MIGRATION_SPEC = importlib.util.spec_from_file_location(
    "account_backed_wizard_intake_migration",
    MIGRATION_PATH,
)
if MIGRATION_SPEC is None or MIGRATION_SPEC.loader is None:
    raise RuntimeError(f"Unable to load migration at {MIGRATION_PATH}")

migration = importlib.util.module_from_spec(MIGRATION_SPEC)
MIGRATION_SPEC.loader.exec_module(migration)


class WizardIntakeValidationTests(unittest.TestCase):
    def test_asset_notes_keep_their_parent_and_legacy_unassigned_notes(self) -> None:
        draft = WizardIntakeDraft.model_validate({
            "active_section":"counteroffer",
            "finances":[{"id":"home"}, {"id":"loan", "kind":"debt"}],
            "issues":[{"id":"issue", "finance_id":"home", "outcome":"Keep the home"}],
            "agreements":[{"id":"agreement", "finance_id":"loan", "summary":"Pay off the loan"},
                          {"id":"legacy", "summary":"Previously saved understanding"}],
        })
        restored = WizardIntakeDraft.model_validate(draft.model_dump(mode="json"))
        self.assertEqual(restored.issues[0].finance_id, "home")
        self.assertEqual(restored.agreements[0].finance_id, "loan")
        self.assertIsNone(restored.agreements[1].finance_id)
        for collection in ("issues", "agreements"):
            with self.subTest(collection=collection), self.assertRaises(ValidationError):
                WizardIntakeDraft.model_validate({collection:[{"id":"note", "finance_id":"missing"}]})

    def test_empty_draft_has_a_stable_versioned_shape(self) -> None:
        draft = WizardIntakeDraft()

        self.assertEqual(draft.schema_version, 1)
        self.assertIsNone(draft.filed)
        self.assertIsNone(draft.role)
        self.assertEqual(draft.finances, [])
        self.assertEqual(draft.issues, [])
        self.assertEqual(draft.agreements, [])

    def test_accepts_wizard_fields_and_normalizes_blank_optional_values(self) -> None:
        draft = WizardIntakeDraft.model_validate({
            "filed": "yes",
            "role": "petitioner",
            "dates": {
                "cohabitation": {"date": "", "unknown": True},
                "marriage": {"date": "2020-05-01", "unknown": False},
            },
            "finances": [{
                "id": "finance-1",
                "kind": "asset",
                "category": "Home",
                "description": "Family residence",
                "acquired_date": "2020-06-01",
                "acquisition_method": "",
                "amount": "125.50",
                "owners": "Both parties",
                "holding": "",
            }],
            "issues": [{"id": "issue-1", "topic": "Residence", "outcome": "Sell"}],
            "agreements": [{"id": "agreement-1", "summary": "Temporary use", "date": ""}],
        })

        self.assertIsNone(draft.dates.cohabitation.date)
        self.assertTrue(draft.dates.cohabitation.unknown)
        self.assertEqual(draft.finances[0].acquisition_method, None)
        self.assertEqual(str(draft.finances[0].amount), "125.50")
        self.assertIsNone(draft.agreements[0].date)

    def test_rejects_invalid_values_and_browser_file_payloads(self) -> None:
        invalid_drafts = (
            {"role": "attorney"},
            {"dates": {"marriage": {"date": "2020-02-30"}}},
            {"finances": [{"id": "x", "kind": "asset", "amount": "-1"}]},
            {"agreements": [{"id": "same"}, {"id": "same"}]},
            {"issues": [{"id": "x", "attachments": [{"name": "evidence.pdf"}]}]},
            {"unexpected": True},
        )

        for draft in invalid_drafts:
            with self.subTest(draft=draft), self.assertRaises(ValidationError):
                WizardIntakeDraft.model_validate(draft)

    def test_caps_collection_sizes_and_text_lengths(self) -> None:
        with self.assertRaises(ValidationError):
            WizardIntakeDraft(finances=[{"id": str(index)} for index in range(251)])
        with self.assertRaises(ValidationError):
            WizardIntakeDraft(issues=[{"id": "x", "outcome": "x" * 2001}])


class WizardIntakeDatabaseFixture(unittest.TestCase):
    def setUp(self) -> None:
        self._server_defaults = []
        for table in Base.metadata.tables.values():
            for column in table.columns:
                default = column.server_default
                if default is not None and "::" in str(getattr(default, "arg", "")):
                    self._server_defaults.append((column, default))
                    column.server_default = None
        self.engine = create_engine(
            "sqlite://",
            poolclass=StaticPool,
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.user = User(
            email="owner@example.com",
            password_hash="test-hash",
            status="active",
        )
        self.other_user = User(
            email="other@example.com",
            password_hash="test-hash",
            status="active",
        )
        self.case = Case(status="draft")
        self.db.add_all([self.user, self.other_user, self.case])
        self.db.flush()
        self.db.add(CaseMembership(case_id=self.case.id, user_id=self.user.id, role="owner"))
        self.db.commit()

    def tearDown(self) -> None:
        self.db.close()
        self.engine.dispose()
        for column, default in self._server_defaults:
            column.server_default = default


class WizardIntakeRouteTests(WizardIntakeDatabaseFixture):
    def test_read_prefills_empty_draft_for_preview_test_account(self) -> None:
        self.user.email = "pro-preview@example.com"
        self.case.wizard_intake_json = {}
        self.case.wizard_intake_revision = 0
        self.db.commit()
        settings = Mock(
            database_url="postgresql+psycopg://postgres:postgres@db:5432/casepreview",
            auth_public_base_url="https://192.168.1.17:8002",
        )
        with patch("app.wizard_intake.get_settings", return_value=settings):
            result = read_wizard_intake(self.case.id, Response(), self.user, self.db)

        self.assertEqual(result.revision, 1)
        self.assertEqual(result.draft.role, "petitioner")
        self.assertEqual(len(result.draft.finances), 5)

    def test_read_recovers_role_only_preview_draft_from_prefill(self) -> None:
        self.user.email = "essential-preview@example.com"
        self.case.wizard_intake_json = {"role": "petitioner", "dates": {}, "finances": []}
        self.case.wizard_intake_revision = 1
        self.db.commit()
        settings = Mock(
            database_url="postgresql+psycopg://postgres:postgres@db:5432/casepreview",
            auth_public_base_url="https://192.168.1.17:8002",
        )
        with patch("app.wizard_intake.get_settings", return_value=settings):
            result = read_wizard_intake(self.case.id, Response(), self.user, self.db)

        self.assertEqual(result.revision, 2)
        self.assertEqual(result.draft.dates.marriage.date, date(2023, 9, 1))
        self.assertEqual(len(result.draft.finances), 5)

    def test_comparison_dates_survive_intake_amount_change(self) -> None:
        from datetime import date
        from decimal import Decimal
        from app.asset_overview import AssetOverviewRead, AssetOverviewUpdate, intake_scenario_snapshot
        from app.main import save_case_asset_overview
        from app.property_tracing import DatedAssetValue

        draft = WizardIntakeDraft.model_validate({
            "role":"petitioner",
            "dates":{"marriage":{"date":"2025-01-01"}, "petition":{"date":"2026-01-01"}},
            "finances":[{"id":"savings", "kind":"asset", "category":"Cash and savings",
                         "description":"Savings", "amount":"100.00", "owners":"Petitioner",
                         "acquired_date":"2024-01-01"}],
        })
        update_wizard_intake(self.case.id, WizardIntakeUpdate(expected_revision=0, draft=draft), self.user, self.db)
        saved = AssetOverviewRead.model_validate(self.case.metadata_json["asset_overview"])
        saved.overview.intake_assets[0].comparison_values[date(2025, 1, 1)] = DatedAssetValue(
            amount_cents=8000, you_cents=8000, other_cents=0,
        )
        save_case_asset_overview(self.case.id, AssetOverviewUpdate(
            expected_revision=saved.revision, overview=saved.overview,
        ), Response(), self.user, self.db)
        draft.finances[0].amount = Decimal("200.00")
        update_wizard_intake(self.case.id, WizardIntakeUpdate(expected_revision=1, draft=draft), self.user, self.db)
        self.db.expire_all()
        saved = AssetOverviewRead.model_validate(self.case.metadata_json["asset_overview"])
        def amount(day):
            return sum(item.you_cents for item in intake_scenario_snapshot(saved.overview.intake_assets, date.fromisoformat(day)).balances)
        self.assertEqual(amount("2024-01-01"), 10000)
        self.assertEqual(amount("2025-01-01"), 8000)
        self.assertEqual(amount("2026-01-01"), 20000)

    def test_new_manual_entries_require_analysis_fields_without_rewriting_legacy_rows(self) -> None:
        legacy = {"id": "legacy", "description": "Previously saved asset"}
        self.case.wizard_intake_json = {"finances": [legacy]}
        self.db.commit()
        incomplete = {"id": "new", "kind": "debt", "category": " ", "owners": "Someone else"}
        with self.assertRaises(HTTPException) as raised:
            update_wizard_intake(self.case.id, WizardIntakeUpdate(
                expected_revision=0, draft=WizardIntakeDraft(finances=[legacy, incomplete]),
            ), self.user, self.db)
        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("category, date, amount, names on title or account, case role", raised.exception.detail)
        self.assertEqual(self.case.wizard_intake_revision, 0)
        self.assertEqual(self.case.wizard_intake_json["finances"], [legacy])

        complete = {**incomplete, "category": " Home equity ", "owners": "Joint",
                    "amount": "0", "acquired_date": "2022-01-02"}
        result = update_wizard_intake(self.case.id, WizardIntakeUpdate(
            expected_revision=0,
            draft=WizardIntakeDraft(role="respondent", finances=[legacy, complete]),
        ), self.user, self.db)
        self.assertEqual(result.draft.finances[0].description, legacy["description"])
        self.assertEqual(result.draft.finances[1].category, "Home equity")
        self.assertEqual(result.draft.finances[1].amount, 0)

    def test_get_returns_empty_draft_and_disables_caching(self) -> None:
        response = Response()

        result = read_wizard_intake(self.case.id, response, self.user, self.db)

        self.assertEqual(result.revision, 0)
        self.assertEqual(result.draft.schema_version, 1)
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_put_persists_draft_and_increments_revision(self) -> None:
        update = WizardIntakeUpdate(
            expected_revision=0,
            draft=WizardIntakeDraft(
                filed="yes",
                role="respondent",
                active_section="finances",
                dates={
                    "marriage":{"date":"2025-01-01"},
                    "petition":{"date":"2026-01-01"},
                },
                issues=[{"id": "issue-1", "topic": "Property", "outcome": "Sell"}],
            ),
        )

        result = update_wizard_intake(self.case.id, update, self.user, self.db)

        self.assertEqual(result.revision, 1)
        self.assertEqual(result.draft.role, "respondent")
        self.assertEqual(result.draft.active_section, "finances")
        self.assertEqual(self.case.metadata_json["resume_stage"], "wizard")
        self.db.expire_all()
        self.assertEqual(read_wizard_intake(self.case.id, Response(), self.user, self.db).draft.active_section, "finances")
        self.assertEqual(self.case.wizard_intake_revision, 1)
        self.assertEqual(self.case.wizard_intake_json["issues"][0]["topic"], "Property")
        self.assertEqual(self.case.relationship_milestones["marriage_date"], "2025-01-01")
        self.assertEqual(self.case.relationship_milestones["divorce_filing_date"], "2026-01-01")
        milestones = self.case.metadata_json["asset_overview"]["overview"]["milestones"]
        self.assertEqual({item["intake_key"]:item["date"] for item in milestones},
                         {"marriage":"2025-01-01", "petition":"2026-01-01"})

    def test_put_rejects_stale_revision_without_overwriting_saved_draft(self) -> None:
        self.case.wizard_intake_json = {"schema_version": 1, "filed": "yes"}
        self.case.wizard_intake_revision = 3
        self.db.commit()
        update = WizardIntakeUpdate(
            expected_revision=2,
            draft=WizardIntakeDraft(filed="no"),
        )

        with self.assertRaises(HTTPException) as raised:
            update_wizard_intake(self.case.id, update, self.user, self.db)

        self.assertEqual(raised.exception.status_code, 409)
        self.db.refresh(self.case)
        self.assertEqual(self.case.wizard_intake_json["filed"], "yes")
        self.assertEqual(self.case.wizard_intake_revision, 3)

    def test_non_member_cannot_read_or_write_case_draft(self) -> None:
        with self.assertRaises(HTTPException) as read_error:
            read_wizard_intake(self.case.id, Response(), self.other_user, self.db)
        self.assertEqual(read_error.exception.status_code, 404)

        with self.assertRaises(HTTPException) as write_error:
            update_wizard_intake(
                self.case.id,
                WizardIntakeUpdate(expected_revision=0, draft=WizardIntakeDraft(filed="yes")),
                self.other_user,
                self.db,
            )
        self.assertEqual(write_error.exception.status_code, 404)

    def test_closed_case_is_read_only(self) -> None:
        self.case.closed_at = datetime.now(UTC)
        self.db.commit()

        with self.assertRaises(HTTPException) as raised:
            update_wizard_intake(
                self.case.id,
                WizardIntakeUpdate(expected_revision=0, draft=WizardIntakeDraft(filed="yes")),
                self.user,
                self.db,
            )

        self.assertEqual(raised.exception.status_code, 409)

    def test_database_failure_rolls_back_and_returns_retryable_error(self) -> None:
        update = WizardIntakeUpdate(
            expected_revision=0,
            draft=WizardIntakeDraft(filed="yes"),
        )
        with (
            patch("app.wizard_intake._authorize_case", return_value=self.case),
            patch("app.wizard_intake._lock_case", return_value=self.case),
            patch.object(self.db, "commit", side_effect=SQLAlchemyError("database unavailable")),
        ):
            with self.assertRaises(HTTPException) as raised:
                update_wizard_intake(self.case.id, update, self.user, self.db)

        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn("try again", raised.exception.detail)

    def test_http_routes_round_trip_an_authorized_case_draft(self) -> None:
        api = FastAPI()
        api.include_router(router)
        api.dependency_overrides[require_current_user] = lambda: self.user

        def override_db():
            yield self.db

        api.dependency_overrides[get_db] = override_db
        with TestClient(api) as client:
            response = client.get(f"/cases/{self.case.id}/wizard-intake")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["cache-control"], "no-store")
            self.assertEqual(response.json()["revision"], 0)

            response = client.put(
                f"/cases/{self.case.id}/wizard-intake",
                json={
                    "expected_revision": 0,
                    "draft": {"filed": "yes", "role": "petitioner"},
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["revision"], 1)
        self.assertEqual(response.json()["draft"]["role"], "petitioner")

    def test_http_route_rejects_unknown_case_member(self) -> None:
        api = FastAPI()
        api.include_router(router)
        api.dependency_overrides[require_current_user] = lambda: self.other_user

        def override_db():
            yield self.db

        api.dependency_overrides[get_db] = override_db
        with TestClient(api) as client:
            response = client.get(f"/cases/{self.case.id}/wizard-intake")

        self.assertEqual(response.status_code, 404)


class PetitionRoleTests(WizardIntakeDatabaseFixture):
    def setUp(self) -> None:
        super().setUp()
        self.document = Document(
            case_id=self.case.id, object_key="synthetic-petition", extension="pdf",
            media_type="application/pdf", sha256="a" * 64, size_bytes=100,
            original_filename="petition.pdf",
        )
        self.db.add(self.document)
        self.db.commit()

    def read_role(self, text: str, body: str = ""):
        response = Response()
        with patch("app.wizard_intake.storage.get", return_value=create_pdf([
            text, f"Petitioner: Wrong Person\nAnd Respondent: Another Person\n{body}",
        ])):
            result = read_petition_role(self.case.id, PetitionRoleRequest(
                document_id=self.document.id,
            ), response, self.user, self.db)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        return result

    def test_matches_either_caption_party_with_middle_initials_and_comma_names(self) -> None:
        caption = "Petitioner:\nCASE, MORGAN J.\nAnd Respondent:\nTAYLOR M. EXAMPLE"
        for first, last, expected in (
            ("Morgan", "Case", "petitioner"), ("taylor", "example", "respondent"),
            ("Unrelated", "Case", None), (None, None, None),
        ):
            self.user.first_name, self.user.last_name = first, last
            result = self.read_role(caption)
            self.assertEqual(result.matched_role, expected)
            self.assertEqual(result.petitioner, "CASE, MORGAN J.")
            self.assertEqual(result.respondent, "TAYLOR M. EXAMPLE")
        self.assertFalse(self.case.wizard_intake_json)

    def test_ambiguous_names_and_non_caption_mentions_do_not_guess_a_role(self) -> None:
        self.user.first_name, self.user.last_name = "Morgan", "Case"
        for text in (
            "Petitioner: Morgan Case\nAnd Respondent: Morgan J. Case",
            "Petitioner lives in King. Respondent lives in King.",
        ):
            self.assertIsNone(self.read_role(text).matched_role)

    def test_reads_later_page_dates_but_only_first_page_party_names(self) -> None:
        self.user.first_name, self.user.last_name = "Morgan", "Case"
        result = self.read_role(
            "Petitioner: Morgan Case\nAnd Respondent: Taylor Example",
            "We were married on (date): 3/4/2020\nPetition filing date: June 5, 2025\n"
            "We started living in separate households on (date): 6/1/25",
        )
        self.assertEqual(result.matched_role, "petitioner")
        self.assertEqual({key: value.isoformat() for key, value in result.dates.items()}, {
            "marriage": "2020-03-04", "petition": "2025-06-05", "separation": "2025-06-01",
        })
        self.assertFalse(self.case.wizard_intake_json)

    def test_dates_require_valid_unique_labels_not_signatures_or_unchecked_filing_options(self) -> None:
        for text in (
            "Signed on June 5, 2025\nAttorney signature date: 6/5/25",
            "[ ] the date this Petition is filed.\n[x] (date): 6/5/25",
            "Marriage date: 2/30/2020\nPetition filing date: 13/5/2025",
            "Marriage date: 3/4/2020\nMarriage date: 3/5/2020",
        ):
            with self.subTest(text=text):
                self.assertEqual(extract_petition_dates(text), {})
        self.assertEqual(extract_petition_dates(
            "Marriage date: 2020-03-04\nMarriage date: March 4th, 2020\nFILED\nJUN 05 2025",
        )["petition"].isoformat(), "2025-06-05")
        self.assertEqual(extract_petition_dates("FILED\n2025 JUN 05")["petition"].isoformat(), "2025-06-05")

    def test_non_members_and_foreign_documents_cannot_be_parsed_or_saved_as_petitions(self) -> None:
        payload = PetitionRoleRequest(document_id=self.document.id)
        with patch("app.wizard_intake.storage.get") as storage_get:
            with self.assertRaises(HTTPException) as raised:
                read_petition_role(self.case.id, payload, Response(), self.other_user, self.db)
            self.assertEqual(raised.exception.status_code, 404)
            storage_get.assert_not_called()
        other_case = Case(status="draft")
        self.db.add(other_case)
        self.db.flush()
        self.document.case_id = other_case.id
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            read_petition_role(self.case.id, payload, Response(), self.user, self.db)
        self.assertEqual(raised.exception.status_code, 404)
        with self.assertRaises(HTTPException) as raised:
            update_wizard_intake(self.case.id, WizardIntakeUpdate(
                expected_revision=0, draft=WizardIntakeDraft(petition_document_id=self.document.id),
            ), self.user, self.db)
        self.assertEqual(raised.exception.status_code, 404)

    def test_petition_reference_and_editable_role_round_trip_in_the_saved_draft(self) -> None:
        analysis_key = uuid4()
        result = update_wizard_intake(self.case.id, WizardIntakeUpdate(
            expected_revision=0, draft=WizardIntakeDraft(
                filed="yes", role="respondent", petition_document_id=self.document.id,
                finances=[{"id": "finance-1", "description": "Manual description", "amount": "125.50",
                           "source_document_id": self.document.id, "source_filename": "source.pdf", "analysis_key": analysis_key}],
            ),
        ), self.user, self.db)
        self.assertEqual(result.draft.petition_document_id, self.document.id)
        saved = read_wizard_intake(self.case.id, Response(), self.user, self.db)
        self.assertEqual(saved.draft.role, "respondent")
        self.assertEqual(saved.draft.petition_document_id, self.document.id)
        self.assertEqual(saved.draft.finances[0].source_document_id, self.document.id)
        self.assertEqual(saved.draft.finances[0].source_filename, "source.pdf")
        self.assertEqual(saved.draft.finances[0].analysis_key, analysis_key)
        self.assertEqual(str(saved.draft.finances[0].amount), "125.50")

    def test_foreign_finance_source_cannot_be_saved(self) -> None:
        other_case = Case(status="draft")
        self.db.add(other_case)
        self.db.flush()
        self.document.case_id = other_case.id
        self.db.commit()
        with self.assertRaises(HTTPException) as raised:
            update_wizard_intake(self.case.id, WizardIntakeUpdate(
                expected_revision=0, draft=WizardIntakeDraft(finances=[{
                    "id": "finance-1", "source_document_id": self.document.id,
                }]),
            ), self.user, self.db)
        self.assertEqual(raised.exception.status_code, 404)
        self.assertEqual(self.case.wizard_intake_revision, 0)

    def test_blank_cover_and_converter_failures_report_retryable_or_manual_recovery(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            self.read_role("")
        self.assertEqual(raised.exception.status_code, 422)
        with patch("app.wizard_intake.storage.get", return_value=b"saved"), patch(
            "app.wizard_intake.extract_document_pages",
            side_effect=DocumentExtractionError("conversion_timeout", "Retry the cover conversion."),
        ):
            with self.assertRaises(HTTPException) as raised:
                read_petition_role(self.case.id, PetitionRoleRequest(
                    document_id=self.document.id,
                ), Response(), self.user, self.db)
        self.assertEqual(raised.exception.status_code, 503)
        self.assertFalse(self.case.wizard_intake_json)


class WizardIntakeMigrationTests(unittest.TestCase):
    def test_migration_adds_and_removes_intake_columns(self) -> None:
        operations = Mock()
        with patch.object(migration, "op", operations):
            migration.upgrade()
        added_names = {
            call.args[1].name for call in operations.add_column.call_args_list
        }
        self.assertEqual(
            added_names,
            {"wizard_intake_json", "wizard_intake_revision"},
        )

        with patch.object(migration, "op", operations):
            migration.downgrade()
        self.assertEqual(
            [call.args[1] for call in operations.drop_column.call_args_list],
            ["wizard_intake_revision", "wizard_intake_json"],
        )


class WizardIntakeFrontendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.page = (
            Path(__file__).resolve().parents[1] / "src" / "app" / "static" / "index.html"
        ).read_text(encoding="utf-8")

    def test_authenticated_wizard_loads_and_saves_the_case_draft(self) -> None:
        initializer = self.page.split(
            "async function initializeWizardDraft(", 1
        )[1].split("function updateWizardGate", 1)[0]
        saver = self.page.split("function saveWizardDraft()", 1)[1].split(
            "function scheduleWizardSave", 1
        )[0]

        self.assertIn("if (preparationCaseId)", initializer)
        self.assertIn("/wizard-intake", initializer)
        self.assertIn("/wizard-intake", saver)
        self.assertIn("expected_revision: wizardServerRevision", saver)
        self.assertIn("draft: wizardDraftToApi()", saver)
        self.assertIn("wizardServerReady = false", initializer)
        self.assertIn("wizardDraftFromApi(result.draft, localSaved)", initializer)

    def test_demo_draft_serialization_stays_local_and_does_not_send_files(self) -> None:
        serializer = self.page.split("function wizardDraftToApi()", 1)[1].split(
            "function wizardDraftFromApi", 1
        )[0]
        initializer = self.page.split(
            "async function initializeWizardDraft(", 1
        )[1].split("function updateWizardGate", 1)[0]

        self.assertNotIn("attachments", serializer)
        self.assertIn("if (preparationCaseId)", initializer)
        self.assertIn("loadWizardDraft()", initializer)
        self.assertIn("saved in this browser", initializer)

    def test_finish_waits_for_server_save_before_leaving_the_case(self) -> None:
        finish_handler = self.page.split(
            'wizardFinish.addEventListener("click", async () =>', 1
        )[1].split('wizardClearButton.addEventListener', 1)[0]

        self.assertIn("const saved = await saveWizardDraft()", finish_handler)
        self.assertIn("if (saved) {", finish_handler)
        self.assertIn("/workspace-entry", finish_handler)
        self.assertIn("window.location.assign(demoAssetOverviewUrl", finish_handler)
        self.assertNotIn("createWizardAttemptOne", finish_handler)
        self.assertNotIn("/#account", finish_handler)


if __name__ == "__main__":
    unittest.main()
