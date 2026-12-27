import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import ARRAY, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin


class Project(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Project listing with lifecycle status, full-text vector, and soft delete."""

    __tablename__ = "projects"
    __table_args__ = (
        CheckConstraint(
            "stage IN ('idea', 'prototype', 'building', 'launched')",
            name="ck_projects_stage",
        ),
        CheckConstraint(
            "status IN ('draft', 'open', 'in_progress', 'completed', 'archived')",
            name="ck_projects_status",
        ),
        CheckConstraint(
            "weekly_commitment_hours IS NULL OR weekly_commitment_hours BETWEEN 1 AND 60",
            name="ck_projects_weekly_hours",
        ),
        Index("ix_projects_owner_id", "owner_id"),
        Index("ix_projects_status_published", "status", "published_at"),
        Index("ix_projects_category_stage", "category", "stage"),
        Index("ix_projects_search_vector", "search_vector", postgresql_using="gin"),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(100), nullable=False)
    slug: Mapped[str] = mapped_column(String(140), unique=True, nullable=False)
    summary: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    stage: Mapped[str] = mapped_column(String(20), nullable=False, default="idea")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    is_remote: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    location: Mapped[str | None] = mapped_column(String(80), nullable=True)
    expected_duration: Mapped[str | None] = mapped_column(String(60), nullable=True)
    weekly_commitment_hours: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    repository_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    website_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    search_vector: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('english', coalesce(title, '') || ' ' || coalesce(summary, '') "
            "|| ' ' || coalesce(description, '') || ' ' || coalesce(cc_join_tags(tags), ''))",
            persisted=True,
        ),
        nullable=False,
    )


class ProjectRole(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Open or filled collaborator role within a project."""

    __tablename__ = "project_roles"
    __table_args__ = (
        CheckConstraint("slots >= 1", name="ck_project_roles_slots_min"),
        CheckConstraint(
            "filled_count >= 0 AND filled_count <= slots",
            name="ck_project_roles_filled_bounds",
        ),
        CheckConstraint(
            "experience_level IN ('beginner', 'intermediate', 'advanced')",
            name="ck_project_roles_experience_level",
        ),
        Index("ix_project_roles_project_open", "project_id", "is_open"),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(String(2000), nullable=False, default="")
    slots: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1)
    filled_count: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    experience_level: Mapped[str] = mapped_column(
        String(20), nullable=False, default="intermediate"
    )
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class RoleSkill(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Skill requirement attached to a project role."""

    __tablename__ = "role_skills"
    __table_args__ = (
        UniqueConstraint("role_id", "skill_id", name="uq_role_skills_role_skill"),
        CheckConstraint(
            "importance IN ('required', 'nice_to_have')",
            name="ck_role_skills_importance",
        ),
        Index("ix_role_skills_role_id", "role_id"),
        Index("ix_role_skills_skill_id", "skill_id"),
    )

    role_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("project_roles.id", ondelete="CASCADE"),
        nullable=False,
    )
    skill_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("skills.id", ondelete="RESTRICT"),
        nullable=False,
    )
    importance: Mapped[str] = mapped_column(String(20), nullable=False, default="required")


class Bookmark(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Saved project bookmark private to the member."""

    __tablename__ = "bookmarks"
    __table_args__ = (
        UniqueConstraint("user_id", "project_id", name="uq_bookmarks_user_project"),
        Index("ix_bookmarks_user_id", "user_id"),
        Index("ix_bookmarks_project_id", "project_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
    )
