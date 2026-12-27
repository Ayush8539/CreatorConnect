from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ApplicationStatus = Literal["pending", "accepted", "rejected", "withdrawn"]
InvitationStatus = Literal["pending", "accepted", "declined", "cancelled", "expired"]


class _StrictRecruitmentSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ApplicationCreateRequest(_StrictRecruitmentSchema):
    """Application submission payload enforcing 50-1000 char motivation message."""

    message: str
    portfolio_item_id: uuid.UUID | None = None

    @field_validator("message")
    @classmethod
    def _validate_message(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 50:
            raise ValueError("Application message must be at least 50 characters.")
        if len(cleaned) > 1000:
            raise ValueError("Application message cannot exceed 1000 characters.")
        return cleaned


class ApplicationRejectRequest(_StrictRecruitmentSchema):
    """Optional owner feedback note when declining an application."""

    decision_note: str | None = None

    @field_validator("decision_note")
    @classmethod
    def _validate_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if len(cleaned) > 500:
            raise ValueError("Decision note cannot exceed 500 characters.")
        return cleaned


class BulkRejectRequest(_StrictRecruitmentSchema):
    """Bulk rejection targetting either selected application IDs or a specific role."""

    role_id: uuid.UUID | None = None
    application_ids: list[uuid.UUID] | None = None
    decision_note: str | None = None

    @field_validator("decision_note")
    @classmethod
    def _validate_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if len(cleaned) > 500:
            raise ValueError("Decision note cannot exceed 500 characters.")
        return cleaned


class InvitationCreateRequest(_StrictRecruitmentSchema):
    """Direct owner invitation targeting an open-to-collaborate creator and open role."""

    invitee_id: uuid.UUID
    role_id: uuid.UUID
    message: str | None = None

    @field_validator("message")
    @classmethod
    def _validate_message(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if len(cleaned) > 500:
            raise ValueError("Invitation message cannot exceed 500 characters.")
        return cleaned


class MemberRemoveRequest(_StrictRecruitmentSchema):
    """Required explanation when a project owner removes an active collaborator."""

    reason: str

    @field_validator("reason")
    @classmethod
    def _validate_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Provide a clear reason when removing a team member.")
        if len(cleaned) > 500:
            raise ValueError("Removal reason cannot exceed 500 characters.")
        return cleaned


class OwnershipTransferRequest(_StrictRecruitmentSchema):
    """Confirm current account password before transferring project ownership."""

    new_owner_id: uuid.UUID
    current_password: str = Field(min_length=1, max_length=128)


class SkillMatchSummary(BaseModel):
    """Deterministic overlap between applicant profile skills and role skill tags."""

    required_total: int = 0
    required_matched: int = 0
    nice_to_have_total: int = 0
    nice_to_have_matched: int = 0
    matched_required_skills: list[str] = Field(default_factory=list)
    missing_required_skills: list[str] = Field(default_factory=list)
    matched_nice_skills: list[str] = Field(default_factory=list)
    missing_nice_skills: list[str] = Field(default_factory=list)


class ApplicantProfilePreview(BaseModel):
    """Public creator context shown on application cards."""

    user_id: uuid.UUID
    username: str
    full_name: str
    headline: str | None = None
    avatar_url: str | None = None
    location: str | None = None
    availability_hours_per_week: int = 0
    experience_level: str = "intermediate"
    skills: list[str] = Field(default_factory=list)


class PortfolioHighlight(BaseModel):
    """Compact link to the portfolio piece highlighted in an application."""

    id: uuid.UUID
    title: str
    description: str | None = None
    project_url: str | None = None
    repository_url: str | None = None


class ApplicationItemResponse(BaseModel):
    """Full representation of an application for applicant or owner views."""

    id: uuid.UUID
    project_id: uuid.UUID
    project_title: str
    project_slug: str
    project_status: str
    role_id: uuid.UUID
    role_title: str
    role_slots: int
    role_filled_count: int
    role_is_open: bool
    applicant_id: uuid.UUID
    applicant: ApplicantProfilePreview
    message: str
    portfolio_item: PortfolioHighlight | None = None
    profile_snapshot_url: str
    status: ApplicationStatus
    decision_note: str | None = None
    decided_at: datetime | None = None
    skill_match: SkillMatchSummary
    created_at: datetime
    updated_at: datetime


class MyApplicationsResponse(BaseModel):
    """Applicant's submitted applications grouped by status counts."""

    items: list[ApplicationItemResponse] = Field(default_factory=list)
    counts: dict[str, int] = Field(default_factory=dict)


class ProjectApplicationsRoleGroup(BaseModel):
    """Role bucket containing slot progress and applications for the owner manager."""

    role_id: uuid.UUID
    role_title: str
    slots: int
    filled_count: int
    is_open: bool
    required_skills: list[str] = Field(default_factory=list)
    nice_to_have_skills: list[str] = Field(default_factory=list)
    counts: dict[str, int] = Field(default_factory=dict)
    applications: list[ApplicationItemResponse] = Field(default_factory=list)


class ProjectApplicationsManagerResponse(BaseModel):
    """Owner applications management payload grouped per role."""

    project_id: uuid.UUID
    project_title: str
    project_slug: str
    project_status: str
    total_counts: dict[str, int] = Field(default_factory=dict)
    roles: list[ProjectApplicationsRoleGroup] = Field(default_factory=list)


class BulkRejectResponse(BaseModel):
    """Summary returned after bulk rejecting pending applications."""

    rejected_count: int
    rejected_ids: list[uuid.UUID] = Field(default_factory=list)


class InvitationItemResponse(BaseModel):
    """Project role invitation view shared by invitees and owners."""

    id: uuid.UUID
    project_id: uuid.UUID
    project_title: str
    project_slug: str
    project_status: str
    role_id: uuid.UUID
    role_title: str
    role_slots: int
    role_filled_count: int
    role_is_open: bool
    inviter_id: uuid.UUID
    inviter_name: str
    inviter_username: str
    inviter_avatar_url: str | None = None
    invitee_id: uuid.UUID
    invitee_name: str
    invitee_username: str
    invitee_headline: str | None = None
    invitee_avatar_url: str | None = None
    message: str | None = None
    status: InvitationStatus
    expires_at: datetime
    responded_at: datetime | None = None
    created_at: datetime


class InvitationListResponse(BaseModel):
    """List of incoming or project-scoped invitations with status totals."""

    items: list[InvitationItemResponse] = Field(default_factory=list)
    counts: dict[str, int] = Field(default_factory=dict)


class ProjectMemberDetailResponse(BaseModel):
    """Active team collaborator entry including role metadata and open task load."""

    id: uuid.UUID
    user_id: uuid.UUID
    username: str
    full_name: str
    headline: str | None = None
    avatar_url: str | None = None
    role_id: uuid.UUID | None = None
    role_title: str | None = None
    is_owner: bool
    joined_at: datetime
    open_tasks_count: int = 0


class ProjectMembersListResponse(BaseModel):
    """Active team roster response for team management panels."""

    project_id: uuid.UUID
    project_title: str
    project_slug: str
    project_status: str
    viewer_is_owner: bool
    viewer_is_member: bool
    members: list[ProjectMemberDetailResponse] = Field(default_factory=list)


class InvitableRoleOption(BaseModel):
    """Open unfilled role eligible to receive direct invitations."""

    role_id: uuid.UUID
    title: str
    slots: int
    filled_count: int


class InvitableProjectOption(BaseModel):
    """Owner's open project bundled with its invitable open roles."""

    project_id: uuid.UUID
    title: str
    slug: str
    roles: list[InvitableRoleOption] = Field(default_factory=list)
