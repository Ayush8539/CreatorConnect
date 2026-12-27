from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ReportTargetType = Literal["user", "project", "discussion", "comment", "review"]
ReportReason = Literal["spam", "harassment", "inappropriate", "impersonation", "other"]
ReportStatus = Literal["open", "reviewing", "resolved", "dismissed"]
ModerationActionType = Literal[
    "dismiss",
    "warn_user",
    "hide_content",
    "deactivate_project",
    "deactivate_user",
]
SkillCategory = Literal[
    "frontend",
    "backend",
    "mobile",
    "data",
    "design",
    "devops",
    "product",
    "other",
]


# ---------------------------------------------------------------------------
# Reviews (11.1)
# ---------------------------------------------------------------------------


class ReviewCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reviewee_id: uuid.UUID
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None


class ReviewAuthorSummary(BaseModel):
    user_id: uuid.UUID
    username: str
    full_name: str
    avatar_url: str | None = None


class ReviewItemResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_title: str
    project_slug: str
    reviewer: ReviewAuthorSummary
    reviewee: ReviewAuthorSummary
    rating: int
    comment: str | None = None
    is_hidden: bool = False
    created_at: datetime


class UserReviewsResponse(BaseModel):
    username: str
    review_count: int
    average_rating: float | None = None
    average_rating_min_threshold: int = 3
    items: list[ReviewItemResponse] = Field(default_factory=list)


class ReviewableTeammate(BaseModel):
    user_id: uuid.UUID
    username: str
    full_name: str
    avatar_url: str | None = None
    role_title: str | None = None
    already_reviewed: bool = False


class ProjectReviewStatusResponse(BaseModel):
    project_id: uuid.UUID
    project_status: str
    completed_at: datetime | None = None
    window_ends_at: datetime | None = None
    can_review_now: bool
    teammates: list[ReviewableTeammate] = Field(default_factory=list)
    submitted_reviews: list[ReviewItemResponse] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Reporting (11.2)
# ---------------------------------------------------------------------------


class ReportCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_type: ReportTargetType
    target_id: uuid.UUID
    reason: ReportReason
    details: str | None = Field(default=None, max_length=1000)

    @field_validator("details")
    @classmethod
    def clean_details(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None


class ReportConfirmationResponse(BaseModel):
    id: uuid.UUID
    target_type: ReportTargetType
    target_id: uuid.UUID
    reason: ReportReason
    status: ReportStatus
    message: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Admin moderation & dashboard (11.3 - 11.4)
# ---------------------------------------------------------------------------


class AdminReportItem(BaseModel):
    id: uuid.UUID
    reporter_id: uuid.UUID
    reporter_username: str
    reporter_name: str
    target_type: ReportTargetType
    target_id: uuid.UUID
    target_summary: str
    target_link: str | None = None
    target_owner_id: uuid.UUID | None = None
    reason: ReportReason
    details: str | None = None
    status: ReportStatus
    handled_by: uuid.UUID | None = None
    handled_at: datetime | None = None
    created_at: datetime


class AdminReportListResponse(BaseModel):
    items: list[AdminReportItem] = Field(default_factory=list)
    total: int = 0
    open_count: int = 0


class AdminModerationActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: ModerationActionType
    reason: str = Field(min_length=3, max_length=500)
    notify_reporter: bool = True

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 3:
            raise ValueError("Provide a short reason (at least 3 characters).")
        return trimmed


class AdminModerationActionResponse(BaseModel):
    report: AdminReportItem
    action: ModerationActionType
    message: str


class WeeklyMetricPoint(BaseModel):
    week_start: str
    count: int


class AdminOverviewStats(BaseModel):
    total_users: int
    active_users: int
    projects_by_status: dict[str, int]
    total_applications: int
    accepted_teams: int
    open_reports: int
    pending_skill_requests: int
    weekly_signups: list[WeeklyMetricPoint] = Field(default_factory=list)
    weekly_projects: list[WeeklyMetricPoint] = Field(default_factory=list)
    weekly_applications: list[WeeklyMetricPoint] = Field(default_factory=list)


class AdminUserItem(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    full_name: str
    role: str
    is_active: bool
    email_verified: bool
    created_at: datetime
    last_login_at: datetime | None = None


class AdminUserListResponse(BaseModel):
    items: list[AdminUserItem] = Field(default_factory=list)
    total: int = 0


class AdminUserStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: bool
    reason: str = Field(min_length=3, max_length=500)


class AdminProjectItem(BaseModel):
    id: uuid.UUID
    title: str
    slug: str
    owner_username: str
    owner_name: str
    category: str
    status: str
    is_deleted: bool
    created_at: datetime
    published_at: datetime | None = None


class AdminProjectListResponse(BaseModel):
    items: list[AdminProjectItem] = Field(default_factory=list)
    total: int = 0


class AdminProjectStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["deactivate", "restore"]
    reason: str = Field(min_length=3, max_length=500)


class AdminSkillItem(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    category: str
    is_active: bool
    usage_count: int = 0
    aliases: list[str] = Field(default_factory=list)


class AdminSkillCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=60)
    category: SkillCategory
    aliases: list[str] = Field(default_factory=list, max_length=10)


class AdminSkillUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=60)
    category: SkillCategory | None = None
    is_active: bool | None = None


class AdminSkillMergeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_skill_id: uuid.UUID
    target_skill_id: uuid.UUID
    reason: str = Field(default="Duplicate skill merged", min_length=3, max_length=300)


class AdminSkillRequestItem(BaseModel):
    id: uuid.UUID
    requester_id: uuid.UUID
    requester_username: str
    name: str
    category: str
    notes: str | None = None
    status: str
    created_at: datetime
    reviewed_at: datetime | None = None


class AdminSkillRequestReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approve", "reject"]
    reason: str | None = Field(default=None, max_length=300)


class AdminSkillCatalogResponse(BaseModel):
    skills: list[AdminSkillItem] = Field(default_factory=list)
    skill_requests: list[AdminSkillRequestItem] = Field(default_factory=list)


class AdminAuditLogItem(BaseModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None = None
    actor_username: str | None = None
    action: str
    target_type: str | None = None
    target_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class AdminAuditLogListResponse(BaseModel):
    items: list[AdminAuditLogItem] = Field(default_factory=list)
    total: int = 0
