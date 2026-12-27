from __future__ import annotations

import contextlib
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Final

from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from app.core.errors import AppError
from app.models.collaboration import Discussion, DiscussionComment, TaskComment
from app.models.engagement import Report, Review
from app.models.identity import AuditLog, User
from app.models.identity import Session as RefreshSession
from app.models.profile import Profile, Skill, SkillAlias, SkillRequest, UserSkill
from app.models.project import Project, ProjectRole, RoleSkill
from app.models.recruitment import Application
from app.schemas.moderation import (
    AdminAuditLogItem,
    AdminAuditLogListResponse,
    AdminModerationActionRequest,
    AdminModerationActionResponse,
    AdminOverviewStats,
    AdminProjectItem,
    AdminProjectListResponse,
    AdminProjectStatusRequest,
    AdminReportItem,
    AdminReportListResponse,
    AdminSkillCatalogResponse,
    AdminSkillCreateRequest,
    AdminSkillItem,
    AdminSkillMergeRequest,
    AdminSkillRequestItem,
    AdminSkillRequestReviewRequest,
    AdminSkillUpdateRequest,
    AdminUserItem,
    AdminUserListResponse,
    AdminUserStatusRequest,
    ReportTargetType,
    WeeklyMetricPoint,
)
from app.services.notifications import dispatch_notification
from app.services.reports import (
    OPEN_REPORT_STATUSES,
    format_report_reason,
    format_report_status,
    resolve_report_target,
)

WEEKLY_CHART_WEEKS: Final[int] = 8
_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _slugify(name: str) -> str:
    slug = _SLUG_NON_ALNUM_RE.sub("-", name.strip().lower()).strip("-")
    return slug[:60] or f"skill-{uuid.uuid4().hex[:6]}"


def _record_audit(
    db: DbSession,
    *,
    actor_id: uuid.UUID,
    action: str,
    target_type: str,
    target_id: str,
    reason: str,
    extra: dict[str, object] | None = None,
) -> None:
    meta: dict[str, object] = {"reason": reason}
    if extra:
        meta.update(extra)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            actor_id=actor_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            metadata_json=meta,
        )
    )


def _safe_target_type(value: str) -> ReportTargetType:
    if value in {"user", "project", "discussion", "comment", "review"}:
        return value  # type: ignore[return-value]
    return "other"  # type: ignore[return-value]


def _serialize_report(
    db: DbSession,
    report: Report,
    profiles_by_user: dict[uuid.UUID, Profile],
) -> AdminReportItem:
    reporter_prof = profiles_by_user.get(report.reporter_id)
    target_type = _safe_target_type(report.target_type)
    try:
        summary, link, owner_id = resolve_report_target(
            db,
            target_type=target_type,
            target_id=report.target_id,
        )
    except AppError:
        summary, link, owner_id = (f"Deleted {report.target_type}", None, None)

    return AdminReportItem(
        id=report.id,
        reporter_id=report.reporter_id,
        reporter_username=reporter_prof.username if reporter_prof else "deleted",
        reporter_name=reporter_prof.full_name if reporter_prof else "Deleted User",
        target_type=target_type,
        target_id=report.target_id,
        target_summary=summary,
        target_link=link,
        target_owner_id=owner_id,
        reason=format_report_reason(report.reason),
        details=report.details,
        status=format_report_status(report.status),
        handled_by=report.handled_by,
        handled_at=report.handled_at,
        created_at=report.created_at,
    )


def _deactivate_user_account(
    db: DbSession,
    *,
    target_user: User,
    now: datetime,
) -> int:
    target_user.is_active = False
    target_user.updated_at = now
    sessions = db.scalars(
        select(RefreshSession).where(RefreshSession.user_id == target_user.id)
    ).all()
    revoked = 0
    for session_row in sessions:
        if session_row.revoked_at is None:
            session_row.revoked_at = now
            revoked += 1
    return revoked


def _deactivate_project(
    db: DbSession,
    *,
    project: Project,
    now: datetime,
) -> None:
    project.status = "archived"
    project.deleted_at = now
    project.updated_at = now
    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    for role in roles:
        role.is_open = False


