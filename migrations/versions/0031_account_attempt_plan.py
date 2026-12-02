"""Merge the account-plan and accepted-case migration branches."""

revision = "0031_account_attempt_plan"
down_revision = ("0030_accepted_case_attempt_lock", "0028_add_user_attempt_plan")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
