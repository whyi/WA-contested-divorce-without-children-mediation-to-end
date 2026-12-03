import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app


class DemoEntryRegressionTests(unittest.TestCase):
    def test_try_the_demo_always_targets_information_gathering_wizard(self) -> None:
        response = TestClient(app).get("/")
        self.assertEqual(response.status_code, 200)
        page = response.text
        self.assertIn('demoEntryLink.addEventListener("click"', page)
        self.assertIn(
            'document.documentElement.dataset.headerSignedOut === "true"',
            page,
        )
        self.assertIn(
            'document.getElementById("account-entry").hidden = false;',
            page,
        )
        self.assertIn('window.location.assign("/demo/start?source=demo1");', page)
        self.assertIn(
            'const target = `/demo/wizard?source=${demoSource}&demo_case_id=${encodeURIComponent(current.id)}`;',
            page,
        )
        self.assertNotIn(
            'const target = current.intake_complete === false',
            page,
        )

    def test_signed_out_demo_pages_render_get_started_in_initial_html(self) -> None:
        with TestClient(app, follow_redirects=False) as client:
            for path in (
                "/demo/start?source=demo1",
                "/demo?source=demo1&demo_case_id=synthetic",
                "/demo/wizard?source=demo1&demo_case_id=synthetic",
                "/demo/settlement-completion?source=demo1&demo_case_id=synthetic",
            ):
                with self.subTest(path=path):
                    response = client.get(path)
                    self.assertEqual(response.status_code, 200)
                    self.assertIn('data-header-signed-out="true"', response.text)
                    self.assertIn('id="account-entry" href="/?auth=signup"', response.text)
                    self.assertNotIn('id="account-entry" href="/?auth=signup" hidden', response.text)

    def test_demo_pages_mark_verified_signed_in_session_in_initial_html(self) -> None:
        with patch("app.main.require_current_user"), TestClient(app, follow_redirects=False) as client:
            client.cookies.set("auth_access", "synthetic-valid-session")
            for path in (
                "/demo/start?source=demo1",
                "/demo?source=demo1&demo_case_id=synthetic",
                "/demo/wizard?source=demo1&demo_case_id=synthetic",
                "/demo/settlement-completion?source=demo1&demo_case_id=synthetic",
            ):
                with self.subTest(path=path):
                    response = client.get(path)
                    self.assertEqual(response.status_code, 200)
                    self.assertIn('data-header-session="verified"', response.text)
                    self.assertIn('id="account-tools-link" href="/?view=account"', response.text)
                    self.assertNotIn('id="account-tools-link" href="/?view=account" hidden', response.text)
                    self.assertIn('id="login-entry" href="/?auth=login" hidden', response.text)

    def test_demo_one_and_real_wizard_are_available(self) -> None:
        with patch("app.main.require_current_user"), TestClient(app, follow_redirects=False) as client:
            for path in (
                "/demo/start?source=demo1",
                "/demo?source=demo1&demo_case_id=synthetic",
                "/demo/wizard?source=demo1&demo_case_id=synthetic",
                "/demo/settlement-completion?source=demo1&demo_case_id=synthetic",
                "/onboarding/wizard?case_id=synthetic",
            ):
                with self.subTest(path=path):
                    response = client.get(path)
                    self.assertEqual(response.status_code, 200)
                    self.assertIn('id="wizard-demo"', response.text)
                    self.assertNotIn('type="file"', response.text)

            for path in ("/demo", "/demo?source=demo1", "/demo/1", "/demo/1/dashboard", "/demo/dashboard"):
                with self.subTest(path=path):
                    response = client.get(path)
                    self.assertEqual(response.status_code, 307)
                    self.assertEqual(response.headers["location"], "/demo/start?source=demo1")

    def test_removed_demo_two_is_unavailable_on_all_entry_routes(self) -> None:
        with TestClient(app) as client:
            for path in (
                "/demo/2",
                "/demo/2/dashboard",
                "/demo/start?source=demo2",
                "/demo?source=demo2&demo_case_id=synthetic",
                "/demo/wizard?source=demo2&demo_case_id=synthetic",
                "/demo/documents?source=demo2&demo_case_id=synthetic",
                "/demo/files?source=demo2&demo_case_id=synthetic",
                "/demo/settlement-completion?source=demo2&demo_case_id=synthetic",
                "/demo/rejection-completion?source=demo2&demo_case_id=synthetic",
                "/homepage-demo2/attempt-1.png",
            ):
                with self.subTest(path=path):
                    self.assertEqual(client.get(path).status_code, 404)
            for path in ("/demo/start?source=invalid", "/demo?source=invalid", "/demo/wizard?source=invalid"):
                with self.subTest(path=path):
                    self.assertEqual(client.get(path).status_code, 400)


if __name__ == "__main__":
    unittest.main()
