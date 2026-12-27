from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session as DbSession

from app.core.dependencies import get_current_user, get_db
from app.models.identity import User
from app.schemas.workspace import (
    ActivityEventItem,
    DiscussionCommentCreateRequest,
    DiscussionCreateRequest,
    DiscussionListResponse,
    DiscussionThreadDetail,
    DiscussionThreadSummary,
    DiscussionUpdateRequest,
    MilestoneCreateRequest,
    MilestoneReorderRequest,
    MilestoneResponse,
    MilestoneUpdateRequest,
    TaskCommentCreateRequest,
    TaskCreateRequest,
    TaskDetailResponse,
    TaskListResponse,
    TaskMoveRequest,
    TaskSummaryResponse,
    TaskUpdateRequest,
    WorkspaceOverviewResponse,
)
from app.services import workspace as workspace_service


class PinDiscussionRequest(BaseModel):
    is_pinned: bool


router = APIRouter(tags=["workspace"])


@router.get(
    "/workspace/{project_id}/overview",
    response_model=WorkspaceOverviewResponse,
)
def get_workspace_overview(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WorkspaceOverviewResponse:
    """Private workspace overview shell + metrics (members only)."""
    return workspace_service.get_workspace_overview(db, project_id=project_id, viewer=current_user)


@router.get(
    "/workspace/{project_id}/activity",
    response_model=list[ActivityEventItem],
)
def list_workspace_activity(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ActivityEventItem]:
    """Chronological workspace activity stream (members only)."""
    return workspace_service.list_workspace_activity(db, project_id=project_id, viewer=current_user)


@router.get(
    "/workspace/{project_id}/tasks",
    response_model=TaskListResponse,
)
def list_workspace_tasks(
    project_id: uuid.UUID,
    assignee_id: uuid.UUID | None = Query(default=None),
    priority: str | None = Query(default=None, pattern="^(low|medium|high|urgent)$"),
    milestone_id: uuid.UUID | None = Query(default=None),
    overdue: bool = Query(default=False),
    my_tasks: bool = Query(default=False),
    q: str | None = Query(default=None, max_length=120),
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TaskListResponse:
    """List tasks for the project Kanban board and sortable list table."""
    return workspace_service.list_workspace_tasks(
        db,
        project_id=project_id,
        viewer=current_user,
        assignee_id=assignee_id,
        priority=priority,
        milestone_id=milestone_id,
        overdue=overdue,
        my_tasks=my_tasks,
        q=q,
    )


@router.post(
    "/workspace/{project_id}/tasks",
    response_model=TaskDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_workspace_task(
    project_id: uuid.UUID,
    payload: TaskCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TaskDetailResponse:
    """Create a Kanban task in the project workspace."""
    return workspace_service.create_task(
        db, project_id=project_id, creator=current_user, payload=payload
    )


@router.get("/tasks/{task_id}", response_model=TaskDetailResponse)
def get_workspace_task_detail(
    task_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TaskDetailResponse:
    """Fetch full task details, comments, and task activity history."""
    return workspace_service.get_task_detail(db, task_id=task_id, viewer=current_user)


@router.put("/tasks/{task_id}", response_model=TaskDetailResponse)
def update_workspace_task(
    task_id: uuid.UUID,
    payload: TaskUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TaskDetailResponse:
    """Update a workspace task's fields, assignee, priority, or milestone."""
    return workspace_service.update_task(db, task_id=task_id, actor=current_user, payload=payload)


@router.post("/tasks/{task_id}/move", response_model=TaskSummaryResponse)
def move_workspace_task(
    task_id: uuid.UUID,
    payload: TaskMoveRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TaskSummaryResponse:
    """Move a task across/within Kanban columns and persist fractional position."""
    return workspace_service.move_task(db, task_id=task_id, actor=current_user, payload=payload)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace_task(
    task_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    """Delete a task (only creator, assignee, or owner)."""
    workspace_service.delete_task(db, task_id=task_id, actor=current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/tasks/{task_id}/comments",
    response_model=TaskDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_task_comment(
    task_id: uuid.UUID,
    payload: TaskCommentCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TaskDetailResponse:
    """Post a comment in the task detail drawer."""
    return workspace_service.add_task_comment(
        db, task_id=task_id, author=current_user, payload=payload
    )


@router.get(
    "/workspace/{project_id}/milestones",
    response_model=list[MilestoneResponse],
)
def list_workspace_milestones(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[MilestoneResponse]:
    """List workspace milestones with linked task progress metrics."""
    return workspace_service.list_milestones(db, project_id=project_id, viewer=current_user)


@router.post(
    "/workspace/{project_id}/milestones",
    response_model=MilestoneResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_workspace_milestone(
    project_id: uuid.UUID,
    payload: MilestoneCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MilestoneResponse:
    """Create a new workspace milestone."""
    return workspace_service.create_milestone(
        db, project_id=project_id, actor=current_user, payload=payload
    )


@router.put(
    "/workspace/{project_id}/milestones/reorder",
    response_model=list[MilestoneResponse],
)
def reorder_workspace_milestones(
    project_id: uuid.UUID,
    payload: MilestoneReorderRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[MilestoneResponse]:
    """Reorder milestones for a project."""
    return workspace_service.reorder_milestones(
        db, project_id=project_id, actor=current_user, payload=payload
    )


@router.put("/milestones/{milestone_id}", response_model=MilestoneResponse)
def update_workspace_milestone(
    milestone_id: uuid.UUID,
    payload: MilestoneUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MilestoneResponse:
    """Edit milestone title, due date, description, or status."""
    return workspace_service.update_milestone(
        db, milestone_id=milestone_id, actor=current_user, payload=payload
    )


@router.delete("/milestones/{milestone_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace_milestone(
    milestone_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    """Delete a milestone and unlink associated tasks."""
    workspace_service.delete_milestone(db, milestone_id=milestone_id, actor=current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/workspace/{project_id}/discussions",
    response_model=DiscussionListResponse,
)
def list_workspace_discussions(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionListResponse:
    """List discussion threads & announcements with per-user unread indicators."""
    return workspace_service.list_discussions(db, project_id=project_id, viewer=current_user)


@router.post(
    "/workspace/{project_id}/discussions",
    response_model=DiscussionThreadDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_workspace_discussion(
    project_id: uuid.UUID,
    payload: DiscussionCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadDetail:
    """Create a discussion thread or owner-only announcement."""
    return workspace_service.create_discussion(
        db, project_id=project_id, author=current_user, payload=payload
    )


@router.get("/discussions/{discussion_id}", response_model=DiscussionThreadDetail)
def get_workspace_discussion_detail(
    discussion_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadDetail:
    """Fetch full discussion thread and comments."""
    return workspace_service.get_discussion_detail(
        db, discussion_id=discussion_id, viewer=current_user
    )


@router.put("/discussions/{discussion_id}", response_model=DiscussionThreadDetail)
def update_workspace_discussion(
    discussion_id: uuid.UUID,
    payload: DiscussionUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadDetail:
    """Edit own discussion post."""
    return workspace_service.update_discussion(
        db, discussion_id=discussion_id, actor=current_user, payload=payload
    )


@router.delete("/discussions/{discussion_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace_discussion(
    discussion_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    """Delete a discussion thread (author or owner)."""
    workspace_service.delete_discussion(db, discussion_id=discussion_id, actor=current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/discussions/{discussion_id}/pin", response_model=DiscussionThreadDetail)
def toggle_discussion_pin(
    discussion_id: uuid.UUID,
    payload: PinDiscussionRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadDetail:
    """Pin or unpin a workspace discussion (owner only)."""
    return workspace_service.pin_discussion(
        db,
        discussion_id=discussion_id,
        owner=current_user,
        is_pinned=payload.is_pinned,
    )


@router.post("/discussions/{discussion_id}/read", response_model=DiscussionThreadSummary)
def mark_workspace_discussion_read(
    discussion_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadSummary:
    """Record current user's read timestamp on a discussion thread."""
    return workspace_service.mark_discussion_read(
        db, discussion_id=discussion_id, viewer=current_user
    )


@router.post(
    "/discussions/{discussion_id}/comments",
    response_model=DiscussionThreadDetail,
    status_code=status.HTTP_201_CREATED,
)
def post_discussion_comment(
    discussion_id: uuid.UUID,
    payload: DiscussionCommentCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadDetail:
    """Post a reply inside a workspace discussion thread."""
    return workspace_service.add_discussion_comment(
        db, discussion_id=discussion_id, author=current_user, payload=payload
    )


@router.delete("/discussion-comments/{comment_id}", response_model=DiscussionThreadDetail)
def delete_workspace_discussion_comment(
    comment_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DiscussionThreadDetail:
    """Delete a discussion comment (author or owner)."""
    return workspace_service.delete_discussion_comment(
        db, comment_id=comment_id, actor=current_user
    )
