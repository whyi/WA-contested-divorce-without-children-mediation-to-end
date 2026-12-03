import io
import logging
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory


ROOT = Path(__file__).resolve().parents[1]


class MigrationBranchTests(unittest.TestCase):
    def test_existing_account_plan_and_case_history_branches_upgrade_to_one_head(self) -> None:
        config = Config(str(ROOT / "alembic.ini"))
        config.set_main_option("script_location", str(ROOT / "migrations"))
        self.assertEqual(
            ScriptDirectory.from_config(config).get_heads(),
            ["0032_account_persistent_attempt_usage"],
        )
        for revision in ("0028_add_user_attempt_plan", "0030_accepted_case_attempt_lock"):
            with self.subTest(revision=revision):
                output = io.StringIO()
                config.output_buffer = output
                with patch.dict(os.environ, {"DATABASE_URL": "postgresql+psycopg://localhost/test"}):
                    command.upgrade(config, f"{revision}:head", sql=True)
                sql = output.getvalue()
                self.assertIn("0031_account_attempt_plan", sql)
                self.assertIn("0032_account_persistent_attempt_usage", sql)
                self.assertEqual(sql.count("ADD COLUMN attempt_plan"), int(revision.startswith("0030")))

    def test_running_migrations_does_not_disable_application_loggers(self) -> None:
        logger = logging.getLogger("app.auth_routes")
        disabled = logger.disabled
        self.addCleanup(setattr, logger, "disabled", disabled)
        logger.disabled = False
        config = Config(str(ROOT / "alembic.ini"))
        config.set_main_option("script_location", str(ROOT / "migrations"))
        config.output_buffer = io.StringIO()
        with patch.dict(os.environ, {"DATABASE_URL": "postgresql+psycopg://localhost/test"}):
            command.upgrade(config, "0028_add_user_attempt_plan:head", sql=True)
        self.assertFalse(logger.disabled)


if __name__ == "__main__":
    unittest.main()
