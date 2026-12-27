"""Add nullable hidden_at columns for reversible moderation hiding.

Revision ID: 0006_moderation_hidden_at
Revises: 0005_workspace_discussion_reads
Create Date: 2026-12-21 22:08:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_moderation_hidden_at"
down_revision: str | Sequence[str] | None = "0005_workspace_discussion_reads"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "task_comments",
        sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "discussions",
        sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "discussion_comments",
        sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "reviews",
        sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("reviews", "hidden_at")
    op.drop_column("discussion_comments", "hidden_at")
    op.drop_column("discussions", "hidden_at")
    op.drop_column("task_comments", "hidden_at")
