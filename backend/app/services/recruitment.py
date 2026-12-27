from __future__ import annotations

import threading
import uuid
from datetime import UTC, datetime, timedelta
from typing import Final, cast

from fastapi import BackgroundTasks
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.dependencies import (
    get_user_profile_or_fail,
    get_viewable_project,
    require_project_owner,
)
from app.core.errors import AppError
from app.core.security import verify_password
from app.jobs.runner import enqueue_interaction_event
from app.models.collaboration import ActivityEvent, Task
from app.models.identity import AuditLog, User
from app.models.profile import PortfolioItem, Profile, Skill, UserSkill
from app.models.project import Project, ProjectRole, RoleSkill
from app.models.recruitment import Application, Invitation, Membership
from app.schemas.recruitment import (
    ApplicantProfilePreview,
    ApplicationCreateRequest,
    ApplicationItemResponse,
    ApplicationRejectRequest,
    ApplicationStatus,
    BulkRejectRequest,
    BulkRejectResponse,
    InvitableProjectOption,
    InvitableRoleOption,
    InvitationCreateRequest,
    InvitationItemResponse,
    InvitationListResponse,
    InvitationStatus,
    MemberRemoveRequest,
    MyApplicationsResponse,
    OwnershipTransferRequest,
    PortfolioHighlight,
    ProjectApplicationsManagerResponse,
    ProjectApplicationsRoleGroup,
    ProjectMemberDetailResponse,
    ProjectMembersListResponse,
    SkillMatchSummary,
)
from app.services.email import generate_unsubscribe_token, send_project_invitation_email
from app.services.notifications import dispatch_notification, get_effective_channels

INVITATION_EXPIRY_DAYS: Final[int] = 14

_ROLE_LOCK_GUARD = threading.Lock()
_ROLE_LOCKS: dict[uuid.UUID, threading.Lock] = {}


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _get_role_lock(role_id: uuid.UUID) -> threading.Lock:
    with _ROLE_LOCK_GUARD:
        lock = _ROLE_LOCKS.get(role_id)
        if lock is None:
            lock = threading.Lock()
            _ROLE_LOCKS[role_id] = lock
        return lock


def _select_role_locked(db: DbSession, role_id: uuid.UUID) -> ProjectRole | None:
    stmt = select(ProjectRole).where(ProjectRole.id == role_id)
    if type(db) is DbSession and hasattr(db, "get_bind"):
        bind = db.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            stmt = stmt.with_for_update()
    return db.scalar(stmt)


def _require_verified(user: User) -> None:
    if user.email_verified_at is None:
        raise AppError(
            status_code=403,
            code="email_not_verified",
            message="Verify your email address before performing this action.",
        )


def _add_notification(
    db: DbSession,
    *,
    user_id: uuid.UUID,
    notif_type: str,
    title: str,
    body: str,
    link: str | None = None,
    data: dict[str, str] | None = None,
    settings: Settings | None = None,
) -> None:
    dispatch_notification(
        db,
        user_id=user_id,
        notif_type=notif_type,
        title=title,
        body=body,
        link=link,
        data=data,
        settings=settings if settings is not None else get_settings(),
    )


def _load_role_skills_map(
    db: DbSession,
    role_ids: set[uuid.UUID],
) -> dict[uuid.UUID, list[tuple[uuid.UUID, str, str]]]:
    if not role_ids:
        return {}
    role_skills = db.scalars(select(RoleSkill).where(RoleSkill.role_id.in_(role_ids))).all()
    if not role_skills:
        return {}
    skill_ids = {rs.skill_id for rs in role_skills}
    skills = db.scalars(select(Skill).where(Skill.id.in_(skill_ids))).all()
    skill_name_by_id = {s.id: s.name for s in skills}

    result: dict[uuid.UUID, list[tuple[uuid.UUID, str, str]]] = {}
    for rs in role_skills:
        name = skill_name_by_id.get(rs.skill_id)
        if name is None:
            continue
        result.setdefault(rs.role_id, []).append((rs.skill_id, name, rs.importance))
    return result


def _load_user_skills_map(
    db: DbSession,
    user_ids: set[uuid.UUID],
) -> dict[uuid.UUID, dict[uuid.UUID, str]]:
    if not user_ids:
        return {}
    user_skills = db.scalars(select(UserSkill).where(UserSkill.user_id.in_(user_ids))).all()
    if not user_skills:
        return {}
    skill_ids = {us.skill_id for us in user_skills}
    skills = db.scalars(select(Skill).where(Skill.id.in_(skill_ids))).all()
    skill_name_by_id = {s.id: s.name for s in skills}

    result: dict[uuid.UUID, dict[uuid.UUID, str]] = {}
    for us in user_skills:
        name = skill_name_by_id.get(us.skill_id)
        if name is None:
            continue
        result.setdefault(us.user_id, {})[us.skill_id] = name
    return result


def _compute_skill_match(
    role_skills: list[tuple[uuid.UUID, str, str]],
    applicant_skills: dict[uuid.UUID, str],
) -> SkillMatchSummary:
    matched_req: list[str] = []
    missing_req: list[str] = []
    matched_nice: list[str] = []
    missing_nice: list[str] = []

    sorted_role_skills = sorted(role_skills, key=lambda item: item[1].lower())
    for skill_id, skill_name, importance in sorted_role_skills:
        has_skill = skill_id in applicant_skills
        if importance == "required":
            if has_skill:
                matched_req.append(skill_name)
            else:
                missing_req.append(skill_name)
        else:
            if has_skill:
                matched_nice.append(skill_name)
            else:
                missing_nice.append(skill_name)

    return SkillMatchSummary(
        required_total=len(matched_req) + len(missing_req),
        required_matched=len(matched_req),
        nice_to_have_total=len(matched_nice) + len(missing_nice),
        nice_to_have_matched=len(matched_nice),
        matched_required_skills=matched_req,
        missing_required_skills=missing_req,
        matched_nice_skills=matched_nice,
        missing_nice_skills=missing_nice,
    )


