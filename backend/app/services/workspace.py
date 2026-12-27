from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Final, cast

from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.models.collaboration import (
    ActivityEvent,
    Discussion,
    DiscussionComment,
    DiscussionRead,
    Milestone,
    Task,
    TaskComment,
)
from app.models.identity import User
from app.models.profile import Profile
from app.models.project import Project, ProjectRole
from app.models.recruitment import Membership
from app.schemas.workspace import (
    ActivityEventItem,
    DiscussionCommentCreateRequest,
    DiscussionCommentResponse,
    DiscussionCreateRequest,
    DiscussionListResponse,
    DiscussionThreadDetail,
    DiscussionThreadSummary,
    DiscussionUpdateRequest,
    MilestoneCreateRequest,
    MilestoneReorderRequest,
    MilestoneResponse,
    MilestoneStatus,
    MilestoneUpdateRequest,
    TaskAssigneeSummary,
    TaskCommentCreateRequest,
    TaskCommentResponse,
    TaskCreateRequest,
    TaskDetailResponse,
    TaskListResponse,
    TaskMoveRequest,
    TaskPriority,
    TaskStatus,
    TaskSummaryResponse,
    TaskUpdateRequest,
    WorkspaceMemberSummary,
    WorkspaceOverviewResponse,
)
from app.services.notifications import dispatch_notification, extract_mentioned_usernames

