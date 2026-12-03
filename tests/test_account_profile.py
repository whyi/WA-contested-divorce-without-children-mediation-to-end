import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.auth_routes import (
    AccountNamesUpdate,
    AccountPasswordUpdate,
    require_current_user,
    update_account_names,
    update_account_password,
)
from app.config import Settings
from app.database import get_db
from app.main import app


class AccountProfileTests(unittest.TestCase):
    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_profile_requires_authentication(self) -> None:
        settings = Settings(
            auth_enabled=True,
            auth_jwt_secret="account-profile-test-signing-secret-long-enough",
        )
        with patch("app.auth_routes.get_settings", return_value=settings):
            response = TestClient(app).get("/api/auth/account")

        self.assertEqual(response.status_code, 401)

    def test_profile_returns_only_current_user_email_and_names_without_caching(self) -> None:
        db = SimpleNamespace()
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[require_current_user] = lambda: SimpleNamespace(
            id=uuid4(),
            email="essential-test@localhost.invalid",
            first_name="Synthetic",
            last_name="User",
            password_hash="must-not-be-returned",
            attempt_plan="essential",
        )
        with patch("app.attempt_credits.account_attempt_usage_read", return_value={
            "plan": "essential",
            "attempts_used": 2,
            "attempt_limit": 3,
            "attempts_remaining": 1,
        }):
            response = TestClient(app).get("/api/auth/account")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "email": "essential-test@localhost.invalid",
                "first_name": "Synthetic",
                "last_name": "User",
                "attempt_plan": "essential",
                "attempts_used": 2,
                "attempt_limit": 3,
                "attempts_remaining": 1,
            },
        )
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertNotIn("must-not-be-returned", response.text)

    def test_names_update_replaces_trimmed_values(self) -> None:
        db = Mock()
        user = SimpleNamespace(
            id=uuid4(), email="test@example.invalid", first_name="Old", last_name="Name",
            attempt_plan="free",
        )
        response = Mock(headers={})
        with patch("app.attempt_credits.account_attempt_usage_read", return_value={
            "plan": "free", "attempts_used": 0, "attempt_limit": 1, "attempts_remaining": 1,
        }):
            result = update_account_names(
                AccountNamesUpdate(first_name="  New  ", last_name="  Person "),
                response, user, db,
            )
        self.assertEqual(user.first_name, "New")
        self.assertEqual(user.last_name, "Person")
        self.assertEqual(result.first_name, "New")
        self.assertEqual(result.last_name, "Person")
        db.commit.assert_called()

    def test_password_update_requires_current_password_and_strong_new_password(self) -> None:
        db = Mock()
        request = Mock()
        user = SimpleNamespace(id=uuid4(), password_hash="hash")
        with patch("app.auth_routes.verify_password", return_value=False):
            from fastapi import HTTPException
            with self.assertRaises(HTTPException) as raised:
                update_account_password(
                    AccountPasswordUpdate(
                        current_password="WrongPassword123!",
                        new_password="StrongNewPassword123!",
                        confirm_password="StrongNewPassword123!",
                    ),
                    request, user, db,
                )
        self.assertEqual(raised.exception.status_code, 401)
        db.commit.assert_not_called()

        user.password_hash = "hash"
        with (
            patch("app.auth_routes.verify_password", return_value=True),
            patch("app.auth_routes.hash_password", return_value="new-hash"),
        ):
            result = update_account_password(
                AccountPasswordUpdate(
                    current_password="OldPassword123!",
                    new_password="StrongNewPassword123!",
                    confirm_password="StrongNewPassword123!",
                ),
                request, user, db,
            )
        self.assertEqual(user.password_hash, "new-hash")
        self.assertEqual(result["message"], "Password updated. Sign in again.")
        db.commit.assert_called()

    def test_password_update_rejects_mismatched_confirmation(self) -> None:
        db = Mock()
        user = SimpleNamespace(id=uuid4(), password_hash="hash")
        with patch("app.auth_routes.verify_password", return_value=True):
            from fastapi import HTTPException
            with self.assertRaises(HTTPException) as raised:
                update_account_password(
                    AccountPasswordUpdate(
                        current_password="OldPassword123!",
                        new_password="StrongNewPassword123!",
                        confirm_password="DifferentPassword123!",
                    ),
                    Mock(), user, db,
                )
        self.assertEqual(raised.exception.status_code, 422)
        db.commit.assert_not_called()


if __name__ == "__main__":
    unittest.main()