def list_reports(
    db: DbSession,
    *,
    status_filter: str | None = None,
    target_type_filter: str | None = None,
    reason_filter: str | None = None,
) -> AdminReportListResponse:
    rows = list(db.scalars(select(Report)).all())
    open_count = sum(1 for r in rows if r.status in OPEN_REPORT_STATUSES)

    filtered = [
        r
        for r in rows
        if (not status_filter or r.status == status_filter)
        and (not target_type_filter or r.target_type == target_type_filter)
        and (not reason_filter or r.reason == reason_filter)
    ]
    filtered.sort(key=lambda r: _as_utc(r.created_at), reverse=True)

    reporter_ids = {r.reporter_id for r in filtered}
    profiles_by_user = (
        {
            p.user_id: p
            for p in db.scalars(select(Profile).where(Profile.user_id.in_(reporter_ids))).all()
        }
        if reporter_ids
        else {}
    )
    items = [_serialize_report(db, r, profiles_by_user) for r in filtered]
    return AdminReportListResponse(items=items, total=len(items), open_count=open_count)


def perform_moderation_action(
    db: DbSession,
    *,
    admin: User,
    report_id: uuid.UUID,
    payload: AdminModerationActionRequest,
) -> AdminModerationActionResponse:
    """Apply a moderation action to a report, audit-log with reason, and notify reporter."""
    report = db.scalar(select(Report).where(Report.id == report_id))
    if report is None:
        raise AppError(status_code=404, code="not_found", message="Report not found.")

    now = _utcnow()
    target_type = _safe_target_type(report.target_type)
    _summary, target_link, target_owner_id = (f"Deleted {report.target_type}", None, None)
    with contextlib.suppress(AppError):
        _summary, target_link, target_owner_id = resolve_report_target(
            db,
            target_type=target_type,
            target_id=report.target_id,
        )

    action = payload.action
    audit_extra: dict[str, object] = {
        "report_id": str(report.id),
        "target_type": report.target_type,
        "target_id": str(report.target_id),
    }

    if action == "dismiss":
        report.status = "dismissed"
        outcome_message = "Report dismissed after review."
    elif action == "warn_user":
        if target_owner_id is None:
            raise AppError(
                status_code=404,
                code="target_owner_not_found",
                message="Could not locate the user account to warn.",
            )
        dispatch_notification(
            db,
            user_id=target_owner_id,
            notif_type="security.alert",
            title="Moderation warning",
            body=f"Moderator notice: {payload.reason}",
            link=target_link or "/settings/security",
            data={"report_id": str(report.id), "action": "warn_user"},
            settings=None,
        )
        report.status = "resolved"
        audit_extra["warned_user_id"] = str(target_owner_id)
        outcome_message = "A warning notice has been sent to the user."
    elif action == "hide_content":
        if report.target_type == "discussion":
            disc = db.scalar(select(Discussion).where(Discussion.id == report.target_id))
            if disc is None:
                raise AppError(status_code=404, code="not_found", message="Discussion not found.")
            disc.hidden_at = now
        elif report.target_type == "comment":
            d_comment = db.scalar(
                select(DiscussionComment).where(DiscussionComment.id == report.target_id)
            )
            if d_comment is not None:
                d_comment.hidden_at = now
            else:
                t_comment = db.scalar(select(TaskComment).where(TaskComment.id == report.target_id))
                if t_comment is None:
                    raise AppError(status_code=404, code="not_found", message="Comment not found.")
                t_comment.hidden_at = now
        elif report.target_type == "review":
            review = db.scalar(select(Review).where(Review.id == report.target_id))
            if review is None:
                raise AppError(status_code=404, code="not_found", message="Review not found.")
            review.hidden_at = now
        else:
            raise AppError(
                status_code=422,
                code="invalid_moderation_action",
                message="Use deactivate_project or deactivate_user for project/user reports.",
            )
        report.status = "resolved"
        outcome_message = "The reported content has been hidden from view."
    elif action == "deactivate_project":
        project_id = report.target_id
        if report.target_type != "project":
            raise AppError(
                status_code=422,
                code="invalid_moderation_action",
                message="deactivate_project can only be used on project reports.",
            )
        project = db.scalar(select(Project).where(Project.id == project_id))
        if project is None:
            raise AppError(status_code=404, code="not_found", message="Project not found.")
        _deactivate_project(db, project=project, now=now)
        report.status = "resolved"
        outcome_message = "The reported project has been deactivated."
    else:
        # deactivate_user
        target_user_id = report.target_id if report.target_type == "user" else target_owner_id
        if target_user_id is None:
            raise AppError(status_code=404, code="not_found", message="User not found.")
        if target_user_id == admin.id:
            raise AppError(
                status_code=422,
                code="cannot_deactivate_self",
                message="Administrators cannot deactivate their own account.",
            )
        target_user = db.scalar(select(User).where(User.id == target_user_id))
        if target_user is None:
            raise AppError(status_code=404, code="not_found", message="User not found.")
        revoked = _deactivate_user_account(db, target_user=target_user, now=now)
        audit_extra["deactivated_user_id"] = str(target_user.id)
        audit_extra["sessions_revoked"] = revoked
        report.status = "resolved"
        outcome_message = "The user account has been deactivated and all sessions revoked."

    report.handled_by = admin.id
    report.handled_at = now
    report.updated_at = now

    _record_audit(
        db,
        actor_id=admin.id,
        action=f"moderation.{action}",
        target_type=report.target_type,
        target_id=str(report.target_id),
        reason=payload.reason,
        extra=audit_extra,
    )

    if payload.notify_reporter:
        dispatch_notification(
            db,
            user_id=report.reporter_id,
            notif_type="report.outcome",
            title="Update on your moderation report",
            body=outcome_message,
            link="/notifications",
            data={"report_id": str(report.id), "status": report.status, "action": action},
            settings=None,
        )

    db.commit()

    prof = db.scalar(select(Profile).where(Profile.user_id == report.reporter_id))
    profiles_by_user = {report.reporter_id: prof} if prof else {}
    return AdminModerationActionResponse(
        report=_serialize_report(db, report, profiles_by_user),
        action=action,
        message=outcome_message,
    )


