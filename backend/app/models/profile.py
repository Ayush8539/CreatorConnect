import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.identity import User

SKILL_CATEGORIES = (
    "frontend",
    "backend",
    "mobile",
    "data",
    "design",
    "devops",
    "game",
    "product",
    "other",
)


class Profile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Public creator profile, availability, interests, and links."""

    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint(
            "char_length(username) BETWEEN 3 AND 30 AND username ~ '^[a-z0-9_-]+$'",
            name="ck_profiles_username_format",
        ),
        CheckConstraint("bio IS NULL OR char_length(bio) <= 1000", name="ck_profiles_bio_length"),
        CheckConstraint(
            "experience_level IN ('beginner', 'intermediate', 'advanced')",
            name="ck_profiles_experience_level",
        ),
        CheckConstraint(
            "availability_hours_per_week BETWEEN 1 AND 40",
            name="ck_profiles_availability_range",
        ),
        CheckConstraint(
            "profile_completeness BETWEEN 0 AND 100",
            name="ck_profiles_completeness_range",
        ),
        CheckConstraint(
            "collaboration_goal IS NULL OR collaboration_goal IN "
            "('find_projects', 'find_teammates', 'both')",
            name="ck_profiles_collaboration_goal",
        ),
        CheckConstraint(
            "onboarding_step BETWEEN 1 AND 5",
            name="ck_profiles_onboarding_step",
        ),
        Index("uq_profiles_username_lower", text("lower(username)"), unique=True),
        Index("ix_profiles_open_to_collab", "open_to_collaborate"),
        Index("ix_profiles_experience_level", "experience_level"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    username: Mapped[str] = mapped_column(String(30), nullable=False)
    full_name: Mapped[str] = mapped_column(String(60), nullable=False)
    headline: Mapped[str | None] = mapped_column(String(100), nullable=True)
    bio: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    location: Mapped[str | None] = mapped_column(String(80), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    experience_level: Mapped[str] = mapped_column(String(20), nullable=False, default="beginner")
    availability_hours_per_week: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=10
    )
    open_to_collaborate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    interests: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    links: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    profile_completeness: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    username_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    collaboration_goal: Mapped[str | None] = mapped_column(String(30), nullable=True)
    onboarding_step: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1)
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    user: Mapped["User"] = relationship(back_populates="profile")


class Skill(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Curated skill catalog preventing duplicate free-text spellings."""

    __tablename__ = "skills"
    __table_args__ = (
        CheckConstraint(
            f"category IN {SKILL_CATEGORIES!r}",
            name="ck_skills_category",
        ),
        Index("uq_skills_name_lower", text("lower(name)"), unique=True),
        Index("ix_skills_category_active", "category", "is_active"),
    )

    name: Mapped[str] = mapped_column(String(60), nullable=False)
    slug: Mapped[str] = mapped_column(String(60), unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class SkillAlias(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Optional search alias mapping common variants to curated skills."""

    __tablename__ = "skill_aliases"
    __table_args__ = (
        Index("ix_skill_aliases_skill_id", "skill_id"),
        Index("uq_skill_aliases_alias_lower", text("lower(alias)"), unique=True),
    )

    skill_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("skills.id", ondelete="CASCADE"),
        nullable=False,
    )
    alias: Mapped[str] = mapped_column(String(60), nullable=False)


class UserSkill(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Member skill entry with proficiency rating and years of experience."""

    __tablename__ = "user_skills"
    __table_args__ = (
        UniqueConstraint("user_id", "skill_id", name="uq_user_skills_user_skill"),
        CheckConstraint("proficiency BETWEEN 1 AND 5", name="ck_user_skills_proficiency"),
        CheckConstraint(
            "years_experience >= 0 AND years_experience <= 50",
            name="ck_user_skills_years",
        ),
        Index("ix_user_skills_user_id", "user_id"),
        Index("ix_user_skills_skill_id", "skill_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    skill_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("skills.id", ondelete="RESTRICT"),
        nullable=False,
    )
    proficiency: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    years_experience: Mapped[Decimal] = mapped_column(
        Numeric(4, 1), nullable=False, default=Decimal("0.0")
    )


class PortfolioItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Portfolio artifact showcasing external or completed platform work."""

    __tablename__ = "portfolio_items"
    __table_args__ = (
        CheckConstraint(
            "description IS NULL OR char_length(description) <= 500",
            name="ck_portfolio_items_description_length",
        ),
        Index("ix_portfolio_items_user_order", "user_id", "display_order"),
        Index("ix_portfolio_items_linked_project_id", "linked_project_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    project_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    repository_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    image_urls: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    linked_project_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="SET NULL"),
        nullable=True,
    )


class SkillRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Member-submitted request for adding a missing skill to the curated catalog."""

    __tablename__ = "skill_requests"
    __table_args__ = (
        CheckConstraint(
            f"category IN {SKILL_CATEGORIES!r}",
            name="ck_skill_requests_category",
        ),
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')",
            name="ck_skill_requests_status",
        ),
        Index("ix_skill_requests_status_created", "status", "created_at"),
        Index("ix_skill_requests_requester_id", "requester_id"),
    )

    requester_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    notes: Mapped[str | None] = mapped_column(String(300), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