def _serialize_applications(
    db: DbSession,
    applications: list[Application],
) -> list[ApplicationItemResponse]:
    if not applications:
        return []

    project_ids = {app.project_id for app in applications}
    role_ids = {app.role_id for app in applications}
    applicant_ids = {app.applicant_id for app in applications}
    portfolio_ids = {app.portfolio_item_id for app in applications if app.portfolio_item_id}

    projects = db.scalars(select(Project).where(Project.id.in_(project_ids))).all()
    projects_by_id = {p.id: p for p in projects}

    roles = db.scalars(select(ProjectRole).where(ProjectRole.id.in_(role_ids))).all()
    roles_by_id = {r.id: r for r in roles}

    profiles = db.scalars(select(Profile).where(Profile.user_id.in_(applicant_ids))).all()
    profiles_by_user = {p.user_id: p for p in profiles}

    portfolio_by_id: dict[uuid.UUID, PortfolioItem] = {}
    if portfolio_ids:
        items = db.scalars(select(PortfolioItem).where(PortfolioItem.id.in_(portfolio_ids))).all()
        portfolio_by_id = {item.id: item for item in items}

    role_skills_map = _load_role_skills_map(db, role_ids)
    user_skills_map = _load_user_skills_map(db, applicant_ids)

    serialized: list[ApplicationItemResponse] = []
    for app in applications:
        proj = projects_by_id.get(app.project_id)
        role = roles_by_id.get(app.role_id)
        prof = profiles_by_user.get(app.applicant_id)
        if proj is None or role is None:
            continue

        username = prof.username if prof else f"user_{app.applicant_id.hex[:8]}"
        full_name = prof.full_name if prof else "Creator"
        applicant_skill_dict = user_skills_map.get(app.applicant_id, {})
        applicant_skill_names = sorted(applicant_skill_dict.values(), key=str.lower)

        match = _compute_skill_match(
            role_skills_map.get(role.id, []),
            applicant_skill_dict,
        )

        p_item = portfolio_by_id.get(app.portfolio_item_id) if app.portfolio_item_id else None
        highlight = (
            PortfolioHighlight(
                id=p_item.id,
                title=p_item.title,
                description=p_item.description,
                project_url=p_item.project_url,
                repository_url=p_item.repository_url,
            )
            if p_item is not None
            else None
        )

        serialized.append(
            ApplicationItemResponse(
                id=app.id,
                project_id=proj.id,
                project_title=proj.title,
                project_slug=proj.slug,
                project_status=proj.status,
                role_id=role.id,
                role_title=role.title,
                role_slots=role.slots,
                role_filled_count=role.filled_count,
                role_is_open=role.is_open,
                applicant_id=app.applicant_id,
                applicant=ApplicantProfilePreview(
                    user_id=app.applicant_id,
                    username=username,
                    full_name=full_name,
                    headline=prof.headline if prof else None,
                    avatar_url=prof.avatar_url if prof else None,
                    location=prof.location if prof else None,
                    availability_hours_per_week=(prof.availability_hours_per_week if prof else 0),
                    experience_level=prof.experience_level if prof else "intermediate",
                    skills=applicant_skill_names,
                ),
                message=app.message,
                portfolio_item=highlight,
                profile_snapshot_url=f"/u/{username}",
                status=cast(ApplicationStatus, app.status),
                decision_note=app.decision_note,
                decided_at=app.decided_at,
                skill_match=match,
                created_at=app.created_at,
                updated_at=app.updated_at,
            )
        )
    return serialized


def _serialize_application_single(db: DbSession, app: Application) -> ApplicationItemResponse:
    items = _serialize_applications(db, [app])
    if not items:
        raise AppError(status_code=404, code="not_found", message="Application not found.")
    return items[0]


def _serialize_invitations(
    db: DbSession,
    invitations: list[Invitation],
) -> list[InvitationItemResponse]:
    if not invitations:
        return []

    project_ids = {inv.project_id for inv in invitations}
    role_ids = {inv.role_id for inv in invitations}
    user_ids = {inv.invited_by for inv in invitations} | {inv.invitee_id for inv in invitations}

    projects = db.scalars(select(Project).where(Project.id.in_(project_ids))).all()
    projects_by_id = {p.id: p for p in projects}

    roles = db.scalars(select(ProjectRole).where(ProjectRole.id.in_(role_ids))).all()
    roles_by_id = {r.id: r for r in roles}

    profiles = db.scalars(select(Profile).where(Profile.user_id.in_(user_ids))).all()
    profiles_by_user = {p.user_id: p for p in profiles}

    serialized: list[InvitationItemResponse] = []
    for inv in invitations:
        proj = projects_by_id.get(inv.project_id)
        role = roles_by_id.get(inv.role_id)
        if proj is None or role is None:
            continue

        inviter_prof = profiles_by_user.get(inv.invited_by)
        invitee_prof = profiles_by_user.get(inv.invitee_id)

        inviter_username = (
            inviter_prof.username if inviter_prof else f"user_{inv.invited_by.hex[:8]}"
        )
        inviter_name = inviter_prof.full_name if inviter_prof else "Owner"
        invitee_username = (
            invitee_prof.username if invitee_prof else f"user_{inv.invitee_id.hex[:8]}"
        )
        invitee_name = invitee_prof.full_name if invitee_prof else "Creator"

        serialized.append(
            InvitationItemResponse(
                id=inv.id,
                project_id=proj.id,
                project_title=proj.title,
                project_slug=proj.slug,
                project_status=proj.status,
                role_id=role.id,
                role_title=role.title,
                role_slots=role.slots,
                role_filled_count=role.filled_count,
                role_is_open=role.is_open,
                inviter_id=inv.invited_by,
                inviter_name=inviter_name,
                inviter_username=inviter_username,
                inviter_avatar_url=inviter_prof.avatar_url if inviter_prof else None,
                invitee_id=inv.invitee_id,
                invitee_name=invitee_name,
                invitee_username=invitee_username,
                invitee_headline=invitee_prof.headline if invitee_prof else None,
                invitee_avatar_url=invitee_prof.avatar_url if invitee_prof else None,
                message=inv.message,
                status=cast(InvitationStatus, inv.status),
                expires_at=inv.expires_at,
                responded_at=inv.responded_at,
                created_at=inv.created_at,
            )
        )
    return serialized


