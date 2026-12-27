from __future__ import annotations

import re
import uuid
from datetime import date, datetime
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.profile import validate_http_url

ProjectStage = Literal["idea", "prototype", "building", "launched"]
ProjectStatus = Literal["draft", "open", "in_progress", "completed", "archived"]
ExperienceLevel = Literal["beginner", "intermediate", "advanced"]
RoleSkillImportance = Literal["required", "nice_to_have"]

PROJECT_CATEGORIES: Final[tuple[str, ...]] = (
    "Web Apps",
    "AI & Data",
    "Developer Tools",
    "Design & Creative",
    "Mobile",
    "Games",
    "Civic & Campus",
    "EdTech",
    "Other",
)

_SCRIPT_BLOCK_RE = re.compile(
    r"<\s*(script|style|iframe|object|embed)\b[^>]*>.*?<\s*/\s*\1\s*>",
    re.IGNORECASE | re.DOTALL,
)
_OPEN_DANGEROUS_TAG_RE = re.compile(
    r"<\s*(script|iframe|object|embed|svg|meta|link|base)\b[^>]*>",
    re.IGNORECASE,
)
_EVENT_HANDLER_RE = re.compile(
    r"\bon[a-z]+\s*=\s*(?:(['\"]).*?\1|[^\s>]+)", re.IGNORECASE | re.DOTALL
)
_JS_URI_RE = re.compile(r"(javascript|vbscript|data\s*:\s*text/html)\s*:", re.IGNORECASE)


def sanitize_markdown_text(value: str) -> str:
    """Remove executable HTML tags, event handlers, and script URL schemes cleanly."""
    cleaned = value.replace("\x00", "")
    cleaned = _SCRIPT_BLOCK_RE.sub("", cleaned)
    cleaned = _OPEN_DANGEROUS_TAG_RE.sub("", cleaned)
    cleaned = _EVENT_HANDLER_RE.sub("", cleaned)
    cleaned = _JS_URI_RE.sub("", cleaned)
    return cleaned.strip()


def _validate_optional_cover_url(value: str | None) -> str | None:
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    if trimmed.startswith("/api/v1/media/covers/"):
        return trimmed
    return validate_http_url(trimmed, field_label="Cover image URL")


