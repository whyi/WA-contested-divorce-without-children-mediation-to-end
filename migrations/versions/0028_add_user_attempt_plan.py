"""Add the account attempt-plan field to existing users."""

from alembic import op
import sqlalchemy as sa

revision = "0028_add_user_attempt_plan"
down_revision = "0027_single_general_account"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("attempt_plan", sa.String(length=20), server_default="free", nullable=False),
    )
    op.create_check_constraint(
        "ck_users_attempt_plan",
        "users",
        "attempt_plan IN ('free', 'essential', 'pro')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_users_attempt_plan", "users", type_="check")
    op.drop_column("users", "attempt_plan")
