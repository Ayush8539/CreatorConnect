"""Add onboarding progress/goal columns on profiles and skill_requests table.

Revision ID: 0004_profile_onboarding
Revises: 0003_auth_lifecycle_columns
Create Date: 2026-12-09 10:50:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_profile_onboarding"
down_revision: str | Sequence[str] | None = "0003_auth_lifecycle_columns"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SKILL_CATEGORY_CHECK = (
    "category IN ('frontend', 'backend', 'mobile', 'data', 'design', "
    "'devops', 'game', 'product', 'other')"
)


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("collaboration_goal", sa.String(length=30), nullable=True),
    )
    op.add_column(
        "profiles",
        sa.Column("onboarding_step", sa.SmallInteger(), nullable=False, server_default="1"),
    )
    op.add_column(
        "profiles",
        sa.Column("onboarding_completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        "ck_profiles_collaboration_goal",
        "profiles",
        "collaboration_goal IS NULL OR collaboration_goal IN "
        "('find_projects', 'find_teammates', 'both')",
    )
    op.create_check_constraint(
        "ck_profiles_onboarding_step",
        "profiles",
        "onboarding_step BETWEEN 1 AND 5",
    )

    op.create_table(
        "skill_requests",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "requester_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("category", sa.String(length=20), nullable=False),
        sa.Column("notes", sa.String(length=300), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column(
            "reviewed_by",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint(SKILL_CATEGORY_CHECK, name="ck_skill_requests_category"),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')",
            name="ck_skill_requests_status",
        ),
    )
    op.create_index("ix_skill_requests_status_created", "skill_requests", ["status", "created_at"])
    op.create_index("ix_skill_requests_requester_id", "skill_requests", ["requester_id"])


def downgrade() -> None:
    op.drop_index("ix_skill_requests_requester_id", table_name="skill_requests")
    op.drop_index("ix_skill_requests_status_created", table_name="skill_requests")
    op.drop_table("skill_requests")

    op.drop_constraint("ck_profiles_onboarding_step", "profiles", type_="check")
    op.drop_constraint("ck_profiles_collaboration_goal", "profiles", type_="check")
    op.drop_column("profiles", "onboarding_completed_at")
    op.drop_column("profiles", "onboarding_step")
    op.drop_column("profiles", "collaboration_goal")