def _accept_candidate_into_role(
    db: DbSession,
    *,
    project: Project,
    role: ProjectRole,
    candidate_id: uuid.UUID,
    actor_id: uuid.UUID,
    now: datetime,
    via: str,
) -> None:
    """Atomically reserve one slot on a locked role and grant or reactivate team membership."""
    if project.status != "open":
        raise AppError(
            status_code=409,
            code="project_not_open",
            message="Applications and invitations can only be accepted while the project is open.",
        )

    if role.filled_count >= role.slots:
        raise AppError(
            status_code=409,
            code="role_full",
            message="This role is now full.",
        )

    if not role.is_open:
        raise AppError(
            status_code=409,
            code="role_closed",
            message="This role is currently closed.",
        )

    existing_membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == candidate_id,
        )
    )
    if existing_membership is not None:
        if existing_membership.left_at is None:
            raise AppError(
                status_code=409,
                code="already_member",
                message="User is already an active member of this project.",
            )
        existing_membership.role_id = role.id
        existing_membership.is_owner = False
        existing_membership.joined_at = now
        existing_membership.left_at = None
        existing_membership.removal_reason = None
    else:
        db.add(
            Membership(
                id=uuid.uuid4(),
                project_id=project.id,
                user_id=candidate_id,
                role_id=role.id,
                is_owner=False,
                joined_at=now,
                left_at=None,
                removal_reason=None,
            )
        )

    role.filled_count += 1
    if role.filled_count >= role.slots:
        role.is_open = False

    candidate_prof = db.scalar(select(Profile).where(Profile.user_id == candidate_id))
    candidate_name = candidate_prof.full_name if candidate_prof else "A collaborator"

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=actor_id,
            type="member.joined",
            target_type="user",
            target_id=candidate_id,
            summary=f"{candidate_name} joined as {role.title} ({via}).",
        )
    )


def apply_to_role(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    applicant: User,
    payload: ApplicationCreateRequest,
    background_tasks: BackgroundTasks | None = None,
) -> ApplicationItemResponse:
    """Submit or re-activate a withdrawn role application with full server eligibility checks."""
    _require_verified(applicant)

    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.owner_id == applicant.id:
        raise AppError(
            status_code=409,
            code="cannot_apply_own_project",
            message="You cannot apply to your own project.",
        )

    if project.status != "open":
        raise AppError(
            status_code=409,
            code="project_not_open",
            message="This project is not open for recruiting.",
        )

    if payload.portfolio_item_id is not None:
        portfolio_item = db.scalar(
            select(PortfolioItem).where(
                PortfolioItem.id == payload.portfolio_item_id,
                PortfolioItem.user_id == applicant.id,
            )
        )
        if portfolio_item is None:
            raise AppError(
                status_code=404,
                code="portfolio_item_not_found",
                message="Highlighted portfolio item was not found on your profile.",
            )

    applicant_profile = get_user_profile_or_fail(db, applicant)
    now = _utcnow()

    with _get_role_lock(role_id):
        role = _select_role_locked(db, role_id)
        if role is None or role.project_id != project.id:
            raise AppError(
                status_code=404,
                code="not_found",
                message="Project role not found.",
            )

        active_membership = db.scalar(
            select(Membership).where(
                Membership.project_id == project.id,
                Membership.user_id == applicant.id,
                Membership.left_at.is_(None),
            )
        )
        if active_membership is not None:
            raise AppError(
                status_code=409,
                code="already_member",
                message="You are already an active member of this project.",
            )

        if not role.is_open or role.filled_count >= role.slots:
            raise AppError(
                status_code=409,
                code="role_closed_or_full",
                message="This role is closed or already filled.",
            )

        existing = db.scalar(
            select(Application).where(
                Application.role_id == role.id,
                Application.applicant_id == applicant.id,
            )
        )
        if existing is not None:
            if existing.status == "pending":
                raise AppError(
                    status_code=409,
                    code="already_applied",
                    message="You already have a pending application for this role.",
                )
            if existing.status == "accepted":
                raise AppError(
                    status_code=409,
                    code="already_accepted",
                    message="Your application for this role was already accepted.",
                )
            if existing.status == "rejected":
                raise AppError(
                    status_code=409,
                    code="application_rejected",
                    message="Previously rejected applications cannot be resubmitted for this role.",
                )
            # Withdrawn applications reuse the single (role_id, applicant_id) row.
            existing.message = payload.message
            existing.portfolio_item_id = payload.portfolio_item_id
            existing.status = "pending"
            existing.decided_by = None
            existing.decided_at = None
            existing.decision_note = None
            existing.updated_at = now
            application = existing
        else:
            application = Application(
                id=uuid.uuid4(),
                role_id=role.id,
                project_id=project.id,
                applicant_id=applicant.id,
                portfolio_item_id=payload.portfolio_item_id,
                message=payload.message,
                status="pending",
            )
            db.add(application)

        _add_notification(
            db,
            user_id=project.owner_id,
            notif_type="application.submitted",
            title=f"New application for {role.title}",
            body=(
                f'{applicant_profile.full_name} applied to join "{project.title}" as {role.title}.'
            ),
            link=f"/projects/{project.id}/applications",
            data={
                "project_id": str(project.id),
                "role_id": str(role.id),
                "application_id": str(application.id),
            },
        )
        db.commit()

    enqueue_interaction_event(
        user_id=applicant.id,
        event_type="application_submit",
        target_type="project",
        target_id=project.id,
        metadata={"role_id": str(role.id), "application_id": str(application.id)},
        background_tasks=background_tasks,
        db=db,
    )

    return _serialize_application_single(db, application)


def list_my_applications(
    db: DbSession,
    *,
    applicant: User,
    status_filter: str | None = None,
) -> MyApplicationsResponse:
    """List applications submitted by the current user with status counts."""
    all_apps = db.scalars(select(Application).where(Application.applicant_id == applicant.id)).all()

    counts = {
        "all": len(all_apps),
        "pending": 0,
        "accepted": 0,
        "rejected": 0,
        "withdrawn": 0,
    }
    for app in all_apps:
        if app.status in counts:
            counts[app.status] += 1

    filtered = [app for app in all_apps if status_filter is None or app.status == status_filter]
    filtered.sort(key=lambda item: _as_utc(item.created_at), reverse=True)

    return MyApplicationsResponse(
        items=_serialize_applications(db, filtered),
        counts=counts,
    )


