"""Add pending_email and deletion_scheduled_at columns for Phase 4 auth lifecycle.

Revision ID: 0003_auth_lifecycle_columns
Revises: 0002_initial_schema
Create Date: 2026-12-09 10:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0003_auth_lifecycle_columns"
down_revision: str | Sequence[str] | None = "0002_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("deletion_scheduled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "email_verification_tokens",
        sa.Column("pending_email", sa.String(length=320), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("email_verification_tokens", "pending_email")
    op.drop_column("users", "deletion_scheduled_at")
