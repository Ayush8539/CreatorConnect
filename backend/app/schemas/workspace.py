from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.project import sanitize_markdown_text

TaskStatus = Literal["todo", "in_progress", "review", "done"]
TaskPriority = Literal["low", "medium", "high", "urgent"]
MilestoneStatus = Literal["open", "done"]


class _StrictWorkspaceSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")


class WorkspaceMemberSummary(BaseModel):
    """Active team member rendered in workspace header, assignees, and Team tab."""

    user_id: uuid.UUID
    username: str
    full_name: str
    headline: str | None = None
    avatar_url: str | None = None
    role_id: uuid.UUID | None = None
    role_title: str | None = None
    is_owner: bool
    joined_at: datetime
    links: dict[str, str] = Field(default_factory=dict)
    open_tasks_count: int = 0


class MilestoneResponse(BaseModel):
    """Workspace milestone with linked task completion metrics."""

    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    description: str | None = None
    due_date: date | None = None
    status: MilestoneStatus
    display_order: int
    total_tasks: int = 0
    done_tasks: int = 0
    is_overdue: bool = False
    suggest_complete: bool = False
    completed_at: datetime | None = None
    created_at: datetime


class MilestoneCreateRequest(_StrictWorkspaceSchema):
    title: str
    description: str | None = None
    due_date: date | None = None

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Milestone title is required.")
        if len(cleaned) > 120:
            raise ValueError("Milestone title cannot exceed 120 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def _validate_desc(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if len(cleaned) > 1000:
            raise ValueError("Milestone description cannot exceed 1000 characters.")
        return cleaned


class MilestoneUpdateRequest(_StrictWorkspaceSchema):
    title: str | None = None
    description: str | None = None
    due_date: date | None = None
    status: MilestoneStatus | None = None

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Milestone title cannot be blank.")
        if len(cleaned) > 120:
            raise ValueError("Milestone title cannot exceed 120 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def _validate_desc(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) > 1000:
            raise ValueError("Milestone description cannot exceed 1000 characters.")
        return cleaned or None


class MilestoneReorderRequest(_StrictWorkspaceSchema):
    milestone_ids: list[uuid.UUID] = Field(min_length=1)


class TaskAssigneeSummary(BaseModel):
    user_id: uuid.UUID
    username: str
    full_name: str
    avatar_url: str | None = None


class TaskCommentResponse(BaseModel):
    id: uuid.UUID
    task_id: uuid.UUID
    author_id: uuid.UUID
    author_username: str
    author_name: str
    author_avatar_url: str | None = None
    body: str
    created_at: datetime
    updated_at: datetime


class TaskCommentCreateRequest(_StrictWorkspaceSchema):
    body: str

    @field_validator("body")
    @classmethod
    def _validate_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Comment cannot be empty.")
        if len(cleaned) > 2000:
            raise ValueError("Comment cannot exceed 2000 characters.")
        return cleaned


class TaskSummaryResponse(BaseModel):
    """Kanban card / list row item returned by task list and mutations."""

    id: uuid.UUID
    project_id: uuid.UUID
    milestone_id: uuid.UUID | None = None
    milestone_title: str | None = None
    title: str
    description: str | None = None
    status: TaskStatus
    priority: TaskPriority
    assignee: TaskAssigneeSummary | None = None
    created_by: uuid.UUID
    creator_name: str
    creator_username: str
    due_date: date | None = None
    is_overdue: bool = False
    position: float
    comment_count: int = 0
    can_delete: bool = False
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ActivityEventItem(BaseModel):
    id: uuid.UUID
    type: str
    target_type: str | None = None
    target_id: uuid.UUID | None = None
    summary: str
    actor_id: uuid.UUID | None = None
    actor_name: str | None = None
    actor_avatar_url: str | None = None
    created_at: datetime


class TaskDetailResponse(TaskSummaryResponse):
    """Full task drawer payload including comments thread and task activity events."""

    comments: list[TaskCommentResponse] = Field(default_factory=list)
    activity: list[ActivityEventItem] = Field(default_factory=list)


class TaskCreateRequest(_StrictWorkspaceSchema):
    title: str
    description: str | None = None
    status: TaskStatus = "todo"
    priority: TaskPriority = "medium"
    assignee_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None
    due_date: date | None = None

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title is required.")
        if len(cleaned) > 160:
            raise ValueError("Task title cannot exceed 160 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def _validate_desc(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = sanitize_markdown_text(value)
        if not cleaned:
            return None
        if len(cleaned) > 4000:
            raise ValueError("Task description cannot exceed 4000 characters.")
        return cleaned


class TaskUpdateRequest(_StrictWorkspaceSchema):
    title: str | None = None
    description: str | None = None
    priority: TaskPriority | None = None
    assignee_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None
    due_date: date | None = None
    clear_assignee: bool = False
    clear_milestone: bool = False
    clear_due_date: bool = False

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be blank.")
        if len(cleaned) > 160:
            raise ValueError("Task title cannot exceed 160 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def _validate_desc(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = sanitize_markdown_text(value)
        if len(cleaned) > 4000:
            raise ValueError("Task description cannot exceed 4000 characters.")
        return cleaned or None


class TaskMoveRequest(_StrictWorkspaceSchema):
    """Target column + target index / neighbor position for deterministic Kanban sorting."""

    status: TaskStatus
    target_index: int | None = Field(default=None, ge=0)
    position: float | None = None


class TaskListResponse(BaseModel):
    items: list[TaskSummaryResponse] = Field(default_factory=list)
    total: int = 0
    is_read_only: bool = False


class DiscussionCommentResponse(BaseModel):
    id: uuid.UUID
    discussion_id: uuid.UUID
    author_id: uuid.UUID
    author_username: str
    author_name: str
    author_avatar_url: str | None = None
    body: str
    can_edit: bool = False
    can_delete: bool = False
    created_at: datetime
    updated_at: datetime


class DiscussionThreadSummary(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    author_id: uuid.UUID
    author_username: str
    author_name: str
    author_avatar_url: str | None = None
    title: str
    body: str
    is_pinned: bool
    is_announcement: bool
    is_unread: bool = False
    comment_count: int = 0
    last_activity_at: datetime
    can_edit: bool = False
    can_delete: bool = False
    created_at: datetime
    updated_at: datetime


class DiscussionThreadDetail(DiscussionThreadSummary):
    comments: list[DiscussionCommentResponse] = Field(default_factory=list)


class DiscussionCreateRequest(_StrictWorkspaceSchema):
    title: str
    body: str
    is_announcement: bool = False
    is_pinned: bool = False

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Discussion title is required.")
        if len(cleaned) > 160:
            raise ValueError("Discussion title cannot exceed 160 characters.")
        return cleaned

    @field_validator("body")
    @classmethod
    def _validate_body(cls, value: str) -> str:
        cleaned = sanitize_markdown_text(value)
        if not cleaned:
            raise ValueError("Discussion body is required.")
        if len(cleaned) > 8000:
            raise ValueError("Discussion body cannot exceed 8000 characters.")
        return cleaned


class DiscussionUpdateRequest(_StrictWorkspaceSchema):
    title: str | None = None
    body: str | None = None

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Discussion title cannot be blank.")
        if len(cleaned) > 160:
            raise ValueError("Discussion title cannot exceed 160 characters.")
        return cleaned

    @field_validator("body")
    @classmethod
    def _validate_body(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = sanitize_markdown_text(value)
        if not cleaned:
            raise ValueError("Discussion body cannot be blank.")
        if len(cleaned) > 8000:
            raise ValueError("Discussion body cannot exceed 8000 characters.")
        return cleaned


class DiscussionCommentCreateRequest(_StrictWorkspaceSchema):
    body: str

    @field_validator("body")
    @classmethod
    def _validate_body(cls, value: str) -> str:
        cleaned = sanitize_markdown_text(value)
        if not cleaned:
            raise ValueError("Comment cannot be empty.")
        if len(cleaned) > 2000:
            raise ValueError("Comment cannot exceed 2000 characters.")
        return cleaned


class DiscussionListResponse(BaseModel):
    items: list[DiscussionThreadSummary] = Field(default_factory=list)
    unread_count: int = 0
    discussions_locked: bool = False


class WorkspaceOverviewResponse(BaseModel):
    """Unified private workspace shell + overview payload."""

    project_id: uuid.UUID
    project_title: str
    project_slug: str
    project_status: str
    category: str
    stage: str
    summary: str
    repository_url: str | None = None
    website_url: str | None = None
    completed_at: datetime | None = None
    viewer_is_owner: bool
    tasks_read_only: bool
    discussions_locked: bool
    unread_discussions_count: int = 0
    total_tasks: int = 0
    done_tasks: int = 0
    open_tasks_count: int = 0
    upcoming_milestone: MilestoneResponse | None = None
    my_tasks: list[TaskSummaryResponse] = Field(default_factory=list)
    pinned_announcement: DiscussionThreadSummary | None = None
    members: list[WorkspaceMemberSummary] = Field(default_factory=list)
    recent_activity: list[ActivityEventItem] = Field(default_factory=list)