def withdraw_application(
    db: DbSession,
    *,
    application_id: uuid.UUID,
    applicant: User,
) -> ApplicationItemResponse:
    """Allow an applicant to withdraw a pending application cleanly."""
    application = db.scalar(select(Application).where(Application.id == application_id))
    if application is None or application.applicant_id != applicant.id:
        raise AppError(status_code=404, code="not_found", message="Application not found.")

    if application.status != "pending":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only pending applications can be withdrawn.",
        )

    project = db.scalar(select(Project).where(Project.id == application.project_id))
    role = db.scalar(select(ProjectRole).where(ProjectRole.id == application.role_id))
    applicant_prof = db.scalar(select(Profile).where(Profile.user_id == applicant.id))
    applicant_name = applicant_prof.full_name if applicant_prof else "A creator"

    now = _utcnow()
    application.status = "withdrawn"
    application.decided_by = applicant.id
    application.decided_at = now
    application.updated_at = now

    if project is not None:
        role_title = role.title if role else "a role"
        _add_notification(
            db,
            user_id=project.owner_id,
            notif_type="application.withdrawn",
            title=f"Application withdrawn on {project.title}",
            body=f'{applicant_name} withdrew their application for "{role_title}".',
            link=f"/projects/{project.id}/applications",
            data={"project_id": str(project.id), "application_id": str(application.id)},
        )

    db.commit()
    return _serialize_application_single(db, application)


def list_project_applications(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    role_id: uuid.UUID | None = None,
    status_filter: str | None = None,
    sort: str = "newest",
) -> ProjectApplicationsManagerResponse:
    """Load applications grouped per role with skill match previews for the owner manager."""
    project = require_project_owner(project_id, db, owner)
    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    roles_sorted = sorted(roles, key=lambda r: (not r.is_open, r.title.lower()))

    role_ids = {r.id for r in roles_sorted}
    role_skills_map = _load_role_skills_map(db, role_ids)

    all_apps = db.scalars(select(Application).where(Application.project_id == project.id)).all()
    serialized_all = _serialize_applications(db, list(all_apps))

    total_counts = {
        "all": len(serialized_all),
        "pending": 0,
        "accepted": 0,
        "rejected": 0,
        "withdrawn": 0,
    }
    apps_by_role: dict[uuid.UUID, list[ApplicationItemResponse]] = {}
    for item in serialized_all:
        if item.status in total_counts:
            total_counts[item.status] += 1
        apps_by_role.setdefault(item.role_id, []).append(item)

    groups: list[ProjectApplicationsRoleGroup] = []
    for role in roles_sorted:
        if role_id is not None and role.id != role_id:
            continue
        role_apps = apps_by_role.get(role.id, [])
        role_counts = {
            "all": len(role_apps),
            "pending": 0,
            "accepted": 0,
            "rejected": 0,
            "withdrawn": 0,
        }
        for app_item in role_apps:
            if app_item.status in role_counts:
                role_counts[app_item.status] += 1

        filtered = [
            app_item
            for app_item in role_apps
            if status_filter is None or app_item.status == status_filter
        ]
        if sort == "oldest":
            filtered.sort(key=lambda item: _as_utc(item.created_at))
        elif sort == "match":
            filtered.sort(
                key=lambda item: (
                    item.skill_match.required_matched,
                    item.skill_match.nice_to_have_matched,
                    _as_utc(item.created_at).timestamp(),
                ),
                reverse=True,
            )
        else:
            filtered.sort(key=lambda item: _as_utc(item.created_at), reverse=True)

        r_skills = role_skills_map.get(role.id, [])
        req_names = sorted(
            [name for _sid, name, imp in r_skills if imp == "required"], key=str.lower
        )
        nice_names = sorted(
            [name for _sid, name, imp in r_skills if imp != "required"], key=str.lower
        )

        groups.append(
            ProjectApplicationsRoleGroup(
                role_id=role.id,
                role_title=role.title,
                slots=role.slots,
                filled_count=role.filled_count,
                is_open=role.is_open,
                required_skills=req_names,
                nice_to_have_skills=nice_names,
                counts=role_counts,
                applications=filtered,
            )
        )

    return ProjectApplicationsManagerResponse(
        project_id=project.id,
        project_title=project.title,
        project_slug=project.slug,
        project_status=project.status,
        total_counts=total_counts,
        roles=groups,
    )


def accept_application(
    db: DbSession,
    *,
    application_id: uuid.UUID,
    owner: User,
) -> ApplicationItemResponse:
    """Atomically accept one application with row-level lock & 409 conflict on full slot."""
    initial = db.scalar(select(Application).where(Application.id == application_id))
    if initial is None:
        raise AppError(status_code=404, code="not_found", message="Application not found.")

    require_project_owner(initial.project_id, db, owner)

    with _get_role_lock(initial.role_id):
        app = db.scalar(select(Application).where(Application.id == application_id))
        if app is None:
            raise AppError(status_code=404, code="not_found", message="Application not found.")

        project = db.scalar(
            select(Project).where(Project.id == app.project_id, Project.deleted_at.is_(None))
        )
        if project is None:
            raise AppError(status_code=404, code="not_found", message="Project not found.")

        role = _select_role_locked(db, app.role_id)
        if role is None:
            raise AppError(status_code=404, code="not_found", message="Project role not found.")

        if app.status != "pending":
            raise AppError(
                status_code=409,
                code="invalid_state_transition",
                message="Only pending applications can be accepted.",
            )

        now = _utcnow()
        _accept_candidate_into_role(
            db,
            project=project,
            role=role,
            candidate_id=app.applicant_id,
            actor_id=owner.id,
            now=now,
            via="application accepted",
        )

        # Cancel any duplicate pending invitation for the same role + user cleanly.
        pending_invites = db.scalars(
            select(Invitation).where(
                Invitation.role_id == role.id,
                Invitation.invitee_id == app.applicant_id,
                Invitation.status == "pending",
            )
        ).all()
        for inv in pending_invites:
            inv.status = "cancelled"
            inv.responded_at = now

        app.status = "accepted"
        app.decided_by = owner.id
        app.decided_at = now
        app.updated_at = now

        applicant_prof = db.scalar(select(Profile).where(Profile.user_id == app.applicant_id))
        applicant_name = applicant_prof.full_name if applicant_prof else "A creator"

        _add_notification(
            db,
            user_id=app.applicant_id,
            notif_type="application.accepted",
            title=f'Accepted to "{project.title}"!',
            body=f'You have been accepted for the "{role.title}" role. Welcome to the team!',
            link=f"/workspace/{project.id}",
            data={"project_id": str(project.id), "role_id": str(role.id)},
        )
        _add_notification(
            db,
            user_id=owner.id,
            notif_type="team.member_added",
            title=f'{applicant_name} joined "{project.title}"',
            body=f'Role "{role.title}" now has {role.filled_count}/{role.slots} slots filled.',
            link=f"/projects/{project.id}/manage",
            data={"project_id": str(project.id), "role_id": str(role.id)},
        )

        db.commit()

    return _serialize_application_single(db, app)


