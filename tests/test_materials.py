import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from botocore.exceptions import BotoCoreError

from app.auth_routes import require_current_user
from app.config import Settings
from app.main import app
from app.materials import _delete_uploaded_object


class MaterialsImportTests(unittest.TestCase):
    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def _client(self, user_id=None):
        user = SimpleNamespace(id=user_id or uuid4())
        app.dependency_overrides[require_current_user] = lambda: user
        return TestClient(app), user

    def test_config_reports_runtime_upload_limit_and_unconfigured_providers(self) -> None:
        settings = Settings(
            auth_enabled=True,
            auth_jwt_secret="materials-test-signing-secret-long-enough",
            case_data_enabled=True,
            s3_kms_key_id="alias/test-case-materials",
            max_upload_bytes=12345,
            demo_mode_enabled=False,
        )
        client, _ = self._client()
        with patch("app.materials.get_settings", return_value=settings):
            response = client.get("/api/v1/materials/config")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "max_upload_bytes": 12345,
                "max_attachments": 20,
                "attachment_count": 0,
                "supported_extensions": ["pdf", "docx", "doc"],
                "max_pdf_pages": 200,
                "ocr_supported": False,
                "import_enabled": False,
                "providers": {"google_drive": False, "dropbox": False},
            },
        )
    def test_cleanup_failure_logs_no_object_key(self) -> None:
        object_key = "private-case/private-document.pdf"
        with (
            patch("app.materials.storage") as object_storage,
            self.assertLogs("app.materials", level="ERROR") as captured,
        ):
            object_storage.delete_all_versions.side_effect = BotoCoreError()
            _delete_uploaded_object(object_key)

        self.assertNotIn(object_key, "\n".join(captured.output))


if __name__ == "__main__":
    unittest.main()