def _bucket_by_week(timestamps: list[datetime], now: datetime) -> list[WeeklyMetricPoint]:
    current_monday = (now - timedelta(days=now.weekday())).date()
    week_starts = [
        current_monday - timedelta(weeks=offset) for offset in range(WEEKLY_CHART_WEEKS - 1, -1, -1)
    ]
    counts: dict[str, int] = {d.isoformat(): 0 for d in week_starts}
    for ts in timestamps:
        dt = _as_utc(ts).date()
        monday = dt - timedelta(days=dt.weekday())
        key = monday.isoformat()
        if key in counts:
            counts[key] += 1
    return [WeeklyMetricPoint(week_start=k, count=counts[k]) for k in sorted(counts)]


def get_admin_overview(db: DbSession) -> AdminOverviewStats:
    now = _utcnow()
    users = list(db.scalars(select(User)).all())
    projects = list(db.scalars(select(Project)).all())
    applications = list(db.scalars(select(Application)).all())
    reports = list(db.scalars(select(Report)).all())
    skill_requests = list(db.scalars(select(SkillRequest)).all())

    projects_by_status: dict[str, int] = {
        "draft": 0,
        "open": 0,
        "in_progress": 0,
        "completed": 0,
        "archived": 0,
    }
    for proj in projects:
        projects_by_status[proj.status] = projects_by_status.get(proj.status, 0) + 1

    accepted_teams = sum(1 for p in projects if p.status in {"in_progress", "completed"})
    open_reports = sum(1 for r in reports if r.status in OPEN_REPORT_STATUSES)
    pending_skill_requests = sum(1 for sr in skill_requests if sr.status == "pending")

    return AdminOverviewStats(
        total_users=len(users),
        active_users=sum(1 for u in users if u.is_active and u.deleted_at is None),
        projects_by_status=projects_by_status,
        total_applications=len(applications),
        accepted_teams=accepted_teams,
        open_reports=open_reports,
        pending_skill_requests=pending_skill_requests,
        weekly_signups=_bucket_by_week([u.created_at for u in users], now),
        weekly_projects=_bucket_by_week([p.created_at for p in projects], now),
        weekly_applications=_bucket_by_week([a.created_at for a in applications], now),
    )


