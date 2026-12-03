import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app import main
from app.config import Settings
from app.database import get_db
from app.main import app


class PreviewMembershipLockTests(unittest.TestCase):
    def test_setting_defaults_off_and_can_be_enabled(self) -> None:
        self.assertFalse(Settings().preview_membership_lock)
        self.assertTrue(Settings(preview_membership_lock=True).preview_membership_lock)

    def test_preview_blocks_membership_api_direct_calls(self) -> None:
        original = main.settings
        try:
            main.settings = Settings(
                preview_membership_lock=True,
                support_contact_url=None,
            )
            with TestClient(app, follow_redirects=False) as client:
                endpoints = (
                    ("POST", "/api/auth/signup"),
                    ("POST", "/api/auth/login"),
                    ("POST", "/api/auth/password/forgot"),
                    ("POST", "/api/auth/password/reset"),
                    ("POST", f"/api/billing/cases/{uuid4()}/checkout"),
                    ("POST", "/api/billing/webhook"),
                )
                for method, path in endpoints:
                    with self.subTest(path=path):
                        response = client.request(method, path)
                        self.assertEqual(response.status_code, 403)
                        self.assertEqual(
                            response.json()["code"],
                            "PREVIEW_MEMBERSHIP_LOCK",
                        )
                        self.assertEqual(
                            response.json()["detail"],
                            "Preview version does not support membership.",
                        )
        finally:
            main.settings = original

    def test_normal_mode_reaches_membership_routes(self) -> None:
        original = main.settings
        db = Mock()
        db.scalar.return_value = None
        try:
            main.settings = Settings(
                preview_membership_lock=False,
                support_contact_url=None,
            )
            app.dependency_overrides[get_db] = lambda: db
            with (
                patch("app.auth_routes._require_secret_config"),
                patch("app.auth_routes._rate_limit"),
                patch("app.auth_routes.get_settings", return_value=Settings(
                    auth_enabled=True,
                    auth_jwt_secret="secure-test-signing-secret-that-is-long-enough",
                )),
                TestClient(app, follow_redirects=False) as client,
            ):
                response = client.post(
                    "/api/auth/login",
                    json={"email": "synthetic@example.test", "password": "not-a-real-password"},
                )
                self.assertNotEqual(response.status_code, 403)
                self.assertIn(response.status_code, {401, 422, 503})
        finally:
            app.dependency_overrides.pop(get_db, None)
            main.settings = original

    def test_preview_pages_show_banner_and_disabled_membership_controls(self) -> None:
        original = main.settings
        try:
            main.settings = Settings(
                preview_membership_lock=True,
                support_contact_url=None,
            )
            with TestClient(app, follow_redirects=False) as client:
                for path in ("/?auth=login", "/?auth=signup", "/?auth=reset", "/pricing"):
                    with self.subTest(path=path):
                        response = client.get(path)
                        self.assertEqual(response.status_code, 200)
                        self.assertIn('data-preview-membership-lock="true"', response.text)
                        self.assertIn("Preview version does not support membership", response.text)
                        self.assertIn('data-preview-membership-banner', response.text)
        finally:
            main.settings = original

    def test_preview_preserves_demo_entry_and_case_access(self) -> None:
        original = main.settings
        try:
            main.settings = Settings(
                preview_membership_lock=True,
                support_contact_url=None,
                owner_beta_readiness_required=False,
            )
            with TestClient(app, follow_redirects=False) as client:
                for path in (
                    "/demo/start?source=demo1",
                    "/demo?source=demo1&demo_case_id=demo-synthetic",
                    "/demo/wizard?source=demo1&demo_case_id=demo-synthetic",
                ):
                    with self.subTest(path=path):
                        response = client.get(path)
                        self.assertEqual(response.status_code, 200)
        finally:
            main.settings = original


if __name__ == "__main__":
    unittest.main()