def reject_application(
    db: DbSession,
    *,
    application_id: uuid.UUID,
    owner: User,
    payload: ApplicationRejectRequest,
) -> ApplicationItemResponse:
    """Reject a pending application cleanly with optional feedback note."""
    app = db.scalar(select(Application).where(Application.id == application_id))
    if app is None:
        raise AppError(status_code=404, code="not_found", message="Application not found.")

    project = require_project_owner(app.project_id, db, owner)
    if app.status != "pending":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only pending applications can be rejected.",
        )

    role = db.scalar(select(ProjectRole).where(ProjectRole.id == app.role_id))
    role_title = role.title if role else "role"
    now = _utcnow()

    app.status = "rejected"
    app.decided_by = owner.id
    app.decided_at = now
    app.decision_note = payload.decision_note
    app.updated_at = now

    body = f'Your application for "{role_title}" on "{project.title}" was declined.'
    if payload.decision_note:
        body = f"{body} Note: {payload.decision_note}"

    _add_notification(
        db,
        user_id=app.applicant_id,
        notif_type="application.rejected",
        title=f'Application update for "{project.title}"',
        body=body,
        link="/applications",
        data={"project_id": str(project.id), "application_id": str(app.id)},
    )
    db.commit()
    return _serialize_application_single(db, app)


def bulk_reject_applications(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: BulkRejectRequest,
) -> BulkRejectResponse:
    """Reject pending applications in bulk (optionally scoped by role or explicit IDs)."""
    project = require_project_owner(project_id, db, owner)

    pending_apps = db.scalars(
        select(Application).where(
            Application.project_id == project.id,
            Application.status == "pending",
        )
    ).all()

    allowed_ids = set(payload.application_ids) if payload.application_ids else None
    targets = [
        app
        for app in pending_apps
        if (payload.role_id is None or app.role_id == payload.role_id)
        and (allowed_ids is None or app.id in allowed_ids)
    ]
    if not targets:
        return BulkRejectResponse(rejected_count=0, rejected_ids=[])

    now = _utcnow()
    rejected_ids: list[uuid.UUID] = []
    notified_users: set[uuid.UUID] = set()
    for app in targets:
        app.status = "rejected"
        app.decided_by = owner.id
        app.decided_at = now
        app.decision_note = payload.decision_note
        app.updated_at = now
        rejected_ids.append(app.id)
        notified_users.add(app.applicant_id)

    note_suffix = f" Note: {payload.decision_note}" if payload.decision_note else ""
    for uid in notified_users:
        _add_notification(
            db,
            user_id=uid,
            notif_type="application.rejected",
            title=f'Application update for "{project.title}"',
            body=(f'Your pending application on "{project.title}" was declined.{note_suffix}'),
            link="/applications",
            data={"project_id": str(project.id)},
        )

    db.commit()
    return BulkRejectResponse(rejected_count=len(rejected_ids), rejected_ids=rejected_ids)


def expire_stale_invitations(db: DbSession, *, now: datetime | None = None) -> int:
    """Idempotently transition overdue pending invitations past 14 days to expired."""
    current = now or _utcnow()
    pending = db.scalars(select(Invitation).where(Invitation.status == "pending")).all()
    expired_count = 0
    for inv in pending:
        if _as_utc(inv.expires_at) <= current:
            inv.status = "expired"
            inv.responded_at = current
            expired_count += 1
    if expired_count > 0:
        db.commit()
    return expired_count


