"""Add account-persistent attempt usage."""

from alembic import op
import sqlalchemy as sa


revision = "0032_account_persistent_attempt_usage"
down_revision = "0031_account_attempt_plan"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_attempt_usage",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("attempts_used", sa.Integer(), server_default="0", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
        sa.CheckConstraint("attempts_used >= 0", name="ck_account_attempt_usage_attempts_used"),
    )

    op.execute(
        """
        INSERT INTO account_attempt_usage (user_id, attempts_used)
        SELECT users.id, 0
        FROM users
        ON CONFLICT (user_id) DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO account_attempt_usage (user_id, attempts_used)
        SELECT memberships.user_id, COUNT(DISTINCT attempts.id)
        FROM case_memberships AS memberships
        JOIN settlement_negotiation_attempts AS attempts
          ON attempts.case_id = memberships.case_id
        WHERE memberships.role = 'owner'
          AND memberships.revoked_at IS NULL
        GROUP BY memberships.user_id
        ON CONFLICT (user_id) DO UPDATE
        SET attempts_used = GREATEST(
            account_attempt_usage.attempts_used,
            EXCLUDED.attempts_used
        )
        """
    )


def downgrade() -> None:
    op.drop_table("account_attempt_usage")