def list_admin_users(
    db: DbSession,
    *,
    q: str | None = None,
    active_only: bool | None = None,
) -> AdminUserListResponse:
    users = list(db.scalars(select(User)).all())
    profiles = {p.user_id: p for p in db.scalars(select(Profile)).all()}
    needle = (q or "").strip().lower()

    items: list[AdminUserItem] = []
    for u in users:
        if active_only is True and not u.is_active:
            continue
        if active_only is False and u.is_active:
            continue
        prof = profiles.get(u.id)
        username = prof.username if prof else ""
        full_name = prof.full_name if prof else "Unknown"
        if needle and (
            needle not in u.email.lower()
            and needle not in username.lower()
            and needle not in full_name.lower()
        ):
            continue
        items.append(
            AdminUserItem(
                id=u.id,
                email=u.email,
                username=username,
                full_name=full_name,
                role=u.role,
                is_active=u.is_active,
                email_verified=u.email_verified_at is not None,
                created_at=u.created_at,
                last_login_at=u.last_login_at,
            )
        )
    items.sort(key=lambda item: _as_utc(item.created_at), reverse=True)
    return AdminUserListResponse(items=items, total=len(items))


def update_user_status(
    db: DbSession,
    *,
    admin: User,
    target_user_id: uuid.UUID,
    payload: AdminUserStatusRequest,
) -> AdminUserItem:
    if target_user_id == admin.id and not payload.is_active:
        raise AppError(
            status_code=422,
            code="cannot_deactivate_self",
            message="Administrators cannot deactivate their own account.",
        )
    user = db.scalar(select(User).where(User.id == target_user_id))
    if user is None:
        raise AppError(status_code=404, code="not_found", message="User not found.")

    now = _utcnow()
    revoked = 0
    if not payload.is_active:
        revoked = _deactivate_user_account(db, target_user=user, now=now)
        action = "admin.user_deactivated"
    else:
        user.is_active = True
        user.updated_at = now
        action = "admin.user_reactivated"

    _record_audit(
        db,
        actor_id=admin.id,
        action=action,
        target_type="user",
        target_id=str(user.id),
        reason=payload.reason,
        extra={"sessions_revoked": revoked},
    )
    db.commit()

    prof = db.scalar(select(Profile).where(Profile.user_id == user.id))
    return AdminUserItem(
        id=user.id,
        email=user.email,
        username=prof.username if prof else "",
        full_name=prof.full_name if prof else "Unknown",
        role=user.role,
        is_active=user.is_active,
        email_verified=user.email_verified_at is not None,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
    )


def list_admin_projects(
    db: DbSession,
    *,
    q: str | None = None,
    status_filter: str | None = None,
) -> AdminProjectListResponse:
    projects = list(db.scalars(select(Project)).all())
    profiles = {p.user_id: p for p in db.scalars(select(Profile)).all()}
    needle = (q or "").strip().lower()

    items: list[AdminProjectItem] = []
    for p in projects:
        if status_filter and p.status != status_filter:
            continue
        owner_prof = profiles.get(p.owner_id)
        owner_username = owner_prof.username if owner_prof else ""
        owner_name = owner_prof.full_name if owner_prof else "Unknown"
        if needle and (
            needle not in p.title.lower()
            and needle not in p.slug.lower()
            and needle not in owner_username.lower()
            and needle not in owner_name.lower()
        ):
            continue
        items.append(
            AdminProjectItem(
                id=p.id,
                title=p.title,
                slug=p.slug,
                owner_username=owner_username,
                owner_name=owner_name,
                category=p.category,
                status=p.status,
                is_deleted=p.deleted_at is not None,
                created_at=p.created_at,
                published_at=p.published_at,
            )
        )
    items.sort(key=lambda item: _as_utc(item.created_at), reverse=True)
    return AdminProjectListResponse(items=items, total=len(items))