def create_invitation(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: InvitationCreateRequest,
    settings: Settings,
) -> InvitationItemResponse:
    """Invite an open-to-collaborate creator into an unfilled open role (14-day expiry)."""
    _require_verified(owner)
    project = require_project_owner(project_id, db, owner)

    if project.status != "open":
        raise AppError(
            status_code=409,
            code="project_not_open",
            message="Invitations can only be sent while the project is open.",
        )

    if payload.invitee_id == owner.id:
        raise AppError(
            status_code=409,
            code="cannot_invite_self",
            message="You cannot invite yourself to your own project.",
        )

    invitee = db.scalar(
        select(User).where(
            User.id == payload.invitee_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if invitee is None:
        raise AppError(status_code=404, code="not_found", message="Invited user not found.")

    if invitee.email_verified_at is None:
        raise AppError(
            status_code=409,
            code="invitee_unverified",
            message="Invited user must verify their email before joining teams.",
        )

    invitee_profile = db.scalar(select(Profile).where(Profile.user_id == invitee.id))
    if invitee_profile is None or not invitee_profile.open_to_collaborate:
        raise AppError(
            status_code=409,
            code="not_open_to_collaborate",
            message="This creator is not currently open to collaboration invitations.",
        )

    owner_profile = db.scalar(select(Profile).where(Profile.user_id == owner.id))
    inviter_name = owner_profile.full_name if owner_profile else "Project Owner"

    expire_stale_invitations(db)
    now = _utcnow()

    with _get_role_lock(payload.role_id):
        role = _select_role_locked(db, payload.role_id)
        if role is None or role.project_id != project.id:
            raise AppError(status_code=404, code="not_found", message="Project role not found.")

        if not role.is_open or role.filled_count >= role.slots:
            raise AppError(
                status_code=409,
                code="role_closed_or_full",
                message="Selected role is closed or already full.",
            )

        existing_member = db.scalar(
            select(Membership).where(
                Membership.project_id == project.id,
                Membership.user_id == invitee.id,
                Membership.left_at.is_(None),
            )
        )
        if existing_member is not None:
            raise AppError(
                status_code=409,
                code="already_member",
                message="This creator is already an active member of the project.",
            )

        existing_app = db.scalar(
            select(Application).where(
                Application.role_id == role.id,
                Application.applicant_id == invitee.id,
            )
        )
        if existing_app is not None and existing_app.status in {"pending", "rejected"}:
            raise AppError(
                status_code=409,
                code="existing_application_conflict",
                message="This creator already has a pending or declined application for this role.",
            )

        pending_invite = db.scalar(
            select(Invitation).where(
                Invitation.role_id == role.id,
                Invitation.invitee_id == invitee.id,
                Invitation.status == "pending",
            )
        )
        if pending_invite is not None:
            raise AppError(
                status_code=409,
                code="invitation_already_pending",
                message="An open invitation for this role is already pending.",
            )

        invitation = Invitation(
            id=uuid.uuid4(),
            role_id=role.id,
            project_id=project.id,
            invitee_id=invitee.id,
            invited_by=owner.id,
            message=payload.message,
            status="pending",
            expires_at=now + timedelta(days=INVITATION_EXPIRY_DAYS),
        )
        db.add(invitation)

        _in_app_ok, invite_email_enabled, invite_spec = get_effective_channels(
            db,
            user_id=invitee.id,
            notif_type="invitation.received",
        )
        dispatch_notification(
            db,
            user_id=invitee.id,
            notif_type="invitation.received",
            title=f'Invited to "{project.title}"',
            body=f"{inviter_name} invited you to join as {role.title}.",
            link="/invitations",
            data={
                "project_id": str(project.id),
                "role_id": str(role.id),
                "invitation_id": str(invitation.id),
            },
            settings=None,
        )
        db.commit()

    if invite_email_enabled:
        base = settings.frontend_public_url.rstrip("/")
        unsub_token = generate_unsubscribe_token(
            user_id=invitee.id,
            event_type=invite_spec.type,
            settings=settings,
        )
        send_project_invitation_email(
            to_email=invitee.email,
            invitee_name=invitee_profile.full_name,
            inviter_name=inviter_name,
            project_title=project.title,
            role_title=role.title,
            message=payload.message,
            settings=settings,
            unsubscribe_url=f"{base}/api/v1/notifications/unsubscribe?token={unsub_token}",
        )

    items = _serialize_invitations(db, [invitation])
    return items[0]


def list_my_invitations(
    db: DbSession,
    *,
    invitee: User,
    status_filter: str | None = None,
) -> InvitationListResponse:
    """List invitations addressed to the current user after expiring stale entries."""
    expire_stale_invitations(db)
    all_invites = db.scalars(select(Invitation).where(Invitation.invitee_id == invitee.id)).all()

    counts = {
        "all": len(all_invites),
        "pending": 0,
        "accepted": 0,
        "declined": 0,
        "cancelled": 0,
        "expired": 0,
    }
    for inv in all_invites:
        if inv.status in counts:
            counts[inv.status] += 1

    filtered = [inv for inv in all_invites if status_filter is None or inv.status == status_filter]
    filtered.sort(key=lambda item: _as_utc(item.created_at), reverse=True)
    return InvitationListResponse(items=_serialize_invitations(db, filtered), counts=counts)


def list_project_invitations(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> InvitationListResponse:
    """List invitations sent by a project owner."""
    project = require_project_owner(project_id, db, owner)
    expire_stale_invitations(db)

    all_invites = db.scalars(select(Invitation).where(Invitation.project_id == project.id)).all()
    counts = {
        "all": len(all_invites),
        "pending": 0,
        "accepted": 0,
        "declined": 0,
        "cancelled": 0,
        "expired": 0,
    }
    for inv in all_invites:
        if inv.status in counts:
            counts[inv.status] += 1

    sorted_invites = sorted(all_invites, key=lambda item: _as_utc(item.created_at), reverse=True)
    return InvitationListResponse(
        items=_serialize_invitations(db, sorted_invites),
        counts=counts,
    )


def accept_invitation(
    db: DbSession,
    *,
    invitation_id: uuid.UUID,
    invitee: User,
) -> InvitationItemResponse:
    """Atomically accept a pending invitation using the same role slot lock as applications."""
    _require_verified(invitee)
    initial = db.scalar(select(Invitation).where(Invitation.id == invitation_id))
    if initial is None or initial.invitee_id != invitee.id:
        raise AppError(status_code=404, code="not_found", message="Invitation not found.")

    with _get_role_lock(initial.role_id):
        inv = db.scalar(select(Invitation).where(Invitation.id == invitation_id))
        if inv is None or inv.invitee_id != invitee.id:
            raise AppError(status_code=404, code="not_found", message="Invitation not found.")

        now = _utcnow()
        if inv.status == "pending" and _as_utc(inv.expires_at) <= now:
            inv.status = "expired"
            inv.responded_at = now
            db.commit()
            raise AppError(
                status_code=409,
                code="invitation_expired",
                message="This invitation has expired.",
            )

        if inv.status != "pending":
            raise AppError(
                status_code=409,
                code="invalid_state_transition",
                message="Only pending invitations can be accepted.",
            )

        project = db.scalar(
            select(Project).where(Project.id == inv.project_id, Project.deleted_at.is_(None))
        )
        if project is None:
            raise AppError(status_code=404, code="not_found", message="Project not found.")

        role = _select_role_locked(db, inv.role_id)
        if role is None:
            raise AppError(status_code=404, code="not_found", message="Project role not found.")

        _accept_candidate_into_role(
            db,
            project=project,
            role=role,
            candidate_id=invitee.id,
            actor_id=invitee.id,
            now=now,
            via="invitation accepted",
        )

        # Cleanly withdraw any pending application the invitee had for the exact same role.
        same_role_apps = db.scalars(
            select(Application).where(
                Application.role_id == role.id,
                Application.applicant_id == invitee.id,
                Application.status == "pending",
            )
        ).all()
        for app in same_role_apps:
            app.status = "withdrawn"
            app.decided_by = invitee.id
            app.decided_at = now
            app.decision_note = "Joined role via direct invitation."
            app.updated_at = now

        inv.status = "accepted"
        inv.responded_at = now

        invitee_prof = db.scalar(select(Profile).where(Profile.user_id == invitee.id))
        invitee_name = invitee_prof.full_name if invitee_prof else "A creator"
        _add_notification(
            db,
            user_id=inv.invited_by,
            notif_type="invitation.accepted",
            title=f"{invitee_name} accepted your invitation!",
            body=f'{invitee_name} joined "{project.title}" as {role.title}.',
            link=f"/projects/{project.id}/manage",
            data={"project_id": str(project.id), "role_id": str(role.id)},
        )
        db.commit()

    return _serialize_invitations(db, [inv])[0]


def decline_invitation(
    db: DbSession,
    *,
    invitation_id: uuid.UUID,
    invitee: User,
) -> InvitationItemResponse:
    """Decline a pending invitation and notify the sender."""
    inv = db.scalar(select(Invitation).where(Invitation.id == invitation_id))
    if inv is None or inv.invitee_id != invitee.id:
        raise AppError(status_code=404, code="not_found", message="Invitation not found.")

    now = _utcnow()
    if inv.status == "pending" and _as_utc(inv.expires_at) <= now:
        inv.status = "expired"
        inv.responded_at = now
        db.commit()
        raise AppError(
            status_code=409,
            code="invitation_expired",
            message="This invitation has expired.",
        )

    if inv.status != "pending":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only pending invitations can be declined.",
        )

    project = db.scalar(select(Project).where(Project.id == inv.project_id))
    invitee_prof = db.scalar(select(Profile).where(Profile.user_id == invitee.id))
    invitee_name = invitee_prof.full_name if invitee_prof else "The creator"

    inv.status = "declined"
    inv.responded_at = now

    if project is not None:
        _add_notification(
            db,
            user_id=inv.invited_by,
            notif_type="invitation.declined",
            title=f'Invitation declined on "{project.title}"',
            body=f"{invitee_name} declined your invitation to join.",
            link=f"/projects/{project.id}/manage",
            data={"project_id": str(project.id)},
        )
    db.commit()
    return _serialize_invitations(db, [inv])[0]


def cancel_invitation(
    db: DbSession,
    *,
    invitation_id: uuid.UUID,
    owner: User,
) -> InvitationItemResponse:
    """Cancel a pending invitation sent by the project owner."""
    inv = db.scalar(select(Invitation).where(Invitation.id == invitation_id))
    if inv is None:
        raise AppError(status_code=404, code="not_found", message="Invitation not found.")

    project = require_project_owner(inv.project_id, db, owner)
    if inv.status != "pending":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only pending invitations can be cancelled.",
        )

    now = _utcnow()
    inv.status = "cancelled"
    inv.responded_at = now

    _add_notification(
        db,
        user_id=inv.invitee_id,
        notif_type="invitation.cancelled",
        title=f'Invitation withdrawn for "{project.title}"',
        body="The project owner cancelled this invitation.",
        link="/invitations",
        data={"project_id": str(project.id)},
    )
    db.commit()
    return _serialize_invitations(db, [inv])[0]


def list_invitable_projects(db: DbSession, *, owner: User) -> list[InvitableProjectOption]:
    """Return owner's open projects paired with open unfilled roles for invite pickers."""
    projects = db.scalars(
        select(Project).where(
            Project.owner_id == owner.id,
            Project.status == "open",
            Project.deleted_at.is_(None),
        )
    ).all()
    if not projects:
        return []

    proj_ids = {p.id for p in projects}
    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id.in_(proj_ids))).all()

    roles_by_project: dict[uuid.UUID, list[InvitableRoleOption]] = {}
    for role in roles:
        if role.is_open and role.filled_count < role.slots:
            roles_by_project.setdefault(role.project_id, []).append(
                InvitableRoleOption(
                    role_id=role.id,
                    title=role.title,
                    slots=role.slots,
                    filled_count=role.filled_count,
                )
            )

    options: list[InvitableProjectOption] = []
    for project in sorted(projects, key=lambda p: p.title.lower()):
        open_roles = roles_by_project.get(project.id, [])
        if open_roles:
            open_roles.sort(key=lambda r: r.title.lower())
            options.append(
                InvitableProjectOption(
                    project_id=project.id,
                    title=project.title,
                    slug=project.slug,
                    roles=open_roles,
                )
            )
    return options


