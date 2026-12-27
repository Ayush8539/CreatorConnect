from __future__ import annotations

import re
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Final, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.profile import SKILL_CATEGORIES

ExperienceLevel = Literal["beginner", "intermediate", "advanced"]
CollaborationGoal = Literal["find_projects", "find_teammates", "both"]
SkillCategory = Literal[
    "frontend",
    "backend",
    "mobile",
    "data",
    "design",
    "devops",
    "game",
    "product",
    "other",
]

USERNAME_RE: Final[re.Pattern[str]] = re.compile(r"^[a-z0-9_-]{3,30}$")

RESERVED_USERNAMES: Final[frozenset[str]] = frozenset(
    {
        "admin",
        "administrator",
        "api",
        "app",
        "auth",
        "dashboard",
        "design-system",
        "explore",
        "forgot-password",
        "help",
        "login",
        "logout",
        "me",
        "moderator",
        "notifications",
        "onboarding",
        "people",
        "profile",
        "profiles",
        "projects",
        "register",
        "reset-password",
        "root",
        "settings",
        "skills",
        "staff",
        "status",
        "support",
        "system",
        "u",
        "user",
        "users",
        "verify-email",
        "workspace",
    }
)

PROFICIENCY_LABELS: Final[dict[int, str]] = {
    1: "Learning",
    2: "Basic",
    3: "Comfortable",
    4: "Strong",
    5: "Expert",
}


def validate_http_url(value: str | None, *, field_label: str = "URL") -> str | None:
    """Validate optional external HTTP/HTTPS URL and reject dangerous schemes."""
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    if len(trimmed) > 500:
        raise ValueError(f"{field_label} cannot exceed 500 characters.")
    if any(ch.isspace() for ch in trimmed):
        raise ValueError(f"{field_label} cannot contain spaces.")
    parts = urlsplit(trimmed)
    if parts.scheme.lower() not in {"http", "https"} or not parts.netloc:
        raise ValueError(f"{field_label} must start with http:// or https://.")
    return trimmed


class _StrictProfileModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ProfileLinks(_StrictProfileModel):
    """External creator profile links."""

    website: str | None = None
    github: str | None = None
    linkedin: str | None = None
    dribbble: str | None = None
    behance: str | None = None

    @field_validator("website", "github", "linkedin", "dribbble", "behance")
    @classmethod
    def check_urls(cls, value: str | None) -> str | None:
        return validate_http_url(value, field_label="Link URL")