def update_project_status(
    db: DbSession,
    *,
    admin: User,
    project_id: uuid.UUID,
    payload: AdminProjectStatusRequest,
) -> AdminProjectItem:
    project = db.scalar(select(Project).where(Project.id == project_id))
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    now = _utcnow()
    if payload.action == "deactivate":
        _deactivate_project(db, project=project, now=now)
        action = "admin.project_deactivated"
    else:
        project.deleted_at = None
        project.status = "archived"
        project.updated_at = now
        action = "admin.project_restored"

    _record_audit(
        db,
        actor_id=admin.id,
        action=action,
        target_type="project",
        target_id=str(project.id),
        reason=payload.reason,
    )
    db.commit()

    owner_prof = db.scalar(select(Profile).where(Profile.user_id == project.owner_id))
    return AdminProjectItem(
        id=project.id,
        title=project.title,
        slug=project.slug,
        owner_username=owner_prof.username if owner_prof else "",
        owner_name=owner_prof.full_name if owner_prof else "Unknown",
        category=project.category,
        status=project.status,
        is_deleted=project.deleted_at is not None,
        created_at=project.created_at,
        published_at=project.published_at,
    )


def get_skill_catalog_admin(db: DbSession) -> AdminSkillCatalogResponse:
    skills = list(db.scalars(select(Skill)).all())
    aliases = list(db.scalars(select(SkillAlias)).all())
    user_skills = list(db.scalars(select(UserSkill)).all())
    role_skills = list(db.scalars(select(RoleSkill)).all())
    requests = list(db.scalars(select(SkillRequest)).all())

    alias_map: dict[uuid.UUID, list[str]] = {}
    for al in aliases:
        alias_map.setdefault(al.skill_id, []).append(al.alias)

    usage_map: dict[uuid.UUID, int] = {}
    for us in user_skills:
        usage_map[us.skill_id] = usage_map.get(us.skill_id, 0) + 1
    for rs in role_skills:
        usage_map[rs.skill_id] = usage_map.get(rs.skill_id, 0) + 1

    skill_items = [
        AdminSkillItem(
            id=s.id,
            name=s.name,
            slug=s.slug,
            category=s.category,
            is_active=s.is_active,
            usage_count=usage_map.get(s.id, 0),
            aliases=sorted(alias_map.get(s.id, [])),
        )
        for s in sorted(skills, key=lambda item: (item.category, item.name.lower()))
    ]

    requester_ids = {r.requester_id for r in requests}
    profiles = (
        {
            p.user_id: p
            for p in db.scalars(select(Profile).where(Profile.user_id.in_(requester_ids))).all()
        }
        if requester_ids
        else {}
    )
    request_items = [
        AdminSkillRequestItem(
            id=r.id,
            requester_id=r.requester_id,
            requester_username=profiles[r.requester_id].username
            if r.requester_id in profiles
            else "deleted",
            name=r.name,
            category=r.category,
            notes=r.notes,
            status=r.status,
            created_at=r.created_at,
            reviewed_at=r.reviewed_at,
        )
        for r in sorted(requests, key=lambda item: _as_utc(item.created_at), reverse=True)
    ]

    return AdminSkillCatalogResponse(skills=skill_items, skill_requests=request_items)


def create_admin_skill(
    db: DbSession,
    *,
    admin: User,
    payload: AdminSkillCreateRequest,
) -> AdminSkillItem:
    clean_name = payload.name.strip()
    existing_all = db.scalars(select(Skill)).all()
    if any(s.name.lower() == clean_name.lower() for s in existing_all):
        raise AppError(
            status_code=409,
            code="skill_exists",
            message=f'Skill "{clean_name}" already exists.',
        )
    slug = _slugify(clean_name)
    if any(s.slug == slug for s in existing_all):
        slug = f"{slug[:53]}-{uuid.uuid4().hex[:6]}"

    skill = Skill(
        id=uuid.uuid4(),
        name=clean_name,
        slug=slug,
        category=payload.category,
        is_active=True,
    )
    db.add(skill)

    added_aliases: list[str] = []
    existing_aliases = {a.alias.lower() for a in db.scalars(select(SkillAlias)).all()}
    for raw_alias in payload.aliases:
        alias = raw_alias.strip()
        if alias and alias.lower() not in existing_aliases and alias.lower() != clean_name.lower():
            db.add(SkillAlias(id=uuid.uuid4(), skill_id=skill.id, alias=alias[:60]))
            existing_aliases.add(alias.lower())
            added_aliases.append(alias[:60])

    _record_audit(
        db,
        actor_id=admin.id,
        action="admin.skill_created",
        target_type="skill",
        target_id=str(skill.id),
        reason=f'Added skill "{clean_name}" ({payload.category}).',
    )
    db.commit()
    return AdminSkillItem(
        id=skill.id,
        name=skill.name,
        slug=skill.slug,
        category=skill.category,
        is_active=skill.is_active,
        usage_count=0,
        aliases=sorted(added_aliases),
    )


