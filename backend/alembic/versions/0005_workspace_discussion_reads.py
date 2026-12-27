"""Add discussion_reads table for per-user workspace thread read tracking.

Revision ID: 0005_workspace_discussion_reads
Revises: 0004_profile_onboarding
Create Date: 2026-12-17 23:38:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005_workspace_discussion_reads"
down_revision: str | Sequence[str] | None = "0004_profile_onboarding"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "discussion_reads",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "discussion_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("discussions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "discussion_id",
            "user_id",
            name="uq_discussion_reads_discussion_user",
        ),
    )
    op.create_index("ix_discussion_reads_user_id", "discussion_reads", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_discussion_reads_user_id", table_name="discussion_reads")
    op.drop_table("discussion_reads")