class ProfileUpdateRequest(_StrictProfileModel):
    """Full profile update payload."""

    full_name: str = Field(..., min_length=2, max_length=60)
    username: str = Field(..., min_length=3, max_length=30)
    headline: str | None = Field(default=None, max_length=100)
    bio: str | None = Field(default=None, max_length=1000)
    location: str | None = Field(default=None, max_length=80)
    experience_level: ExperienceLevel = "beginner"
    availability_hours_per_week: int = Field(default=10, ge=1, le=40)
    open_to_collaborate: bool = True
    interests: list[str] = Field(default_factory=list, max_length=10)
    links: ProfileLinks = Field(default_factory=ProfileLinks)
    collaboration_goal: CollaborationGoal | None = None

    @field_validator("full_name")
    @classmethod
    def normalize_full_name(cls, value: str) -> str:
        collapsed = " ".join(value.split())
        if len(collapsed) < 2:
            raise ValueError("Full name must contain at least 2 characters.")
        return collapsed

    @field_validator("username")
    @classmethod
    def validate_username_value(cls, value: str) -> str:
        lowered = value.strip().lower()
        if not USERNAME_RE.match(lowered):
            raise ValueError(
                "Username must be 3-30 lowercase characters (letters, digits, '_' or '-')."
            )
        if lowered in RESERVED_USERNAMES:
            raise ValueError("This username is reserved.")
        return lowered

    @field_validator("headline", "location", "bio")
    @classmethod
    def blank_to_none(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed if trimmed else None

    @field_validator("interests")
    @classmethod
    def sanitize_interests(cls, values: list[str]) -> list[str]:
        seen: set[str] = set()
        cleaned: list[str] = []
        for raw in values:
            item = " ".join(raw.split()).strip()
            if not item:
                continue
            if len(item) > 40:
                raise ValueError("Each interest label must be 40 characters or fewer.")
            key = item.lower()
            if key not in seen:
                seen.add(key)
                cleaned.append(item)
        if len(cleaned) > 10:
            raise ValueError("You can add up to 10 interests.")
        return cleaned


class OnboardingUpdateRequest(_StrictProfileModel):
    """Incremental onboarding wizard save payload allowing step jumps and skip."""

    full_name: str | None = Field(default=None, min_length=2, max_length=60)
    headline: str | None = Field(default=None, max_length=100)
    location: str | None = Field(default=None, max_length=80)
    experience_level: ExperienceLevel | None = None
    availability_hours_per_week: int | None = Field(default=None, ge=1, le=40)
    open_to_collaborate: bool | None = None
    interests: list[str] | None = Field(default=None, max_length=10)
    collaboration_goal: CollaborationGoal | None = None
    onboarding_step: int | None = Field(default=None, ge=1, le=5)
    completed: bool | None = None

    @field_validator("interests")
    @classmethod
    def sanitize_optional_interests(cls, values: list[str] | None) -> list[str] | None:
        if values is None:
            return None
        return ProfileUpdateRequest.sanitize_interests(values)


class UsernameAvailabilityResponse(BaseModel):
    """Username availability check result."""

    username: str
    available: bool
    reason: str | None = None


class SkillCatalogItem(BaseModel):
    """Curated skill item returned by catalog search."""

    id: uuid.UUID
    name: str
    slug: str
    category: str
    aliases: list[str] = Field(default_factory=list)


class SkillCatalogResponse(BaseModel):
    """Curated skills catalog response."""

    items: list[SkillCatalogItem]
    categories: list[str]


class UserSkillInput(_StrictProfileModel):
    """Single skill assignment for the current creator."""

    skill_id: uuid.UUID
    proficiency: int = Field(..., ge=1, le=5)
    years_experience: Decimal = Field(default=Decimal("0.5"), ge=Decimal("0"), le=Decimal("50"))


class ReplaceUserSkillsRequest(_StrictProfileModel):
    """Atomic replacement payload for a creator's skills (up to 30)."""

    skills: list[UserSkillInput] = Field(default_factory=list, max_length=30)


class UserSkillResponse(BaseModel):
    """Serialized creator skill with label metadata."""

    id: uuid.UUID
    skill_id: uuid.UUID
    name: str
    slug: str
    category: str
    proficiency: int
    proficiency_label: str
    years_experience: Decimal


class SkillRequestCreate(_StrictProfileModel):
    """Request payload when a user suggests a missing curated skill."""

    name: str = Field(..., min_length=2, max_length=60)
    category: SkillCategory
    notes: str | None = Field(default=None, max_length=300)

    @field_validator("category", mode="before")
    @classmethod
    def validate_cat(cls, value: object) -> str:
        raw = str(value).strip().lower()
        if raw not in SKILL_CATEGORIES:
            raise ValueError("Invalid skill category.")
        return raw


class SkillRequestResponse(BaseModel):
    """Submitted skill suggestion confirmation payload."""

    id: uuid.UUID
    name: str
    category: str
    notes: str | None = None
    status: str
    created_at: datetime


class PortfolioItemInput(_StrictProfileModel):
    """Create or update a portfolio showcase entry."""

    title: str = Field(..., min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    project_url: str | None = None
    repository_url: str | None = None
    image_urls: list[str] = Field(default_factory=list, max_length=4)
    tags: list[str] = Field(default_factory=list, max_length=10)
    linked_project_id: uuid.UUID | None = None

    @field_validator("project_url", "repository_url")
    @classmethod
    def validate_links(cls, value: str | None) -> str | None:
        return validate_http_url(value, field_label="Portfolio URL")

    @field_validator("image_urls")
    @classmethod
    def validate_images(cls, values: list[str]) -> list[str]:
        if len(values) > 4:
            raise ValueError("Portfolio items support up to 4 images.")
        cleaned: list[str] = []
        for url in values:
            item = url.strip()
            if not item:
                continue
            if not (
                item.startswith("/api/v1/media/")
                or validate_http_url(item, field_label="Image URL")
            ):
                raise ValueError("Invalid image URL.")
            cleaned.append(item)
        return cleaned

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, values: list[str]) -> list[str]:
        seen: set[str] = set()
        result: list[str] = []
        for raw in values:
            item = " ".join(raw.split()).strip()
            if item and item.lower() not in seen:
                seen.add(item.lower())
                result.append(item[:40])
        return result[:10]


class PortfolioReorderRequest(_StrictProfileModel):
    """Ordered list of portfolio item IDs owned by the user."""

    ordered_ids: list[uuid.UUID]


class PortfolioItemResponse(BaseModel):
    """Serialized portfolio entry."""

    id: uuid.UUID
    title: str
    description: str | None = None
    project_url: str | None = None
    repository_url: str | None = None
    image_urls: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    display_order: int
    linked_project_id: uuid.UUID | None = None
    created_at: datetime


class MediaUploadResponse(BaseModel):
    """Result returned after avatar or portfolio image processing."""

    url: str
    width: int
    height: int
    profile_completeness: int | None = None


class CompletedProjectPrefillItem(BaseModel):
    """Completed CreatorConnect project summary used to pre-fill a portfolio item."""

    id: uuid.UUID
    title: str
    slug: str
    summary: str
    repository_url: str | None = None
    website_url: str | None = None
    tags: list[str] = Field(default_factory=list)
    completed_at: datetime | None = None


class PublicProjectSummary(BaseModel):
    """Non-draft project owned by or contributed to by a creator."""

    id: uuid.UUID
    title: str
    slug: str
    summary: str
    status: str
    category: str
    is_owner: bool


class MyProfileResponse(BaseModel):
    """Complete authenticated creator profile, skills, portfolio, and onboarding state."""

    id: uuid.UUID
    user_id: uuid.UUID
    username: str
    full_name: str
    headline: str | None = None
    bio: str | None = None
    location: str | None = None
    avatar_url: str | None = None
    experience_level: str
    availability_hours_per_week: int
    open_to_collaborate: bool
    interests: list[str] = Field(default_factory=list)
    links: dict[str, str] = Field(default_factory=dict)
    profile_completeness: int
    completeness_next_steps: list[str] = Field(default_factory=list)
    can_change_username: bool
    username_changed_at: datetime | None = None
    username_next_change_at: datetime | None = None
    collaboration_goal: str | None = None
    onboarding_step: int
    onboarding_completed_at: datetime | None = None
    is_verified: bool
    member_since: datetime
    skills: list[UserSkillResponse] = Field(default_factory=list)
    portfolio_items: list[PortfolioItemResponse] = Field(default_factory=list)


class PublicProfileResponse(BaseModel):
    """Shareable public creator profile (never exposes email)."""

    user_id: uuid.UUID | None = None
    username: str
    full_name: str
    headline: str | None = None
    bio: str | None = None
    location: str | None = None
    avatar_url: str | None = None
    experience_level: str
    availability_hours_per_week: int
    open_to_collaborate: bool
    interests: list[str] = Field(default_factory=list)
    links: dict[str, str] = Field(default_factory=dict)
    profile_completeness: int
    collaboration_goal: str | None = None
    member_since: datetime
    is_authenticated_view: bool
    is_limited_preview: bool
    skills: list[UserSkillResponse] = Field(default_factory=list)
    portfolio_items: list[PortfolioItemResponse] = Field(default_factory=list)
    projects: list[PublicProjectSummary] = Field(default_factory=list)
    review_count: int = 0
    average_rating: float | None = None


class PersonTopSkill(BaseModel):
    """Compact skill chip rendered on people directory cards."""

    id: uuid.UUID
    name: str
    category: str
    proficiency: int


class PersonSummaryResponse(BaseModel):
    """Discoverable creator card in the people directory."""

    user_id: uuid.UUID
    username: str
    full_name: str
    headline: str | None = None
    location: str | None = None
    avatar_url: str | None = None
    experience_level: str
    availability_hours_per_week: int
    profile_completeness: int
    top_skills: list[PersonTopSkill] = Field(default_factory=list)


class PeopleDirectoryResponse(BaseModel):
    """Paginated people search envelope."""

    items: list[PersonSummaryResponse]
    total: int
    page: int
    page_size: int