def _clean_tags(values: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in values:
        item = " ".join(raw.split()).strip().lower()
        if not item:
            continue
        if len(item) > 40:
            raise ValueError("Each tag must be 40 characters or fewer.")
        if item not in seen:
            seen.add(item)
            cleaned.append(item)
    if len(cleaned) > 10:
        raise ValueError("You can attach up to 10 tags.")
    return cleaned


class _StrictProjectSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class RoleSkillInput(_StrictProjectSchema):
    """Skill requirement attached to a project role."""

    skill_id: uuid.UUID
    importance: RoleSkillImportance = "required"


class RoleCreateRequest(_StrictProjectSchema):
    """Payload to create a collaborator role within a project."""

    title: str = Field(..., min_length=2, max_length=80)
    description: str = Field(default="", max_length=2000)
    slots: int = Field(default=1, ge=1, le=20)
    experience_level: ExperienceLevel = "intermediate"
    skills: list[RoleSkillInput] = Field(default_factory=list, max_length=20)

    @field_validator("description")
    @classmethod
    def sanitize_desc(cls, value: str) -> str:
        return sanitize_markdown_text(value)


class RoleUpdateRequest(_StrictProjectSchema):
    """Payload to update an existing project role."""

    title: str = Field(..., min_length=2, max_length=80)
    description: str = Field(default="", max_length=2000)
    slots: int = Field(..., ge=1, le=20)
    experience_level: ExperienceLevel = "intermediate"
    is_open: bool | None = None
    skills: list[RoleSkillInput] | None = Field(default=None, max_length=20)

    @field_validator("description")
    @classmethod
    def sanitize_desc(cls, value: str) -> str:
        return sanitize_markdown_text(value)


class RoleSkillsReplaceRequest(_StrictProjectSchema):
    """Replace required and nice-to-have skills for a role."""

    skills: list[RoleSkillInput] = Field(default_factory=list, max_length=20)


class ProjectCreateRequest(_StrictProjectSchema):
    """Create initial autosaving project draft."""

    title: str = Field(..., min_length=5, max_length=100)
    summary: str = Field(..., min_length=20, max_length=200)
    category: str = Field(..., min_length=2, max_length=60)
    stage: ProjectStage = "idea"
    description: str = Field(default="", max_length=8000)
    tags: list[str] = Field(default_factory=list, max_length=10)
    cover_image_url: str | None = None
    is_remote: bool = True
    location: str | None = Field(default=None, max_length=80)
    expected_duration: str | None = Field(default=None, max_length=60)
    weekly_commitment_hours: int | None = Field(default=None, ge=1, le=60)
    repository_url: str | None = None
    website_url: str | None = None
    roles: list[RoleCreateRequest] = Field(default_factory=list, max_length=8)

    @field_validator("title", "summary")
    @classmethod
    def normalize_text(cls, value: str) -> str:
        return " ".join(value.split())

    @field_validator("category")
    @classmethod
    def check_category(cls, value: str) -> str:
        cleaned = value.strip()
        if cleaned not in PROJECT_CATEGORIES:
            raise ValueError("Select a valid project category.")
        return cleaned

    @field_validator("description")
    @classmethod
    def sanitize_description(cls, value: str) -> str:
        return sanitize_markdown_text(value)

    @field_validator("tags")
    @classmethod
    def check_tags(cls, values: list[str]) -> list[str]:
        return _clean_tags(values)

    @field_validator("cover_image_url")
    @classmethod
    def check_cover(cls, value: str | None) -> str | None:
        return _validate_optional_cover_url(value)

    @field_validator("repository_url", "website_url")
    @classmethod
    def check_urls(cls, value: str | None) -> str | None:
        return validate_http_url(value, field_label="Project URL")


class ProjectUpdateRequest(_StrictProjectSchema):
    """Autosave or update project fields and optional draft details."""

    title: str | None = Field(default=None, min_length=5, max_length=100)
    summary: str | None = Field(default=None, min_length=20, max_length=200)
    category: str | None = Field(default=None, min_length=2, max_length=60)
    stage: ProjectStage | None = None
    description: str | None = Field(default=None, max_length=8000)
    tags: list[str] | None = Field(default=None, max_length=10)
    cover_image_url: str | None = None
    is_remote: bool | None = None
    location: str | None = Field(default=None, max_length=80)
    expected_duration: str | None = Field(default=None, max_length=60)
    weekly_commitment_hours: int | None = Field(default=None, ge=1, le=60)
    repository_url: str | None = None
    website_url: str | None = None

    @field_validator("category")
    @classmethod
    def check_category(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if cleaned not in PROJECT_CATEGORIES:
            raise ValueError("Select a valid project category.")
        return cleaned

    @field_validator("description")
    @classmethod
    def sanitize_description(cls, value: str | None) -> str | None:
        return sanitize_markdown_text(value) if value is not None else None

    @field_validator("tags")
    @classmethod
    def check_tags(cls, values: list[str] | None) -> list[str] | None:
        return _clean_tags(values) if values is not None else None

    @field_validator("cover_image_url")
    @classmethod
    def check_cover(cls, value: str | None) -> str | None:
        return _validate_optional_cover_url(value)

    @field_validator("repository_url", "website_url")
    @classmethod
    def check_urls(cls, value: str | None) -> str | None:
        return validate_http_url(value, field_label="Project URL")


class ProjectStartWorkRequest(_StrictProjectSchema):
    """Transition project from open to in_progress."""

    close_recruiting: bool = False


class ProjectCompleteRequest(_StrictProjectSchema):
    """Complete an in_progress project cleanly with explicit confirmation."""

    confirm: bool = False


class RoleToggleRequest(_StrictProjectSchema):
    """Open or close individual role recruiting."""

    is_open: bool


class RoleSkillResponse(BaseModel):
    """Curated skill requirement attached to a role."""

    id: uuid.UUID
    skill_id: uuid.UUID
    name: str
    slug: str
    category: str
    importance: str


class ProjectRoleResponse(BaseModel):
    """Collaborator role with slot progress, skills, and apply eligibility status."""

    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    description: str
    slots: int
    filled_count: int
    experience_level: str
    is_open: bool
    skills: list[RoleSkillResponse] = Field(default_factory=list)
    apply_eligible: bool
    apply_disabled_reason: str | None = None


class ProjectOwnerCard(BaseModel):
    """Public owner badge rendered on project detail & cards."""

    user_id: uuid.UUID
    username: str
    full_name: str
    headline: str | None = None
    avatar_url: str | None = None


class ProjectMemberSummary(BaseModel):
    """Accepted team collaborator entry."""

    user_id: uuid.UUID
    username: str
    full_name: str
    avatar_url: str | None = None
    role_title: str | None = None
    is_owner: bool
    joined_at: datetime


class ProjectBriefCard(BaseModel):
    """Compact project summary used for My Projects and More From This Owner."""

    id: uuid.UUID
    title: str
    slug: str
    summary: str
    category: str
    stage: str
    status: str
    cover_image_url: str | None = None
    open_roles_count: int
    total_roles_count: int
    weekly_commitment_hours: int | None = None
    is_remote: bool
    created_at: datetime
    published_at: datetime | None = None


class ActivityEventSummary(BaseModel):
    """Workspace timeline activity item shown on Owner Project Dashboard."""

    id: uuid.UUID
    type: str
    summary: str
    actor_name: str | None = None
    created_at: datetime


class ProjectDetailResponse(BaseModel):
    """Full project detail view adapted transparently for public vs owner view."""

    id: uuid.UUID
    slug: str
    title: str
    summary: str
    description: str
    category: str
    stage: str
    status: str
    is_remote: bool
    location: str | None = None
    expected_duration: str | None = None
    weekly_commitment_hours: int | None = None
    cover_image_url: str | None = None
    repository_url: str | None = None
    website_url: str | None = None
    tags: list[str] = Field(default_factory=list)
    published_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    is_owner: bool
    can_edit: bool
    can_publish: bool
    is_bookmarked: bool = False
    publish_missing_items: list[str] = Field(default_factory=list)
    owner: ProjectOwnerCard
    roles: list[ProjectRoleResponse] = Field(default_factory=list)
    members: list[ProjectMemberSummary] = Field(default_factory=list)
    more_from_owner: list[ProjectBriefCard] = Field(default_factory=list)
    applications_by_status: dict[str, int] | None = None


class ProjectOwnerDashboardResponse(BaseModel):
    """Dedicated owner overview for a project before full recruitment/workspace."""

    project: ProjectDetailResponse
    applications_by_status: dict[str, int]
    open_roles_count: int
    total_slots: int
    filled_slots: int
    open_tasks_count: int
    members: list[ProjectMemberSummary]
    recent_activity: list[ActivityEventSummary]


class MyProjectsResponse(BaseModel):
    """Current creator's owned and joined projects."""

    owned: list[ProjectBriefCard]
    joined: list[ProjectBriefCard]


ProjectSort = Literal["newest", "relevant", "most_bookmarked", "best_match", "closing_soon"]
SkillMatchMode = Literal["any", "all"]
PostedWithinWindow = Literal["24h", "7d", "30d"]


class ProjectSearchCard(BaseModel):
    """Discovery, trending, suggested, and saved project card payload (no public bookmark count)."""

    id: uuid.UUID
    slug: str
    title: str
    summary: str
    category: str
    stage: str
    status: str
    cover_image_url: str | None = None
    is_remote: bool
    location: str | None = None
    weekly_commitment_hours: int | None = None
    skills: list[str] = Field(default_factory=list)
    open_roles_count: int
    total_roles_count: int
    owner: ProjectOwnerCard
    published_at: datetime | None = None
    created_at: datetime
    is_bookmarked: bool = False
    matched_skills_count: int | None = None


class ProjectSearchResponse(BaseModel):
    """Paginated discovery search response with active sort indicator."""

    items: list[ProjectSearchCard]
    total: int
    page: int
    page_size: int
    applied_sort: str


class FacetBucket(BaseModel):
    """Facet value paired with available published project count."""

    value: str
    count: int


class ProjectFacetsResponse(BaseModel):
    """Available discovery filter facets across published projects."""

    categories: list[FacetBucket] = Field(default_factory=list)
    stages: list[FacetBucket] = Field(default_factory=list)
    experience_levels: list[FacetBucket] = Field(default_factory=list)
    remote_count: int = 0
    onsite_count: int = 0


class BookmarkToggleResponse(BaseModel):
    """Result after adding a bookmark."""

    project_id: uuid.UUID
    is_bookmarked: bool


class BookmarkedProjectsResponse(BaseModel):
    """Paginated list of user-saved bookmarked projects."""

    items: list[ProjectSearchCard]
    total: int
    page: int
    page_size: int


class ContinueTaskItem(BaseModel):
    """Upcoming workspace task due soon shown in Continue strip."""

    id: uuid.UUID
    project_id: uuid.UUID
    project_title: str
    project_slug: str
    title: str
    status: str
    priority: str
    due_date: date | None = None


class ContinueApplicationItem(BaseModel):
    """Pending role application shown in Continue strip."""

    id: uuid.UUID
    project_id: uuid.UUID
    project_title: str
    project_slug: str
    role_title: str
    status: str
    created_at: datetime


class OwnerPendingActionItem(BaseModel):
    """Owned project with applications awaiting owner review."""

    project_id: uuid.UUID
    project_title: str
    project_slug: str
    pending_count: int


class DashboardContinueSection(BaseModel):
    """In-flight work, drafts, and pending applications for the creator."""

    drafts: list[ProjectBriefCard] = Field(default_factory=list)
    tasks_due: list[ContinueTaskItem] = Field(default_factory=list)
    pending_applications: list[ContinueApplicationItem] = Field(default_factory=list)


class DashboardSummaryResponse(BaseModel):
    """Personalized logged-in home summary driven strictly by deterministic rules."""

    full_name: str
    username: str
    profile_completeness: int
    completeness_next_steps: list[str] = Field(default_factory=list)
    continue_items: DashboardContinueSection
    suggested_projects: list[ProjectSearchCard] = Field(default_factory=list)
    trending_projects: list[ProjectSearchCard] = Field(default_factory=list)
    recently_posted: list[ProjectSearchCard] = Field(default_factory=list)
    owner_pending_actions: list[OwnerPendingActionItem] = Field(default_factory=list)


class SuggestionClickRequest(_StrictProjectSchema):
    """Telemetry payload recorded asynchronously when clicking discovery/dashboard suggestions."""

    project_id: uuid.UUID
    source: Literal["dashboard", "discovery", "trending"] = "dashboard"