COLUMN_LABELS: Final[dict[str, str]] = {
    "todo": "To do",
    "in_progress": "In progress",
    "review": "Review",
    "done": "Done",
}
DISCUSSION_POST_COMPLETION_DAYS: Final[int] = 30
DEFAULT_POSITION_STEP: Final[Decimal] = Decimal("1000.000000")


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _require_workspace_member(
    project_id: uuid.UUID,
    db: DbSession,
    viewer: User,
) -> Project:
    """Enforce strict workspace privacy: non-members and removed members receive 404."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Workspace not found.")

    if project.owner_id == viewer.id:
        return project

    membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == viewer.id,
            Membership.left_at.is_(None),
        )
    )
    if membership is None:
        raise AppError(status_code=404, code="not_found", message="Workspace not found.")
    return project


def _require_workspace_owner(
    project_id: uuid.UUID,
    db: DbSession,
    viewer: User,
) -> Project:
    """Require active membership (404 otherwise), then owner role (403 otherwise)."""
    project = _require_workspace_member(project_id, db, viewer)
    if project.owner_id != viewer.id:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the project owner can perform this action.",
        )
    return project


def _are_tasks_read_only(project: Project) -> bool:
    return project.status in {"completed", "archived"}


def _are_discussions_locked(project: Project, now: datetime | None = None) -> bool:
    if project.status == "archived":
        return True
    if project.status == "completed" and project.completed_at is not None:
        current = now or _utcnow()
        cutoff = _as_utc(project.completed_at) + timedelta(days=DISCUSSION_POST_COMPLETION_DAYS)
        return current >= cutoff
    return False


def _require_tasks_writable(project: Project) -> None:
    if _are_tasks_read_only(project):
        raise AppError(
            status_code=409,
            code="workspace_read_only",
            message="Tasks and milestones are read-only once a project is completed or archived.",
        )


def _require_discussions_writable(project: Project) -> None:
    if _are_discussions_locked(project):
        raise AppError(
            status_code=409,
            code="discussions_locked",
            message="Workspace discussions are locked for this project.",
        )


def _is_active_member_id(db: DbSession, project: Project, user_id: uuid.UUID) -> bool:
    if user_id == project.owner_id:
        return True
    membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == user_id,
            Membership.left_at.is_(None),
        )
    )
    return membership is not None


def _get_active_member_ids(db: DbSession, project: Project) -> set[uuid.UUID]:
    memberships = db.scalars(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.left_at.is_(None),
        )
    ).all()
    ids = {m.user_id for m in memberships}
    ids.add(project.owner_id)
    return ids


def _get_actor_name(db: DbSession, user_id: uuid.UUID) -> str:
    prof = db.scalar(select(Profile).where(Profile.user_id == user_id))
    return prof.full_name if prof else "A teammate"


def _add_activity(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    actor_id: uuid.UUID,
    event_type: str,
    target_type: str,
    target_id: uuid.UUID,
    summary: str,
) -> None:
    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project_id,
            actor_id=actor_id,
            type=event_type,
            target_type=target_type,
            target_id=target_id,
            summary=summary[:300],
        )
    )


def _add_notification(
    db: DbSession,
    *,
    user_id: uuid.UUID,
    notif_type: str,
    title: str,
    body: str,
    link: str,
    data: dict[str, str] | None = None,
) -> None:
    dispatch_notification(
        db,
        user_id=user_id,
        notif_type=notif_type,
        title=title,
        body=body,
        link=link,
        data=data,
        settings=get_settings(),
    )


def _notify_mentions(
    db: DbSession,
    *,
    project: Project,
    actor: User,
    actor_name: str,
    text: str,
    link: str,
    context_title: str,
    already_notified_ids: set[uuid.UUID] | None = None,
    data: dict[str, str] | None = None,
) -> None:
    """Resolve @username mentions strictly among active project members."""
    usernames = extract_mentioned_usernames(text)
    if not usernames:
        return
    member_ids = _get_active_member_ids(db, project)
    excluded = (already_notified_ids or set()) | {actor.id}
    candidates = member_ids - excluded
    if not candidates:
        return
    profiles = db.scalars(select(Profile).where(Profile.user_id.in_(candidates))).all()
    for profile in profiles:
        if profile.username.lower() not in usernames:
            continue
        _add_notification(
            db,
            user_id=profile.user_id,
            notif_type="mention.created",
            title=f'{actor_name} mentioned you in "{context_title}"',
            body=text[:140],
            link=link,
            data={"project_id": str(project.id), **(data or {})},
        )


def _clean_links(raw: object) -> dict[str, str]:
    if not isinstance(raw, dict):
        return {}
    return {
        str(k): str(v)
        for k, v in raw.items()
        if isinstance(k, str) and isinstance(v, str) and v.strip()
    }


def _build_workspace_members(
    db: DbSession,
    project: Project,
    all_tasks: list[Task],
) -> list[WorkspaceMemberSummary]:
    memberships = db.scalars(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.left_at.is_(None),
        )
    ).all()

    user_ids = {m.user_id for m in memberships} | {project.owner_id}
    profiles = (
        db.scalars(select(Profile).where(Profile.user_id.in_(user_ids))).all() if user_ids else []
    )
    profiles_by_user = {p.user_id: p for p in profiles}

    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    role_title_by_id = {r.id: r.title for r in roles}

    open_counts: dict[uuid.UUID, int] = {}
    for task in all_tasks:
        if task.status != "done" and task.assignee_id is not None:
            open_counts[task.assignee_id] = open_counts.get(task.assignee_id, 0) + 1

    members_by_uid: dict[uuid.UUID, WorkspaceMemberSummary] = {}
    for m in memberships:
        prof = profiles_by_user.get(m.user_id)
        is_owner = m.is_owner or m.user_id == project.owner_id
        role_title = (
            "Owner"
            if is_owner
            else (role_title_by_id.get(m.role_id) if m.role_id else "Collaborator")
        )
        members_by_uid[m.user_id] = WorkspaceMemberSummary(
            user_id=m.user_id,
            username=prof.username if prof else f"user_{m.user_id.hex[:8]}",
            full_name=prof.full_name if prof else "Member",
            headline=prof.headline if prof else None,
            avatar_url=prof.avatar_url if prof else None,
            role_id=m.role_id,
            role_title=role_title,
            is_owner=is_owner,
            joined_at=m.joined_at,
            links=_clean_links(prof.links if prof else {}),
            open_tasks_count=open_counts.get(m.user_id, 0),
        )

    if project.owner_id not in members_by_uid:
        owner_prof = profiles_by_user.get(project.owner_id)
        members_by_uid[project.owner_id] = WorkspaceMemberSummary(
            user_id=project.owner_id,
            username=(owner_prof.username if owner_prof else f"user_{project.owner_id.hex[:8]}"),
            full_name=owner_prof.full_name if owner_prof else "Owner",
            headline=owner_prof.headline if owner_prof else None,
            avatar_url=owner_prof.avatar_url if owner_prof else None,
            role_id=None,
            role_title="Owner",
            is_owner=True,
            joined_at=project.created_at,
            links=_clean_links(owner_prof.links if owner_prof else {}),
            open_tasks_count=open_counts.get(project.owner_id, 0),
        )

    items = list(members_by_uid.values())
    items.sort(key=lambda item: (not item.is_owner, _as_utc(item.joined_at)))
    return items


def _serialize_milestones(
    milestones: list[Milestone],
    all_tasks: list[Task],
) -> list[MilestoneResponse]:
    today = _utcnow().date()
    counts_by_milestone: dict[uuid.UUID, tuple[int, int]] = {}
    for task in all_tasks:
        if task.milestone_id is None:
            continue
        total, done = counts_by_milestone.get(task.milestone_id, (0, 0))
        counts_by_milestone[task.milestone_id] = (
            total + 1,
            done + (1 if task.status == "done" else 0),
        )

    ordered = sorted(milestones, key=lambda m: (m.display_order, _as_utc(m.created_at)))
    result: list[MilestoneResponse] = []
    for m in ordered:
        total, done = counts_by_milestone.get(m.id, (0, 0))
        is_overdue = m.status == "open" and m.due_date is not None and m.due_date < today
        suggest_complete = m.status == "open" and total > 0 and done == total
        result.append(
            MilestoneResponse(
                id=m.id,
                project_id=m.project_id,
                title=m.title,
                description=m.description,
                due_date=m.due_date,
                status=cast(MilestoneStatus, m.status),
                display_order=m.display_order,
                total_tasks=total,
                done_tasks=done,
                is_overdue=is_overdue,
                suggest_complete=suggest_complete,
                completed_at=m.completed_at,
                created_at=m.created_at,
            )
        )
    return result


def _serialize_tasks(
    db: DbSession,
    *,
    project: Project,
    tasks: list[Task],
    viewer: User,
) -> list[TaskSummaryResponse]:
    if not tasks:
        return []

    today = _utcnow().date()
    task_ids = {t.id for t in tasks}
    user_ids = {t.created_by for t in tasks} | {
        t.assignee_id for t in tasks if t.assignee_id is not None
    }
    milestone_ids = {t.milestone_id for t in tasks if t.milestone_id is not None}

    profiles = (
        db.scalars(select(Profile).where(Profile.user_id.in_(user_ids))).all() if user_ids else []
    )
    profiles_by_user = {p.user_id: p for p in profiles}

    milestones = (
        db.scalars(select(Milestone).where(Milestone.id.in_(milestone_ids))).all()
        if milestone_ids
        else []
    )
    milestone_titles = {m.id: m.title for m in milestones}

    comments = db.scalars(select(TaskComment).where(TaskComment.task_id.in_(task_ids))).all()
    comment_counts: dict[uuid.UUID, int] = {}
    for c in comments:
        if getattr(c, "hidden_at", None) is not None:
            continue
        comment_counts[c.task_id] = comment_counts.get(c.task_id, 0) + 1

    serialized: list[TaskSummaryResponse] = []
    for task in tasks:
        creator_prof = profiles_by_user.get(task.created_by)
        assignee_summary: TaskAssigneeSummary | None = None
        if task.assignee_id is not None:
            assignee_prof = profiles_by_user.get(task.assignee_id)
            assignee_summary = TaskAssigneeSummary(
                user_id=task.assignee_id,
                username=(
                    assignee_prof.username if assignee_prof else f"user_{task.assignee_id.hex[:8]}"
                ),
                full_name=assignee_prof.full_name if assignee_prof else "Teammate",
                avatar_url=assignee_prof.avatar_url if assignee_prof else None,
            )

        is_overdue = task.status != "done" and task.due_date is not None and task.due_date < today
        can_delete = viewer.id in {project.owner_id, task.created_by, task.assignee_id}

        serialized.append(
            TaskSummaryResponse(
                id=task.id,
                project_id=task.project_id,
                milestone_id=task.milestone_id,
                milestone_title=(
                    milestone_titles.get(task.milestone_id) if task.milestone_id else None
                ),
                title=task.title,
                description=task.description,
                status=cast(TaskStatus, task.status),
                priority=cast(TaskPriority, task.priority),
                assignee=assignee_summary,
                created_by=task.created_by,
                creator_name=creator_prof.full_name if creator_prof else "Teammate",
                creator_username=(
                    creator_prof.username if creator_prof else f"user_{task.created_by.hex[:8]}"
                ),
                due_date=task.due_date,
                is_overdue=is_overdue,
                position=float(task.position),
                comment_count=comment_counts.get(task.id, 0),
                can_delete=can_delete,
                completed_at=task.completed_at,
                created_at=task.created_at,
                updated_at=task.updated_at,
            )
        )
    return serialized


def _serialize_activity_events(
    db: DbSession,
    events: list[ActivityEvent],
) -> list[ActivityEventItem]:
    if not events:
        return []
    actor_ids = {ev.actor_id for ev in events if ev.actor_id is not None}
    profiles = (
        db.scalars(select(Profile).where(Profile.user_id.in_(actor_ids))).all() if actor_ids else []
    )
    profiles_by_user = {p.user_id: p for p in profiles}

    items: list[ActivityEventItem] = []
    for ev in events:
        prof = profiles_by_user.get(ev.actor_id) if ev.actor_id is not None else None
        items.append(
            ActivityEventItem(
                id=ev.id,
                type=ev.type,
                target_type=ev.target_type,
                target_id=ev.target_id,
                summary=ev.summary,
                actor_id=ev.actor_id,
                actor_name=prof.full_name if prof else None,
                actor_avatar_url=prof.avatar_url if prof else None,
                created_at=ev.created_at,
            )
        )
    return items


def _serialize_discussions(
    db: DbSession,
    *,
    project: Project,
    discussions: list[Discussion],
    viewer: User,
) -> list[DiscussionThreadSummary]:
    if not discussions:
        return []

    disc_ids = {d.id for d in discussions}
    author_ids = {d.author_id for d in discussions}
    profiles = db.scalars(select(Profile).where(Profile.user_id.in_(author_ids))).all()
    profiles_by_user = {p.user_id: p for p in profiles}

    all_comments = db.scalars(
        select(DiscussionComment).where(DiscussionComment.discussion_id.in_(disc_ids))
    ).all()
    comments_by_disc: dict[uuid.UUID, list[DiscussionComment]] = {}
    for c in all_comments:
        if getattr(c, "hidden_at", None) is not None:
            continue
        comments_by_disc.setdefault(c.discussion_id, []).append(c)

    reads = db.scalars(
        select(DiscussionRead).where(
            DiscussionRead.discussion_id.in_(disc_ids),
            DiscussionRead.user_id == viewer.id,
        )
    ).all()
    read_at_by_disc = {r.discussion_id: _as_utc(r.last_read_at) for r in reads}

    summaries: list[DiscussionThreadSummary] = []
    for d in discussions:
        prof = profiles_by_user.get(d.author_id)
        d_comments = comments_by_disc.get(d.id, [])
        timestamps = [_as_utc(d.updated_at)] + [_as_utc(c.updated_at) for c in d_comments]
        last_activity_at = max(timestamps)
        last_read = read_at_by_disc.get(d.id)
        is_unread = last_read is None or last_activity_at > last_read

        is_owner = project.owner_id == viewer.id
        is_author = d.author_id == viewer.id
        summaries.append(
            DiscussionThreadSummary(
                id=d.id,
                project_id=d.project_id,
                author_id=d.author_id,
                author_username=prof.username if prof else f"user_{d.author_id.hex[:8]}",
                author_name=prof.full_name if prof else "Teammate",
                author_avatar_url=prof.avatar_url if prof else None,
                title=d.title,
                body=d.body,
                is_pinned=d.is_pinned,
                is_announcement=d.is_announcement,
                is_unread=is_unread,
                comment_count=len(d_comments),
                last_activity_at=last_activity_at,
                can_edit=is_author,
                can_delete=is_author or is_owner,
                created_at=d.created_at,
                updated_at=d.updated_at,
            )
        )

    summaries.sort(
        key=lambda item: (item.is_pinned, item.last_activity_at.timestamp()),
        reverse=True,
    )
    return summaries


def _upsert_discussion_read(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    user_id: uuid.UUID,
    now: datetime,
) -> None:
    existing = db.scalar(
        select(DiscussionRead).where(
            DiscussionRead.discussion_id == discussion_id,
            DiscussionRead.user_id == user_id,
        )
    )
    if existing is not None:
        existing.last_read_at = now
        existing.updated_at = now
        return

    db.add(
        DiscussionRead(
            id=uuid.uuid4(),
            discussion_id=discussion_id,
            user_id=user_id,
            last_read_at=now,
        )
    )


def get_workspace_overview(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User,
) -> WorkspaceOverviewResponse:
    """Return unified private workspace overview payload for active team members."""
    project = _require_workspace_member(project_id, db, viewer)
    all_tasks = list(db.scalars(select(Task).where(Task.project_id == project.id)).all())
    all_milestones = list(
        db.scalars(select(Milestone).where(Milestone.project_id == project.id)).all()
    )
    all_discussions = list(
        db.scalars(select(Discussion).where(Discussion.project_id == project.id)).all()
    )
    all_events = list(
        db.scalars(select(ActivityEvent).where(ActivityEvent.project_id == project.id)).all()
    )

    milestone_items = _serialize_milestones(all_milestones, all_tasks)
    open_milestones = [m for m in milestone_items if m.status == "open"]
    open_milestones.sort(
        key=lambda m: (
            m.due_date is None,
            m.due_date.toordinal() if m.due_date is not None else 0,
            m.display_order,
        )
    )
    upcoming_milestone = open_milestones[0] if open_milestones else None

    my_raw_tasks = [t for t in all_tasks if t.assignee_id == viewer.id and t.status != "done"]
    my_raw_tasks.sort(key=lambda t: (t.due_date is None, t.position))
    my_tasks = _serialize_tasks(db, project=project, tasks=my_raw_tasks[:8], viewer=viewer)

    disc_summaries = _serialize_discussions(
        db, project=project, discussions=all_discussions, viewer=viewer
    )
    unread_count = sum(1 for d in disc_summaries if d.is_unread)
    pinned_announcements = [d for d in disc_summaries if d.is_pinned and d.is_announcement]
    pinned_fallback = [d for d in disc_summaries if d.is_pinned]
    pinned_announcement = (
        pinned_announcements[0]
        if pinned_announcements
        else (pinned_fallback[0] if pinned_fallback else None)
    )

    sorted_events = sorted(all_events, key=lambda ev: _as_utc(ev.created_at), reverse=True)[:20]

    done_count = sum(1 for t in all_tasks if t.status == "done")
    total_count = len(all_tasks)

    return WorkspaceOverviewResponse(
        project_id=project.id,
        project_title=project.title,
        project_slug=project.slug,
        project_status=project.status,
        category=project.category,
        stage=project.stage,
        summary=project.summary,
        repository_url=project.repository_url,
        website_url=project.website_url,
        completed_at=project.completed_at,
        viewer_is_owner=(project.owner_id == viewer.id),
        tasks_read_only=_are_tasks_read_only(project),
        discussions_locked=_are_discussions_locked(project),
        unread_discussions_count=unread_count,
        total_tasks=total_count,
        done_tasks=done_count,
        open_tasks_count=total_count - done_count,
        upcoming_milestone=upcoming_milestone,
        my_tasks=my_tasks,
        pinned_announcement=pinned_announcement,
        members=_build_workspace_members(db, project, all_tasks),
        recent_activity=_serialize_activity_events(db, sorted_events),
    )


def list_workspace_tasks(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User,
    assignee_id: uuid.UUID | None = None,
    priority: str | None = None,
    milestone_id: uuid.UUID | None = None,
    overdue: bool = False,
    my_tasks: bool = False,
    q: str | None = None,
) -> TaskListResponse:
    """List workspace tasks ordered by column & decimal position with member-only filters."""
    project = _require_workspace_member(project_id, db, viewer)
    all_tasks = list(db.scalars(select(Task).where(Task.project_id == project.id)).all())
    today = _utcnow().date()
    search = q.strip().lower() if q else ""

    filtered: list[Task] = []
    for task in all_tasks:
        if my_tasks and task.assignee_id != viewer.id:
            continue
        if assignee_id is not None and task.assignee_id != assignee_id:
            continue
        if priority is not None and task.priority != priority:
            continue
        if milestone_id is not None and task.milestone_id != milestone_id:
            continue
        if overdue and (task.status == "done" or task.due_date is None or task.due_date >= today):
            continue
        if search:
            haystack = f"{task.title} {task.description or ''}".lower()
            if search not in haystack:
                continue
        filtered.append(task)

    filtered.sort(key=lambda t: (t.status, Decimal(t.position), _as_utc(t.created_at)))
    serialized = _serialize_tasks(db, project=project, tasks=filtered, viewer=viewer)
    return TaskListResponse(
        items=serialized,
        total=len(serialized),
        is_read_only=_are_tasks_read_only(project),
    )


def _get_task_for_member(
    db: DbSession,
    *,
    task_id: uuid.UUID,
    viewer: User,
) -> tuple[Task, Project]:
    task = db.scalar(select(Task).where(Task.id == task_id))
    if task is None:
        raise AppError(status_code=404, code="not_found", message="Task not found.")
    project = _require_workspace_member(task.project_id, db, viewer)
    return task, project


def _validate_task_relations(
    db: DbSession,
    *,
    project: Project,
    assignee_id: uuid.UUID | None,
    milestone_id: uuid.UUID | None,
) -> None:
    if assignee_id is not None and not _is_active_member_id(db, project, assignee_id):
        raise AppError(
            status_code=409,
            code="invalid_assignee",
            message="Tasks can only be assigned to active project team members.",
        )
    if milestone_id is not None:
        milestone = db.scalar(
            select(Milestone).where(
                Milestone.id == milestone_id,
                Milestone.project_id == project.id,
            )
        )
        if milestone is None:
            raise AppError(
                status_code=404,
                code="milestone_not_found",
                message="Selected milestone does not exist in this project.",
            )


def create_task(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    creator: User,
    payload: TaskCreateRequest,
) -> TaskDetailResponse:
    """Create a Kanban task in the workspace with decimal tail position."""
    project = _require_workspace_member(project_id, db, creator)
    _require_tasks_writable(project)
    _validate_task_relations(
        db,
        project=project,
        assignee_id=payload.assignee_id,
        milestone_id=payload.milestone_id,
    )

    col_tasks = db.scalars(
        select(Task).where(Task.project_id == project.id, Task.status == payload.status)
    ).all()
    max_pos = max((Decimal(t.position) for t in col_tasks), default=Decimal("0"))
    now = _utcnow()

    task = Task(
        id=uuid.uuid4(),
        project_id=project.id,
        milestone_id=payload.milestone_id,
        title=payload.title,
        description=payload.description,
        status=payload.status,
        priority=payload.priority,
        assignee_id=payload.assignee_id,
        created_by=creator.id,
        due_date=payload.due_date,
        position=max_pos + DEFAULT_POSITION_STEP,
        completed_at=now if payload.status == "done" else None,
    )
    db.add(task)

    actor_name = _get_actor_name(db, creator.id)
    _add_activity(
        db,
        project_id=project.id,
        actor_id=creator.id,
        event_type="task.created",
        target_type="task",
        target_id=task.id,
        summary=f'{actor_name} created task "{task.title}" in {COLUMN_LABELS[task.status]}.',
    )

    if payload.assignee_id is not None and payload.assignee_id != creator.id:
        _add_notification(
            db,
            user_id=payload.assignee_id,
            notif_type="task.assigned",
            title=f'Assigned task on "{project.title}"',
            body=f'{actor_name} assigned "{task.title}" to you.',
            link=f"/workspace/{project.id}?tab=tasks",
            data={"project_id": str(project.id), "task_id": str(task.id)},
        )

    db.commit()
    return get_task_detail(db, task_id=task.id, viewer=creator)


def get_task_detail(
    db: DbSession,
    *,
    task_id: uuid.UUID,
    viewer: User,
) -> TaskDetailResponse:
    """Fetch full task detail drawer data (comments + activity)."""
    task, project = _get_task_for_member(db, task_id=task_id, viewer=viewer)
    summary = _serialize_tasks(db, project=project, tasks=[task], viewer=viewer)[0]

    comments = [
        c
        for c in db.scalars(select(TaskComment).where(TaskComment.task_id == task.id)).all()
        if getattr(c, "hidden_at", None) is None
    ]
    comments.sort(key=lambda c: _as_utc(c.created_at))
    comment_authors = {c.author_id for c in comments}
    profiles = (
        db.scalars(select(Profile).where(Profile.user_id.in_(comment_authors))).all()
        if comment_authors
        else []
    )
    profiles_by_user = {p.user_id: p for p in profiles}

    comment_items = [
        TaskCommentResponse(
            id=c.id,
            task_id=c.task_id,
            author_id=c.author_id,
            author_username=(
                profiles_by_user[c.author_id].username
                if c.author_id in profiles_by_user
                else f"user_{c.author_id.hex[:8]}"
            ),
            author_name=(
                profiles_by_user[c.author_id].full_name
                if c.author_id in profiles_by_user
                else "Teammate"
            ),
            author_avatar_url=(
                profiles_by_user[c.author_id].avatar_url
                if c.author_id in profiles_by_user
                else None
            ),
            body=c.body,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in comments
    ]

    task_events = list(
        db.scalars(
            select(ActivityEvent).where(
                ActivityEvent.project_id == project.id,
                ActivityEvent.target_type == "task",
                ActivityEvent.target_id == task.id,
            )
        ).all()
    )
    task_events.sort(key=lambda ev: _as_utc(ev.created_at), reverse=True)

    return TaskDetailResponse(
        **summary.model_dump(),
        comments=comment_items,
        activity=_serialize_activity_events(db, task_events),
    )


def update_task(
    db: DbSession,
    *,
    task_id: uuid.UUID,
    actor: User,
    payload: TaskUpdateRequest,
) -> TaskDetailResponse:
    """Update task fields cleanly with assignee notifications and milestone validation."""
    task, project = _get_task_for_member(db, task_id=task_id, viewer=actor)
    _require_tasks_writable(project)

    next_assignee = (
        None
        if payload.clear_assignee
        else (payload.assignee_id if payload.assignee_id is not None else task.assignee_id)
    )
    next_milestone = (
        None
        if payload.clear_milestone
        else (payload.milestone_id if payload.milestone_id is not None else task.milestone_id)
    )
    _validate_task_relations(
        db,
        project=project,
        assignee_id=next_assignee,
        milestone_id=next_milestone,
    )

    prev_assignee = task.assignee_id
    if payload.title is not None:
        task.title = payload.title
    if "description" in payload.model_fields_set:
        task.description = payload.description
    if payload.priority is not None:
        task.priority = payload.priority
    if payload.clear_due_date:
        task.due_date = None
    elif payload.due_date is not None:
        task.due_date = payload.due_date
    task.assignee_id = next_assignee
    task.milestone_id = next_milestone
    task.updated_at = _utcnow()

    actor_name = _get_actor_name(db, actor.id)
    if next_assignee is not None and next_assignee != prev_assignee and next_assignee != actor.id:
        _add_notification(
            db,
            user_id=next_assignee,
            notif_type="task.assigned",
            title=f'Assigned task on "{project.title}"',
            body=f'{actor_name} assigned "{task.title}" to you.',
            link=f"/workspace/{project.id}?tab=tasks",
            data={"project_id": str(project.id), "task_id": str(task.id)},
        )

    _add_activity(
        db,
        project_id=project.id,
        actor_id=actor.id,
        event_type="task.updated",
        target_type="task",
        target_id=task.id,
        summary=f'{actor_name} updated "{task.title}".',
    )
    db.commit()
    return get_task_detail(db, task_id=task.id, viewer=actor)


def move_task(
    db: DbSession,
    *,
    task_id: uuid.UUID,
    actor: User,
    payload: TaskMoveRequest,
) -> TaskSummaryResponse:
    """Move task across/within Kanban columns and persist fractional decimal position."""
    task, project = _get_task_for_member(db, task_id=task_id, viewer=actor)
    _require_tasks_writable(project)

    siblings = list(
        db.scalars(
            select(Task).where(
                Task.project_id == project.id,
                Task.status == payload.status,
            )
        ).all()
    )
    siblings = [t for t in siblings if t.id != task.id]
    siblings.sort(key=lambda t: (Decimal(t.position), _as_utc(t.created_at)))

    if payload.position is not None:
        new_pos = Decimal(str(payload.position))
    elif not siblings:
        new_pos = DEFAULT_POSITION_STEP
    elif payload.target_index is None or payload.target_index >= len(siblings):
        new_pos = Decimal(siblings[-1].position) + DEFAULT_POSITION_STEP
    elif payload.target_index <= 0:
        new_pos = Decimal(siblings[0].position) / Decimal("2")
    else:
        prev_pos = Decimal(siblings[payload.target_index - 1].position)
        next_pos = Decimal(siblings[payload.target_index].position)
        gap = next_pos - prev_pos
        if gap < Decimal("0.001"):
            for idx, sib in enumerate(siblings, start=1):
                sib.position = Decimal(idx) * DEFAULT_POSITION_STEP
            prev_pos = Decimal(siblings[payload.target_index - 1].position)
            next_pos = Decimal(siblings[payload.target_index].position)
        new_pos = (prev_pos + next_pos) / Decimal("2")

    now = _utcnow()
    prev_status = task.status
    task.status = payload.status
    task.position = new_pos
    task.updated_at = now

    if payload.status == "done" and prev_status != "done":
        task.completed_at = now
    elif payload.status != "done" and prev_status == "done":
        task.completed_at = None

    if payload.status != prev_status:
        actor_name = _get_actor_name(db, actor.id)
        label = COLUMN_LABELS[payload.status]
        ev_type = "task.completed" if payload.status == "done" else "task.moved"
        summary = (
            f'{actor_name} completed "{task.title}".'
            if payload.status == "done"
            else f'{actor_name} moved "{task.title}" to {label}.'
        )
        _add_activity(
            db,
            project_id=project.id,
            actor_id=actor.id,
            event_type=ev_type,
            target_type="task",
            target_id=task.id,
            summary=summary,
        )

    db.commit()
    return _serialize_tasks(db, project=project, tasks=[task], viewer=actor)[0]


def delete_task(
    db: DbSession,
    *,
    task_id: uuid.UUID,
    actor: User,
) -> None:
    """Delete a task (only creator, current assignee, or project owner)."""
    task, project = _get_task_for_member(db, task_id=task_id, viewer=actor)
    _require_tasks_writable(project)

    if actor.id not in {project.owner_id, task.created_by, task.assignee_id}:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the task creator, assignee, or project owner can delete this task.",
        )

    actor_name = _get_actor_name(db, actor.id)
    title = task.title
    db.execute(delete(TaskComment).where(TaskComment.task_id == task.id))
    db.execute(delete(Task).where(Task.id == task.id))
    _add_activity(
        db,
        project_id=project.id,
        actor_id=actor.id,
        event_type="task.deleted",
        target_type="task",
        target_id=task.id,
        summary=f'{actor_name} deleted task "{title}".',
    )
    db.commit()


def add_task_comment(
    db: DbSession,
    *,
    task_id: uuid.UUID,
    author: User,
    payload: TaskCommentCreateRequest,
) -> TaskDetailResponse:
    """Post a comment on a workspace task and notify involved teammates."""
    task, project = _get_task_for_member(db, task_id=task_id, viewer=author)
    _require_tasks_writable(project)

    comment = TaskComment(
        id=uuid.uuid4(),
        task_id=task.id,
        author_id=author.id,
        body=payload.body,
    )
    db.add(comment)

    actor_name = _get_actor_name(db, author.id)
    recipients = {
        uid for uid in (task.created_by, task.assignee_id) if uid is not None and uid != author.id
    }
    for uid in recipients:
        _add_notification(
            db,
            user_id=uid,
            notif_type="task.commented",
            title=f'New comment on "{task.title}"',
            body=f'{actor_name}: "{payload.body[:120]}"',
            link=f"/workspace/{project.id}?tab=tasks",
            data={"project_id": str(project.id), "task_id": str(task.id)},
        )
    _notify_mentions(
        db,
        project=project,
        actor=author,
        actor_name=actor_name,
        text=payload.body,
        link=f"/workspace/{project.id}?tab=tasks",
        context_title=task.title,
        already_notified_ids=recipients,
        data={"task_id": str(task.id)},
    )

    _add_activity(
        db,
        project_id=project.id,
        actor_id=author.id,
        event_type="task.commented",
        target_type="task",
        target_id=task.id,
        summary=f'{actor_name} commented on "{task.title}".',
    )
    db.commit()
    return get_task_detail(db, task_id=task.id, viewer=author)


def list_milestones(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User,
) -> list[MilestoneResponse]:
    project = _require_workspace_member(project_id, db, viewer)
    milestones = list(db.scalars(select(Milestone).where(Milestone.project_id == project.id)).all())
    tasks = list(db.scalars(select(Task).where(Task.project_id == project.id)).all())
    return _serialize_milestones(milestones, tasks)


def create_milestone(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    actor: User,
    payload: MilestoneCreateRequest,
) -> MilestoneResponse:
    project = _require_workspace_member(project_id, db, actor)
    _require_tasks_writable(project)

    existing = list(db.scalars(select(Milestone).where(Milestone.project_id == project.id)).all())
    next_order = max((m.display_order for m in existing), default=-1) + 1

    milestone = Milestone(
        id=uuid.uuid4(),
        project_id=project.id,
        title=payload.title,
        description=payload.description,
        due_date=payload.due_date,
        status="open",
        display_order=next_order,
    )
    db.add(milestone)

    actor_name = _get_actor_name(db, actor.id)
    _add_activity(
        db,
        project_id=project.id,
        actor_id=actor.id,
        event_type="milestone.created",
        target_type="milestone",
        target_id=milestone.id,
        summary=f'{actor_name} created milestone "{milestone.title}".',
    )
    db.commit()
    return _serialize_milestones([milestone], [])[0]


def update_milestone(
    db: DbSession,
    *,
    milestone_id: uuid.UUID,
    actor: User,
    payload: MilestoneUpdateRequest,
) -> MilestoneResponse:
    milestone = db.scalar(select(Milestone).where(Milestone.id == milestone_id))
    if milestone is None:
        raise AppError(status_code=404, code="not_found", message="Milestone not found.")
    project = _require_workspace_member(milestone.project_id, db, actor)
    _require_tasks_writable(project)

    prev_status = milestone.status
    now = _utcnow()
    if payload.title is not None:
        milestone.title = payload.title
    if "description" in payload.model_fields_set:
        milestone.description = payload.description
    if "due_date" in payload.model_fields_set:
        milestone.due_date = payload.due_date
    if payload.status is not None:
        milestone.status = payload.status
        milestone.completed_at = now if payload.status == "done" else None
    milestone.updated_at = now

    if milestone.status == "done" and prev_status != "done":
        actor_name = _get_actor_name(db, actor.id)
        _add_activity(
            db,
            project_id=project.id,
            actor_id=actor.id,
            event_type="milestone.completed",
            target_type="milestone",
            target_id=milestone.id,
            summary=f'{actor_name} completed milestone "{milestone.title}".',
        )

    db.commit()
    tasks = list(
        db.scalars(
            select(Task).where(
                Task.project_id == project.id,
                Task.milestone_id == milestone.id,
            )
        ).all()
    )
    return _serialize_milestones([milestone], tasks)[0]


def reorder_milestones(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    actor: User,
    payload: MilestoneReorderRequest,
) -> list[MilestoneResponse]:
    project = _require_workspace_member(project_id, db, actor)
    _require_tasks_writable(project)

    milestones = list(db.scalars(select(Milestone).where(Milestone.project_id == project.id)).all())
    by_id = {m.id: m for m in milestones}
    if len(set(payload.milestone_ids)) != len(payload.milestone_ids):
        raise AppError(
            status_code=422,
            code="duplicate_milestone_ids",
            message="Milestone IDs must be unique when reordering.",
        )

    if set(payload.milestone_ids) != set(by_id.keys()):
        raise AppError(
            status_code=422,
            code="invalid_milestone_order",
            message="Include all project milestones when reordering.",
        )

    now = _utcnow()
    for order_idx, mid in enumerate(payload.milestone_ids):
        m = by_id[mid]
        m.display_order = order_idx
        m.updated_at = now
    db.commit()

    tasks = list(db.scalars(select(Task).where(Task.project_id == project.id)).all())
    return _serialize_milestones(milestones, tasks)


def delete_milestone(
    db: DbSession,
    *,
    milestone_id: uuid.UUID,
    actor: User,
) -> None:
    milestone = db.scalar(select(Milestone).where(Milestone.id == milestone_id))
    if milestone is None:
        raise AppError(status_code=404, code="not_found", message="Milestone not found.")
    project = _require_workspace_member(milestone.project_id, db, actor)
    _require_tasks_writable(project)

    linked_tasks = db.scalars(
        select(Task).where(Task.project_id == project.id, Task.milestone_id == milestone.id)
    ).all()
    for t in linked_tasks:
        t.milestone_id = None

    title = milestone.title
    db.execute(delete(Milestone).where(Milestone.id == milestone.id))
    actor_name = _get_actor_name(db, actor.id)
    _add_activity(
        db,
        project_id=project.id,
        actor_id=actor.id,
        event_type="milestone.deleted",
        target_type="milestone",
        target_id=milestone.id,
        summary=f'{actor_name} removed milestone "{title}".',
    )
    db.commit()


def list_discussions(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User,
) -> DiscussionListResponse:
    project = _require_workspace_member(project_id, db, viewer)
    discussions = [
        d
        for d in db.scalars(select(Discussion).where(Discussion.project_id == project.id)).all()
        if getattr(d, "hidden_at", None) is None
    ]
    items = _serialize_discussions(db, project=project, discussions=discussions, viewer=viewer)
    return DiscussionListResponse(
        items=items,
        unread_count=sum(1 for item in items if item.is_unread),
        discussions_locked=_are_discussions_locked(project),
    )


def create_discussion(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    author: User,
    payload: DiscussionCreateRequest,
) -> DiscussionThreadDetail:
    project = _require_workspace_member(project_id, db, author)
    _require_discussions_writable(project)

    if (payload.is_announcement or payload.is_pinned) and project.owner_id != author.id:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the project owner can post pinned threads or announcements.",
        )

    now = _utcnow()
    thread = Discussion(
        id=uuid.uuid4(),
        project_id=project.id,
        author_id=author.id,
        title=payload.title,
        body=payload.body,
        is_pinned=payload.is_pinned,
        is_announcement=payload.is_announcement,
    )
    db.add(thread)
    _upsert_discussion_read(db, discussion_id=thread.id, user_id=author.id, now=now)

    actor_name = _get_actor_name(db, author.id)
    notified_ids: set[uuid.UUID] = set()
    if payload.is_announcement:
        member_ids = _get_active_member_ids(db, project)
        for uid in member_ids:
            if uid == author.id:
                continue
            notified_ids.add(uid)
            _add_notification(
                db,
                user_id=uid,
                notif_type="discussion.announcement",
                title=f'Announcement on "{project.title}"',
                body=f"{actor_name}: {thread.title}",
                link=f"/workspace/{project.id}?tab=discussions",
                data={"project_id": str(project.id), "discussion_id": str(thread.id)},
            )
    _notify_mentions(
        db,
        project=project,
        actor=author,
        actor_name=actor_name,
        text=payload.body,
        link=f"/workspace/{project.id}?tab=discussions",
        context_title=thread.title,
        already_notified_ids=notified_ids,
        data={"discussion_id": str(thread.id)},
    )

    _add_activity(
        db,
        project_id=project.id,
        actor_id=author.id,
        event_type="discussion.created",
        target_type="discussion",
        target_id=thread.id,
        summary=(
            f'{actor_name} posted announcement "{thread.title}".'
            if payload.is_announcement
            else f'{actor_name} started discussion "{thread.title}".'
        ),
    )
    db.commit()
    return get_discussion_detail(db, discussion_id=thread.id, viewer=author)


def get_discussion_detail(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    viewer: User,
) -> DiscussionThreadDetail:
    thread = db.scalar(select(Discussion).where(Discussion.id == discussion_id))
    if thread is None or getattr(thread, "hidden_at", None) is not None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_member(thread.project_id, db, viewer)

    summary = _serialize_discussions(db, project=project, discussions=[thread], viewer=viewer)[0]
    comments = [
        c
        for c in db.scalars(
            select(DiscussionComment).where(DiscussionComment.discussion_id == thread.id)
        ).all()
        if getattr(c, "hidden_at", None) is None
    ]
    comments.sort(key=lambda c: _as_utc(c.created_at))

    author_ids = {c.author_id for c in comments}
    profiles = (
        db.scalars(select(Profile).where(Profile.user_id.in_(author_ids))).all()
        if author_ids
        else []
    )
    profiles_by_user = {p.user_id: p for p in profiles}

    is_owner = project.owner_id == viewer.id
    comment_items = [
        DiscussionCommentResponse(
            id=c.id,
            discussion_id=c.discussion_id,
            author_id=c.author_id,
            author_username=(
                profiles_by_user[c.author_id].username
                if c.author_id in profiles_by_user
                else f"user_{c.author_id.hex[:8]}"
            ),
            author_name=(
                profiles_by_user[c.author_id].full_name
                if c.author_id in profiles_by_user
                else "Teammate"
            ),
            author_avatar_url=(
                profiles_by_user[c.author_id].avatar_url
                if c.author_id in profiles_by_user
                else None
            ),
            body=c.body,
            can_edit=(c.author_id == viewer.id),
            can_delete=(c.author_id == viewer.id or is_owner),
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in comments
    ]

    return DiscussionThreadDetail(**summary.model_dump(), comments=comment_items)


def update_discussion(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    actor: User,
    payload: DiscussionUpdateRequest,
) -> DiscussionThreadDetail:
    thread = db.scalar(select(Discussion).where(Discussion.id == discussion_id))
    if thread is None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_member(thread.project_id, db, actor)
    _require_discussions_writable(project)

    if thread.author_id != actor.id:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the discussion author can edit this post.",
        )

    now = _utcnow()
    if payload.title is not None:
        thread.title = payload.title
    if payload.body is not None:
        thread.body = payload.body
    thread.updated_at = now
    _upsert_discussion_read(db, discussion_id=thread.id, user_id=actor.id, now=now)
    db.commit()
    return get_discussion_detail(db, discussion_id=thread.id, viewer=actor)


def delete_discussion(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    actor: User,
) -> None:
    thread = db.scalar(select(Discussion).where(Discussion.id == discussion_id))
    if thread is None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_member(thread.project_id, db, actor)
    _require_discussions_writable(project)

    if actor.id not in {thread.author_id, project.owner_id}:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the author or project owner can delete this thread.",
        )

    title = thread.title
    db.execute(delete(DiscussionRead).where(DiscussionRead.discussion_id == thread.id))
    db.execute(delete(DiscussionComment).where(DiscussionComment.discussion_id == thread.id))
    db.execute(delete(Discussion).where(Discussion.id == thread.id))

    actor_name = _get_actor_name(db, actor.id)
    _add_activity(
        db,
        project_id=project.id,
        actor_id=actor.id,
        event_type="discussion.deleted",
        target_type="discussion",
        target_id=thread.id,
        summary=f'{actor_name} deleted discussion "{title}".',
    )
    db.commit()


def pin_discussion(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    owner: User,
    is_pinned: bool,
) -> DiscussionThreadDetail:
    thread = db.scalar(select(Discussion).where(Discussion.id == discussion_id))
    if thread is None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_owner(thread.project_id, db, owner)
    _require_discussions_writable(project)

    thread.is_pinned = is_pinned
    db.commit()
    return get_discussion_detail(db, discussion_id=thread.id, viewer=owner)


def mark_discussion_read(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    viewer: User,
) -> DiscussionThreadSummary:
    thread = db.scalar(select(Discussion).where(Discussion.id == discussion_id))
    if thread is None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_member(thread.project_id, db, viewer)

    now = _utcnow()
    _upsert_discussion_read(db, discussion_id=thread.id, user_id=viewer.id, now=now)
    db.commit()
    return _serialize_discussions(db, project=project, discussions=[thread], viewer=viewer)[0]


def add_discussion_comment(
    db: DbSession,
    *,
    discussion_id: uuid.UUID,
    author: User,
    payload: DiscussionCommentCreateRequest,
) -> DiscussionThreadDetail:
    thread = db.scalar(select(Discussion).where(Discussion.id == discussion_id))
    if thread is None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_member(thread.project_id, db, author)
    _require_discussions_writable(project)

    now = _utcnow()
    comment = DiscussionComment(
        id=uuid.uuid4(),
        discussion_id=thread.id,
        author_id=author.id,
        body=payload.body,
    )
    db.add(comment)
    _upsert_discussion_read(db, discussion_id=thread.id, user_id=author.id, now=now)

    actor_name = _get_actor_name(db, author.id)
    notified_ids: set[uuid.UUID] = set()
    if thread.author_id != author.id:
        notified_ids.add(thread.author_id)
        _add_notification(
            db,
            user_id=thread.author_id,
            notif_type="discussion.replied",
            title=f'New reply in "{thread.title}"',
            body=f'{actor_name}: "{payload.body[:120]}"',
            link=f"/workspace/{project.id}?tab=discussions",
            data={"project_id": str(project.id), "discussion_id": str(thread.id)},
        )
    _notify_mentions(
        db,
        project=project,
        actor=author,
        actor_name=actor_name,
        text=payload.body,
        link=f"/workspace/{project.id}?tab=discussions",
        context_title=thread.title,
        already_notified_ids=notified_ids,
        data={"discussion_id": str(thread.id)},
    )

    _add_activity(
        db,
        project_id=project.id,
        actor_id=author.id,
        event_type="discussion.commented",
        target_type="discussion",
        target_id=thread.id,
        summary=f'{actor_name} replied in "{thread.title}".',
    )
    db.commit()
    return get_discussion_detail(db, discussion_id=thread.id, viewer=author)


def delete_discussion_comment(
    db: DbSession,
    *,
    comment_id: uuid.UUID,
    actor: User,
) -> DiscussionThreadDetail:
    comment = db.scalar(select(DiscussionComment).where(DiscussionComment.id == comment_id))
    if comment is None:
        raise AppError(status_code=404, code="not_found", message="Comment not found.")
    thread = db.scalar(select(Discussion).where(Discussion.id == comment.discussion_id))
    if thread is None:
        raise AppError(status_code=404, code="not_found", message="Discussion not found.")
    project = _require_workspace_member(thread.project_id, db, actor)
    _require_discussions_writable(project)

    if actor.id not in {comment.author_id, project.owner_id}:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the author or project owner can delete this comment.",
        )

    db.execute(delete(DiscussionComment).where(DiscussionComment.id == comment.id))
    db.commit()
    return get_discussion_detail(db, discussion_id=thread.id, viewer=actor)


def list_workspace_activity(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User,
) -> list[ActivityEventItem]:
    project = _require_workspace_member(project_id, db, viewer)
    events = list(
        db.scalars(select(ActivityEvent).where(ActivityEvent.project_id == project.id)).all()
    )
    events.sort(key=lambda ev: _as_utc(ev.created_at), reverse=True)
    return _serialize_activity_events(db, events[:100])