def update_admin_skill(
    db: DbSession,
    *,
    admin: User,
    skill_id: uuid.UUID,
    payload: AdminSkillUpdateRequest,
) -> AdminSkillItem:
    skill = db.scalar(select(Skill).where(Skill.id == skill_id))
    if skill is None:
        raise AppError(status_code=404, code="not_found", message="Skill not found.")

    if payload.name is not None:
        clean_name = payload.name.strip()
        others = db.scalars(select(Skill)).all()
        if any(s.id != skill.id and s.name.lower() == clean_name.lower() for s in others):
            raise AppError(
                status_code=409,
                code="skill_exists",
                message=f'Another skill named "{clean_name}" already exists.',
            )
        skill.name = clean_name
    if payload.category is not None:
        skill.category = payload.category
    if payload.is_active is not None:
        skill.is_active = payload.is_active
    skill.updated_at = _utcnow()

    _record_audit(
        db,
        actor_id=admin.id,
        action="admin.skill_updated",
        target_type="skill",
        target_id=str(skill.id),
        reason=f'Updated skill "{skill.name}".',
    )
    db.commit()
    aliases = [
        a.alias for a in db.scalars(select(SkillAlias).where(SkillAlias.skill_id == skill.id)).all()
    ]
    return AdminSkillItem(
        id=skill.id,
        name=skill.name,
        slug=skill.slug,
        category=skill.category,
        is_active=skill.is_active,
        usage_count=0,
        aliases=sorted(aliases),
    )


def merge_admin_skills(
    db: DbSession,
    *,
    admin: User,
    payload: AdminSkillMergeRequest,
) -> AdminSkillItem:
    if payload.source_skill_id == payload.target_skill_id:
        raise AppError(
            status_code=422,
            code="same_skill",
            message="Choose two different skills to merge.",
        )
    source = db.scalar(select(Skill).where(Skill.id == payload.source_skill_id))
    target = db.scalar(select(Skill).where(Skill.id == payload.target_skill_id))
    if source is None or target is None:
        raise AppError(status_code=404, code="not_found", message="Skill not found.")

    # Re-point UserSkill rows while avoiding duplicate (user_id, skill_id)
    all_user_skills = list(db.scalars(select(UserSkill)).all())
    target_users = {us.user_id for us in all_user_skills if us.skill_id == target.id}
    for us in all_user_skills:
        if us.skill_id != source.id:
            continue
        if us.user_id in target_users:
            db.execute(delete(UserSkill).where(UserSkill.id == us.id))
        else:
            us.skill_id = target.id
            target_users.add(us.user_id)

    # Re-point RoleSkill rows while avoiding duplicate (role_id, skill_id)
    all_role_skills = list(db.scalars(select(RoleSkill)).all())
    target_roles = {rs.role_id for rs in all_role_skills if rs.skill_id == target.id}
    for rs in all_role_skills:
        if rs.skill_id != source.id:
            continue
        if rs.role_id in target_roles:
            db.execute(delete(RoleSkill).where(RoleSkill.id == rs.id))
        else:
            rs.skill_id = target.id
            target_roles.add(rs.role_id)

    # Preserve source name and aliases on target
    all_aliases = list(db.scalars(select(SkillAlias)).all())
    alias_lower = {a.alias.lower() for a in all_aliases}
    for al in all_aliases:
        if al.skill_id == source.id:
            al.skill_id = target.id
    if source.name.lower() not in alias_lower and source.name.lower() != target.name.lower():
        db.add(SkillAlias(id=uuid.uuid4(), skill_id=target.id, alias=source.name[:60]))

    source.is_active = False
    source.updated_at = _utcnow()

    _record_audit(
        db,
        actor_id=admin.id,
        action="admin.skills_merged",
        target_type="skill",
        target_id=str(target.id),
        reason=payload.reason,
        extra={"source_skill_id": str(source.id), "source_skill_name": source.name},
    )
    db.commit()

    aliases = [
        a.alias
        for a in db.scalars(select(SkillAlias).where(SkillAlias.skill_id == target.id)).all()
    ]
    return AdminSkillItem(
        id=target.id,
        name=target.name,
        slug=target.slug,
        category=target.category,
        is_active=target.is_active,
        usage_count=len(target_users) + len(target_roles),
        aliases=sorted(aliases),
    )