def list_project_members(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User | None,
) -> ProjectMembersListResponse:
    """List active collaborators on a viewable project with task load info."""
    project = get_viewable_project(project_id, db, viewer)
    memberships = db.scalars(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.left_at.is_(None),
        )
    ).all()

    user_ids = {m.user_id for m in memberships}
    profiles = (
        db.scalars(select(Profile).where(Profile.user_id.in_(user_ids))).all() if user_ids else []
    )
    profiles_by_user = {p.user_id: p for p in profiles}

    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    role_title_by_id = {r.id: r.title for r in roles}

    open_tasks = db.scalars(select(Task).where(Task.project_id == project.id)).all()
    open_tasks_by_user: dict[uuid.UUID, int] = {}
    for task in open_tasks:
        if task.status != "done" and task.assignee_id is not None:
            open_tasks_by_user[task.assignee_id] = open_tasks_by_user.get(task.assignee_id, 0) + 1

    viewer_is_owner = viewer is not None and project.owner_id == viewer.id
    viewer_is_member = viewer is not None and (
        viewer_is_owner or any(m.user_id == viewer.id for m in memberships)
    )

    items: list[ProjectMemberDetailResponse] = []
    for m in memberships:
        prof = profiles_by_user.get(m.user_id)
        role_title = (
            "Owner"
            if m.is_owner
            else (role_title_by_id.get(m.role_id) if m.role_id else "Collaborator")
        )
        items.append(
            ProjectMemberDetailResponse(
                id=m.id,
                user_id=m.user_id,
                username=prof.username if prof else f"user_{m.user_id.hex[:8]}",
                full_name=prof.full_name if prof else "Member",
                headline=prof.headline if prof else None,
                avatar_url=prof.avatar_url if prof else None,
                role_id=m.role_id,
                role_title=role_title,
                is_owner=m.is_owner,
                joined_at=m.joined_at,
                open_tasks_count=open_tasks_by_user.get(m.user_id, 0),
            )
        )
    items.sort(key=lambda item: (not item.is_owner, _as_utc(item.joined_at)))

    return ProjectMembersListResponse(
        project_id=project.id,
        project_title=project.title,
        project_slug=project.slug,
        project_status=project.status,
        viewer_is_owner=viewer_is_owner,
        viewer_is_member=viewer_is_member,
        members=items,
    )


