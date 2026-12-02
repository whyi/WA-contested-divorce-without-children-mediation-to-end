import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi.testclient import TestClient
from starlette.routing import Match

from app.main import app
from app.models import SettlementScenarioSelection
from app.offer_response import _read_response


class UploadRemovalTests(unittest.TestCase):
    def test_removed_demo_is_not_accessible_through_legacy_routes(self) -> None:
        client = TestClient(app)
        for path in ("/demo", "/demo/start", "/demo/wizard", "/demo/files", "/demo/settlement-completion"):
            with self.subTest(path=path):
                self.assertEqual(client.get(path, params={"source": "demo2"}).status_code, 404)
        self.assertEqual(client.get("/demo/2").status_code, 404)
        self.assertEqual(client.get("/homepage-demo2/attempt-1.png").status_code, 404)
        self.assertEqual(client.get("/demo/wizard", params={"source": "invalid"}).status_code, 400)
        self.assertEqual(client.get("/demo/wizard", params={"source": "demo1"}).status_code, 200)

    def test_openapi_exposes_no_multipart_uploads(self) -> None:
        paths = app.openapi()["paths"]
        uploads = [
            f"{method.upper()} {path}"
            for path, operations in paths.items()
            for method, operation in operations.items()
            if "multipart/form-data" in operation.get("requestBody", {}).get("content", {})
        ]
        self.assertEqual(uploads, [])
        self.assertIn(
            "get",
            paths["/cases/{case_id}/settlement-planning/selections/{selection_id}/offer-response/attachments/{document_id}"],
        )

    def test_removed_upload_urls_do_not_accept_files(self) -> None:
        client = TestClient(app)
        case_id, selection_id, document_id = uuid4(), uuid4(), uuid4()
        for path in (
            f"/api/v1/materials/imports/{uuid4()}/files/{uuid4()}",
            f"/cases/{case_id}/documents/render",
            f"/cases/{case_id}/documents/pdf-to-docx",
            f"/cases/{case_id}/documents/extract",
            f"/cases/{case_id}/asset-mediation/1/files/{document_id}",
            f"/cases/{case_id}/settlement-planning/selections/{selection_id}/offer-response/attachments/sent_docx",
        ):
            with self.subTest(path=path):
                scope = {"type": "http", "path": path, "method": "POST", "root_path": ""}
                matches = [route.matches(scope)[0] for route in app.router.routes]
                self.assertNotIn(Match.FULL, matches)
        result = client.post(
            f"/api/v1/materials/imports/{uuid4()}/files/{uuid4()}",
            files={"upload": ("sample.pdf", b"sample", "application/pdf")},
        )
        self.assertIn(result.status_code, (404, 405))

    def test_delivery_readiness_uses_downloads_not_uploaded_attachments(self) -> None:
        selection = SettlementScenarioSelection(
            id=uuid4(), case_id=uuid4(), user_id_snapshot=uuid4(),
            idempotency_key=uuid4(), request_sha256="test", run_id=uuid4(),
            scenario_id="scenario", scenario_result_json={"scenario": {"id": "pinned"}},
            profile_revision=0, settlement_revision=0,
        )
        for formats, sent, ready in (
            ([], False, False),
            (["docx"], False, False),
            (["docx", "xlsx"], False, True),
            ([], True, True),
        ):
            with self.subTest(formats=formats, sent=sent):
                attempt = SimpleNamespace(
                    id=uuid4(), attempt_ordinal=1, frozen_at=None,
                    sent_confirmed_at=object() if sent else None, revision=1,
                    editable_state_json={}, snapshot_json={}, frozen_snapshot_json=None,
                    proposal_issued_at=object(), proposal_terms_json=None,
                    proposal_scenario_result_json=None,
                )
                db = Mock()
                db.get.return_value = None
                db.scalar.side_effect = [SimpleNamespace(downloaded_formats=formats), None]
                with patch("app.offer_response._attempt_for_selection", return_value=attempt):
                    result = _read_response(db, selection, None)
                self.assertEqual(result.sent_documents_complete, ready)
                self.assertEqual(result.sent_documents_current, ready)
                self.assertEqual(result.attachments, [])


if __name__ == "__main__":
    unittest.main()