def review_skill_request(
    db: DbSession,
    *,
    admin: User,
    request_id: uuid.UUID,
    payload: AdminSkillRequestReviewRequest,
) -> AdminSkillRequestItem:
    req = db.scalar(select(SkillRequest).where(SkillRequest.id == request_id))
    if req is None:
        raise AppError(status_code=404, code="not_found", message="Skill request not found.")
    if req.status != "pending":
        raise AppError(
            status_code=409,
            code="already_reviewed",
            message="This skill request has already been reviewed.",
        )

    now = _utcnow()
    if payload.decision == "approve":
        existing_skills = list(db.scalars(select(Skill)).all())
        if not any(s.name.lower() == req.name.lower() for s in existing_skills):
            slug = _slugify(req.name)
            if any(s.slug == slug for s in existing_skills):
                slug = f"{slug[:53]}-{uuid.uuid4().hex[:6]}"
            db.add(
                Skill(
                    id=uuid.uuid4(),
                    name=req.name,
                    slug=slug,
                    category=req.category,
                    is_active=True,
                )
            )
        req.status = "approved"
        notif_body = f'Your skill suggestion "{req.name}" was approved and added to the catalog.'
    else:
        req.status = "rejected"
        notif_body = f'Your skill suggestion "{req.name}" was declined.'

    req.reviewed_by = admin.id
    req.reviewed_at = now
    req.updated_at = now

    _record_audit(
        db,
        actor_id=admin.id,
        action=f"admin.skill_request_{req.status}",
        target_type="skill_request",
        target_id=str(req.id),
        reason=payload.reason or f"Marked {req.status}",
    )
    dispatch_notification(
        db,
        user_id=req.requester_id,
        notif_type="report.outcome",
        title=f'Skill request {req.status}: "{req.name}"',
        body=notif_body,
        link="/settings/profile",
        data={"skill_request_id": str(req.id)},
        settings=None,
    )
    db.commit()

    prof = db.scalar(select(Profile).where(Profile.user_id == req.requester_id))
    return AdminSkillRequestItem(
        id=req.id,
        requester_id=req.requester_id,
        requester_username=prof.username if prof else "deleted",
        name=req.name,
        category=req.category,
        notes=req.notes,
        status=req.status,
        created_at=req.created_at,
        reviewed_at=req.reviewed_at,
    )


def list_audit_logs(
    db: DbSession,
    *,
    action_filter: str | None = None,
    target_type_filter: str | None = None,
    limit: int = 100,
) -> AdminAuditLogListResponse:
    rows = list(db.scalars(select(AuditLog)).all())
    needle = (action_filter or "").strip().lower()
    filtered = [
        r
        for r in rows
        if (not needle or needle in r.action.lower())
        and (not target_type_filter or r.target_type == target_type_filter)
    ]
    filtered.sort(key=lambda r: _as_utc(r.created_at), reverse=True)
    total = len(filtered)
    sliced = filtered[:limit]

    actor_ids = {r.actor_id for r in sliced if r.actor_id is not None}
    profiles = (
        {
            p.user_id: p
            for p in db.scalars(select(Profile).where(Profile.user_id.in_(actor_ids))).all()
        }
        if actor_ids
        else {}
    )
    items = [
        AdminAuditLogItem(
            id=r.id,
            actor_id=r.actor_id,
            actor_username=profiles[r.actor_id].username
            if r.actor_id and r.actor_id in profiles
            else None,
            action=r.action,
            target_type=r.target_type,
            target_id=r.target_id,
            metadata=dict(r.metadata_json or {}),
            created_at=r.created_at,
        )
        for r in sliced
    ]
    return AdminAuditLogListResponse(items=items, total=total)