def _depart_member(
    db: DbSession,
    *,
    project: Project,
    membership: Membership,
    actor: User,
    reason: str | None,
    event_type: str,
    now: datetime,
) -> None:
    """Shared cleanup when a member is removed or leaves voluntarily."""
    membership.left_at = now
    if reason is not None:
        membership.removal_reason = reason

    tasks = db.scalars(
        select(Task).where(
            Task.project_id == project.id,
            Task.assignee_id == membership.user_id,
        )
    ).all()
    for task in tasks:
        if task.status != "done":
            task.assignee_id = None

    if membership.role_id is not None:
        with _get_role_lock(membership.role_id):
            role = _select_role_locked(db, membership.role_id)
            if role is not None and role.filled_count > 0:
                role.filled_count -= 1
                if project.status == "open" and role.filled_count < role.slots:
                    role.is_open = True

    target_prof = db.scalar(select(Profile).where(Profile.user_id == membership.user_id))
    target_name = target_prof.full_name if target_prof else "Member"
    summary = (
        f'{target_name} was removed from "{project.title}".'
        if event_type == "member.removed"
        else f'{target_name} left "{project.title}".'
    )
    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=actor.id,
            type=event_type,
            target_type="user",
            target_id=membership.user_id,
            summary=summary,
        )
    )


def remove_project_member(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    owner: User,
    payload: MemberRemoveRequest,
) -> ProjectMembersListResponse:
    """Remove an active non-owner member with required reason, task unassignment, & slot release."""
    project = require_project_owner(project_id, db, owner)
    if user_id == project.owner_id:
        raise AppError(
            status_code=409,
            code="cannot_remove_owner",
            message="Project owner cannot be removed. Transfer ownership first.",
        )

    membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == user_id,
            Membership.left_at.is_(None),
        )
    )
    if membership is None:
        raise AppError(status_code=404, code="not_found", message="Active member not found.")

    now = _utcnow()
    _depart_member(
        db,
        project=project,
        membership=membership,
        actor=owner,
        reason=payload.reason,
        event_type="member.removed",
        now=now,
    )

    _add_notification(
        db,
        user_id=user_id,
        notif_type="membership.removed",
        title=f'Removed from "{project.title}"',
        body=f"Reason: {payload.reason}",
        link=f"/projects/{project.slug}",
        data={"project_id": str(project.id)},
    )
    db.commit()
    return list_project_members(db, project_id=project.id, viewer=owner)


def leave_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    member: User,
) -> ProjectMembersListResponse:
    """Allow any non-owner active member to leave voluntarily, reopening their role if open."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.owner_id == member.id:
        raise AppError(
            status_code=409,
            code="owner_cannot_leave",
            message="Project owner cannot leave without transferring ownership first.",
        )

    membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == member.id,
            Membership.left_at.is_(None),
        )
    )
    if membership is None:
        raise AppError(
            status_code=404,
            code="not_found",
            message="You are not an active member of this project.",
        )

    now = _utcnow()
    _depart_member(
        db,
        project=project,
        membership=membership,
        actor=member,
        reason=None,
        event_type="member.left",
        now=now,
    )

    member_prof = db.scalar(select(Profile).where(Profile.user_id == member.id))
    member_name = member_prof.full_name if member_prof else "A team member"
    _add_notification(
        db,
        user_id=project.owner_id,
        notif_type="membership.left",
        title=f'{member_name} left "{project.title}"',
        body=f"{member_name} left the project team; open tasks were unassigned.",
        link=f"/projects/{project.id}/manage",
        data={"project_id": str(project.id)},
    )
    db.commit()
    return list_project_members(db, project_id=project.id, viewer=member)


def transfer_ownership(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: OwnershipTransferRequest,
) -> ProjectMembersListResponse:
    """Confirm password and transfer project ownership atomically to an active team member."""
    project = require_project_owner(project_id, db, owner)

    if payload.new_owner_id == owner.id:
        raise AppError(
            status_code=409,
            code="invalid_transfer_target",
            message="You already own this project.",
        )

    if not owner.password_hash:
        raise AppError(
            status_code=403,
            code="password_not_configured",
            message="Password confirmation failed.",
        )

    is_valid, _needs_rehash = verify_password(payload.current_password, owner.password_hash)
    if not is_valid:
        raise AppError(
            status_code=403,
            code="invalid_password",
            message="Current password confirmation failed.",
        )

    target_membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == payload.new_owner_id,
            Membership.left_at.is_(None),
        )
    )
    if target_membership is None:
        raise AppError(
            status_code=409,
            code="target_not_member",
            message="Ownership can only be transferred to an active team member.",
        )

    old_owner_membership = db.scalar(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.user_id == owner.id,
            Membership.left_at.is_(None),
        )
    )
    if old_owner_membership is not None:
        old_owner_membership.is_owner = False

    target_membership.is_owner = True
    project.owner_id = payload.new_owner_id

    target_prof = db.scalar(select(Profile).where(Profile.user_id == payload.new_owner_id))
    target_name = target_prof.full_name if target_prof else "New owner"
    owner_prof = db.scalar(select(Profile).where(Profile.user_id == owner.id))
    owner_name = owner_prof.full_name if owner_prof else "The previous owner"

    db.add(
        AuditLog(
            id=uuid.uuid4(),
            actor_id=owner.id,
            action="project.ownership_transferred",
            target_type="project",
            target_id=str(project.id),
            metadata_json={
                "previous_owner_id": str(owner.id),
                "new_owner_id": str(payload.new_owner_id),
            },
        )
    )
    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.ownership_transferred",
            target_type="project",
            target_id=project.id,
            summary=f"{owner_name} transferred project ownership to {target_name}.",
        )
    )
    _add_notification(
        db,
        user_id=payload.new_owner_id,
        notif_type="project.ownership_transferred",
        title=f'You are now the owner of "{project.title}"',
        body=f"{owner_name} transferred ownership of this project to you.",
        link=f"/projects/{project.id}/manage",
        data={"project_id": str(project.id)},
    )
    db.commit()
    return list_project_members(db, project_id=project.id, viewer=owner)
