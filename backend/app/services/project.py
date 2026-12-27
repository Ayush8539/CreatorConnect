from __future__ import annotations

import re
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Final

from fastapi import BackgroundTasks
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session as DbSession

from app.core.config import get_settings
from app.core.dependencies import require_project_owner
from app.core.errors import AppError, ErrorDetail
from app.jobs.runner import enqueue_interaction_event
from app.models.collaboration import ActivityEvent, Task
from app.models.identity import User
from app.models.profile import Profile, Skill
from app.models.project import Bookmark, Project, ProjectRole, RoleSkill
from app.models.recruitment import Application, Membership
from app.schemas.project import (
    ActivityEventSummary,
    MyProjectsResponse,
    ProjectBriefCard,
    ProjectCompleteRequest,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectMemberSummary,
    ProjectOwnerCard,
    ProjectOwnerDashboardResponse,
    ProjectRoleResponse,
    ProjectStartWorkRequest,
    ProjectUpdateRequest,
    RoleCreateRequest,
    RoleSkillInput,
    RoleSkillResponse,
    RoleUpdateRequest,
)
from app.services.notifications import dispatch_notification

MAX_ROLES_PER_PROJECT: Final[int] = 8
_SLUG_STRIP_RE = re.compile(r"[^a-z0-9]+")


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _slugify_title(title: str) -> str:
    slug = _SLUG_STRIP_RE.sub("-", title.strip().lower()).strip("-")
    return slug[:110] or "project"


def _generate_unique_slug(
    db: DbSession,
    title: str,
    *,
    exclude_project_id: uuid.UUID | None = None,
) -> str:
    base = _slugify_title(title)
    candidate = base
    for attempt in range(25):
        stmt = select(Project.id).where(func.lower(Project.slug) == candidate.lower())
        existing_id = db.scalar(stmt)
        if existing_id is None or existing_id == exclude_project_id:
            return candidate
        candidate = f"{base}-{attempt + 2}"
    return f"{base}-{uuid.uuid4().hex[:8]}"


def _validate_skill_assignments(
    db: DbSession,
    skill_inputs: list[RoleSkillInput],
) -> dict[uuid.UUID, Skill]:
    active_skills = {
        s.id: s for s in db.scalars(select(Skill).where(Skill.is_active.is_(True))).all()
    }
    seen: set[uuid.UUID] = set()
    for item in skill_inputs:
        if item.skill_id in seen:
            raise AppError(
                status_code=422,
                code="duplicate_role_skill",
                message="A skill cannot be listed twice on the same role.",
            )
        if item.skill_id not in active_skills:
            raise AppError(
                status_code=422,
                code="invalid_skill",
                message="Selected skill does not exist in the curated catalog.",
            )
        seen.add(item.skill_id)
    return active_skills


def _persist_role_skills(
    db: DbSession,
    *,
    role_id: uuid.UUID,
    skills: list[RoleSkillInput],
) -> None:
    _validate_skill_assignments(db, skills)
    db.execute(delete(RoleSkill).where(RoleSkill.role_id == role_id))
    for item in skills:
        db.add(
            RoleSkill(
                id=uuid.uuid4(),
                role_id=role_id,
                skill_id=item.skill_id,
                importance=item.importance,
            )
        )


def _evaluate_publish_readiness(
    db: DbSession,
    *,
    project: Project,
    roles: Sequence[ProjectRole],
) -> list[str]:
    missing: list[str] = []
    if len(project.title.strip()) < 5 or len(project.title.strip()) > 100:
        missing.append("Title must be between 5 and 100 characters.")
    if len(project.summary.strip()) < 20 or len(project.summary.strip()) > 200:
        missing.append("One-line summary must be between 20 and 200 characters.")
    if len(project.description.strip()) < 100:
        missing.append("Project description must be at least 100 characters.")
    if len(project.description) > 8000:
        missing.append("Project description cannot exceed 8000 characters.")
    if not roles:
        missing.append("Add at least 1 collaborator role before publishing.")
    if len(roles) > MAX_ROLES_PER_PROJECT:
        missing.append(f"Projects can have at most {MAX_ROLES_PER_PROJECT} roles.")

    role_skills = db.scalars(select(RoleSkill)).all()
    required_counts: dict[uuid.UUID, int] = {}
    for rs in role_skills:
        if rs.importance == "required":
            required_counts[rs.role_id] = required_counts.get(rs.role_id, 0) + 1

    for role in roles:
        if required_counts.get(role.id, 0) < 1:
            missing.append(f'Role "{role.title}" needs at least 1 required skill.')

    return missing


def _count_non_owner_members(db: DbSession, project_id: uuid.UUID) -> int:
    memberships = db.scalars(
        select(Membership).where(
            Membership.project_id == project_id,
            Membership.is_owner.is_(False),
            Membership.left_at.is_(None),
        )
    ).all()
    return len(memberships)


def _notify_applicants(
    db: DbSession,
    *,
    project: Project,
    applicant_ids: set[uuid.UUID],
    notif_type: str,
    title: str,
    body: str,
    link: str | None = None,
) -> None:
    resolved_settings = get_settings()
    for uid in applicant_ids:
        dispatch_notification(
            db,
            user_id=uid,
            notif_type=notif_type,
            title=title,
            body=body,
            link=link or f"/projects/{project.slug}",
            data={"project_id": str(project.id)},
            settings=resolved_settings,
        )


def _auto_reject_pending_for_role(
    db: DbSession,
    *,
    project: Project,
    role: ProjectRole,
    actor_id: uuid.UUID,
    decision_note: str,
    notif_title: str,
    notif_body: str,
) -> None:
    now = _utcnow()
    pending_apps = db.scalars(
        select(Application).where(
            Application.role_id == role.id,
            Application.status == "pending",
        )
    ).all()
    affected_applicants: set[uuid.UUID] = set()
    for app in pending_apps:
        app.status = "rejected"
        app.decided_by = actor_id
        app.decided_at = now
        app.decision_note = decision_note
        affected_applicants.add(app.applicant_id)

    if affected_applicants:
        _notify_applicants(
            db,
            project=project,
            applicant_ids=affected_applicants,
            notif_type="application.auto_rejected",
            title=notif_title,
            body=notif_body,
            link="/applications",
        )


def _notify_project_applicants_of_edit(
    db: DbSession,
    *,
    project: Project,
    summary: str,
) -> None:
    if project.status not in {"open", "in_progress"}:
        return
    apps = db.scalars(
        select(Application).where(
            Application.project_id == project.id,
            Application.status == "pending",
        )
    ).all()
    recipient_ids = {app.applicant_id for app in apps if app.applicant_id != project.owner_id}
    if recipient_ids:
        _notify_applicants(
            db,
            project=project,
            applicant_ids=recipient_ids,
            notif_type="project.updated",
            title=f'Update on "{project.title}"',
            body=summary,
        )


def _serialize_project_detail(
    db: DbSession,
    *,
    project: Project,
    viewer: User | None,
) -> ProjectDetailResponse:
    roles = db.scalars(
        select(ProjectRole)
        .where(ProjectRole.project_id == project.id)
        .order_by(ProjectRole.created_at.asc(), ProjectRole.id.asc())
    ).all()
    all_skills = {s.id: s for s in db.scalars(select(Skill)).all()}
    all_role_skills = db.scalars(select(RoleSkill)).all()
    role_skills_map: dict[uuid.UUID, list[RoleSkillResponse]] = {}
    for rs in all_role_skills:
        skill = all_skills.get(rs.skill_id)
        if skill is None:
            continue
        role_skills_map.setdefault(rs.role_id, []).append(
            RoleSkillResponse(
                id=rs.id,
                skill_id=skill.id,
                name=skill.name,
                slug=skill.slug,
                category=skill.category,
                importance=rs.importance,
            )
        )

    memberships = db.scalars(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.left_at.is_(None),
        )
    ).all()
    profiles_by_user = {p.user_id: p for p in db.scalars(select(Profile)).all()}
    role_title_by_id = {r.id: r.title for r in roles}

    owner_prof = profiles_by_user.get(project.owner_id)
    owner_card = ProjectOwnerCard(
        user_id=project.owner_id,
        username=owner_prof.username if owner_prof else f"user_{project.owner_id.hex[:8]}",
        full_name=owner_prof.full_name if owner_prof else "Creator",
        headline=owner_prof.headline if owner_prof else None,
        avatar_url=owner_prof.avatar_url if owner_prof else None,
    )

    member_items: list[ProjectMemberSummary] = []
    viewer_is_member = False
    for m in memberships:
        if viewer and m.user_id == viewer.id:
            viewer_is_member = True
        prof = profiles_by_user.get(m.user_id)
        member_items.append(
            ProjectMemberSummary(
                user_id=m.user_id,
                username=prof.username if prof else f"user_{m.user_id.hex[:8]}",
                full_name=prof.full_name if prof else "Member",
                avatar_url=prof.avatar_url if prof else None,
                role_title="Owner"
                if m.is_owner
                else role_title_by_id.get(m.role_id or uuid.UUID(int=0)),
                is_owner=m.is_owner,
                joined_at=m.joined_at,
            )
        )
    member_items.sort(key=lambda item: (not item.is_owner, item.joined_at))

    viewer_apps_by_role: dict[uuid.UUID, str] = {}
    if viewer is not None:
        v_apps = db.scalars(
            select(Application).where(
                Application.project_id == project.id,
                Application.applicant_id == viewer.id,
            )
        ).all()
        for app in v_apps:
            viewer_apps_by_role[app.role_id] = app.status

    serialized_roles: list[ProjectRoleResponse] = []
    for role in roles:
        r_skills = role_skills_map.get(role.id, [])
        r_skills.sort(key=lambda item: (item.importance != "required", item.name.lower()))

        disabled_reason: str | None = None
        if viewer is None:
            disabled_reason = "Sign in to apply"
        elif project.owner_id == viewer.id:
            disabled_reason = "Your own project"
        elif viewer.email_verified_at is None:
            disabled_reason = "Verify your email to apply"
        elif viewer_is_member:
            disabled_reason = "Already on the team"
        elif role.id in viewer_apps_by_role and viewer_apps_by_role[role.id] != "withdrawn":
            disabled_reason = (
                "Already applied"
                if viewer_apps_by_role[role.id] == "pending"
                else f"Application {viewer_apps_by_role[role.id]}"
            )
        elif project.status != "open":
            disabled_reason = "Recruiting closed"
        elif not role.is_open:
            disabled_reason = "Role recruiting closed"
        elif role.filled_count >= role.slots:
            disabled_reason = "Role filled"

        serialized_roles.append(
            ProjectRoleResponse(
                id=role.id,
                project_id=project.id,
                title=role.title,
                description=role.description,
                slots=role.slots,
                filled_count=role.filled_count,
                experience_level=role.experience_level,
                is_open=role.is_open,
                skills=r_skills,
                apply_eligible=(disabled_reason is None),
                apply_disabled_reason=disabled_reason,
            )
        )

    is_owner = viewer is not None and project.owner_id == viewer.id
    missing_items = _evaluate_publish_readiness(db, project=project, roles=roles)
    is_bookmarked = False
    if viewer is not None:
        is_bookmarked = (
            db.scalar(
                select(Bookmark.id).where(
                    Bookmark.user_id == viewer.id,
                    Bookmark.project_id == project.id,
                )
            )
            is not None
        )

    apps_summary: dict[str, int] | None = None
    if is_owner:
        counts = {"pending": 0, "accepted": 0, "rejected": 0, "withdrawn": 0}
        proj_apps = db.scalars(
            select(Application).where(Application.project_id == project.id)
        ).all()
        for app in proj_apps:
            if app.status in counts:
                counts[app.status] += 1
        apps_summary = counts

    other_projects = db.scalars(
        select(Project).where(
            Project.owner_id == project.owner_id,
            Project.deleted_at.is_(None),
            Project.status != "draft",
        )
    ).all()
    all_roles = db.scalars(select(ProjectRole)).all()
    roles_by_project: dict[uuid.UUID, list[ProjectRole]] = {}
    for r in all_roles:
        roles_by_project.setdefault(r.project_id, []).append(r)

    more_cards: list[ProjectBriefCard] = []
    for other in other_projects:
        if other.id == project.id or other.status == "archived":
            continue
        o_roles = roles_by_project.get(other.id, [])
        more_cards.append(
            ProjectBriefCard(
                id=other.id,
                title=other.title,
                slug=other.slug,
                summary=other.summary,
                category=other.category,
                stage=other.stage,
                status=other.status,
                cover_image_url=other.cover_image_url,
                open_roles_count=sum(1 for r in o_roles if r.is_open and r.filled_count < r.slots),
                total_roles_count=len(o_roles),
                weekly_commitment_hours=other.weekly_commitment_hours,
                is_remote=other.is_remote,
                created_at=other.created_at,
                published_at=other.published_at,
            )
        )
        if len(more_cards) >= 3:
            break

    return ProjectDetailResponse(
        id=project.id,
        slug=project.slug,
        title=project.title,
        summary=project.summary,
        description=project.description,
        category=project.category,
        stage=project.stage,
        status=project.status,
        is_remote=project.is_remote,
        location=project.location,
        expected_duration=project.expected_duration,
        weekly_commitment_hours=project.weekly_commitment_hours,
        cover_image_url=project.cover_image_url,
        repository_url=project.repository_url,
        website_url=project.website_url,
        tags=list(project.tags or []),
        published_at=project.published_at,
        completed_at=project.completed_at,
        created_at=project.created_at,
        updated_at=project.updated_at,
        is_owner=is_owner,
        can_edit=is_owner and project.status != "completed",
        can_publish=(is_owner and project.status == "draft" and len(missing_items) == 0),
        is_bookmarked=is_bookmarked,
        publish_missing_items=missing_items if is_owner else [],
        owner=owner_card,
        roles=serialized_roles,
        members=member_items,
        more_from_owner=more_cards,
        applications_by_status=apps_summary,
    )


def _record_project_view(
    db: DbSession,
    *,
    project: Project,
    viewer: User | None,
    client_ip: str,
    background_tasks: BackgroundTasks | None = None,
) -> None:
    if project.status == "draft":
        return

    viewer_key = f"user:{viewer.id}" if viewer else f"ip:{client_ip}"
    enqueue_interaction_event(
        user_id=viewer.id if viewer else None,
        event_type="project_view",
        target_type="project",
        target_id=project.id,
        metadata={"slug": project.slug},
        dedup_key=viewer_key,
        background_tasks=background_tasks,
        db=db,
    )


def create_project_draft(
    db: DbSession,
    *,
    owner: User,
    payload: ProjectCreateRequest,
) -> ProjectDetailResponse:
    """Create a new project draft alongside owner membership and optional initial roles."""
    now = _utcnow()
    slug = _generate_unique_slug(db, payload.title)
    project = Project(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title=payload.title,
        slug=slug,
        summary=payload.summary,
        description=payload.description,
        category=payload.category,
        stage=payload.stage,
        status="draft",
        is_remote=payload.is_remote,
        location=payload.location,
        expected_duration=payload.expected_duration,
        weekly_commitment_hours=payload.weekly_commitment_hours,
        cover_image_url=payload.cover_image_url,
        repository_url=payload.repository_url,
        website_url=payload.website_url,
        tags=list(payload.tags),
        published_at=None,
        completed_at=None,
        deleted_at=None,
    )
    db.add(project)
    db.flush()

    db.add(
        Membership(
            id=uuid.uuid4(),
            project_id=project.id,
            user_id=owner.id,
            role_id=None,
            is_owner=True,
            joined_at=now,
        )
    )

    for role_input in payload.roles:
        role = ProjectRole(
            id=uuid.uuid4(),
            project_id=project.id,
            title=role_input.title,
            description=role_input.description,
            slots=role_input.slots,
            filled_count=0,
            experience_level=role_input.experience_level,
            is_open=True,
        )
        db.add(role)
        db.flush()
        if role_input.skills:
            _persist_role_skills(db, role_id=role.id, skills=role_input.skills)

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.created",
            target_type="project",
            target_id=project.id,
            summary=f'Created draft "{project.title}".',
        )
    )
    db.commit()
    db.refresh(project)
    return _serialize_project_detail(db, project=project, viewer=owner)


def update_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: ProjectUpdateRequest,
) -> ProjectDetailResponse:
    """Update draft or published project details honoring Phase 6 post-publish rules."""
    project = require_project_owner(project_id, db, owner)
    if project.status == "completed":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Completed projects cannot be edited.",
        )

    title_changed = payload.title is not None and payload.title != project.title
    if payload.title is not None:
        project.title = payload.title
        if project.status == "draft":
            project.slug = _generate_unique_slug(db, payload.title, exclude_project_id=project.id)
    if payload.summary is not None:
        project.summary = payload.summary
    if payload.category is not None:
        project.category = payload.category
    if payload.stage is not None:
        project.stage = payload.stage
    if payload.description is not None:
        project.description = payload.description
    if payload.tags is not None:
        project.tags = list(payload.tags)
    if "cover_image_url" in payload.model_fields_set:
        project.cover_image_url = payload.cover_image_url
    if payload.is_remote is not None:
        project.is_remote = payload.is_remote
    if "location" in payload.model_fields_set:
        project.location = payload.location
    if "expected_duration" in payload.model_fields_set:
        project.expected_duration = payload.expected_duration
    if "weekly_commitment_hours" in payload.model_fields_set:
        project.weekly_commitment_hours = payload.weekly_commitment_hours
    if "repository_url" in payload.model_fields_set:
        project.repository_url = payload.repository_url
    if "website_url" in payload.model_fields_set:
        project.website_url = payload.website_url

    if title_changed:
        _notify_project_applicants_of_edit(
            db,
            project=project,
            summary=f'Project title was updated to "{project.title}".',
        )

    db.commit()
    db.refresh(project)
    return _serialize_project_detail(db, project=project, viewer=owner)


def add_project_role(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: RoleCreateRequest,
) -> ProjectDetailResponse:
    """Add a collaborator role (up to 8 per project)."""
    project = require_project_owner(project_id, db, owner)
    if project.status in {"completed", "archived"}:
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Cannot add roles to a completed or archived project.",
        )

    existing_roles = db.scalars(
        select(ProjectRole).where(ProjectRole.project_id == project.id)
    ).all()
    if len(existing_roles) >= MAX_ROLES_PER_PROJECT:
        raise AppError(
            status_code=409,
            code="role_limit_reached",
            message=f"Projects can define up to {MAX_ROLES_PER_PROJECT} roles.",
        )

    if project.status in {"open", "in_progress"}:
        required_count = sum(1 for item in payload.skills if item.importance == "required")
        if required_count < 1:
            raise AppError(
                status_code=422,
                code="missing_required_skill",
                message="Published project roles require at least 1 required skill.",
            )

    role = ProjectRole(
        id=uuid.uuid4(),
        project_id=project.id,
        title=payload.title,
        description=payload.description,
        slots=payload.slots,
        filled_count=0,
        experience_level=payload.experience_level,
        is_open=True,
    )
    db.add(role)
    db.flush()
    if payload.skills:
        _persist_role_skills(db, role_id=role.id, skills=payload.skills)

    _notify_project_applicants_of_edit(
        db,
        project=project,
        summary=f'New collaborator role added: "{role.title}".',
    )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def update_project_role(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    owner: User,
    payload: RoleUpdateRequest,
) -> ProjectDetailResponse:
    """Update a role enforcing filled-count floor constraints and notifying applicants."""
    project = require_project_owner(project_id, db, owner)
    if project.status == "completed":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Roles on completed projects are locked.",
        )

    role = db.scalar(
        select(ProjectRole).where(ProjectRole.id == role_id, ProjectRole.project_id == project.id)
    )
    if role is None:
        raise AppError(status_code=404, code="not_found", message="Project role not found.")

    if payload.slots < role.filled_count:
        raise AppError(
            status_code=409,
            code="role_slots_below_filled",
            message=(
                f"Cannot reduce slots to {payload.slots}; "
                f"{role.filled_count} collaborator slot(s) are already filled."
            ),
        )

    if payload.skills is not None and project.status in {"open", "in_progress"}:
        required_count = sum(1 for item in payload.skills if item.importance == "required")
        if required_count < 1:
            raise AppError(
                status_code=422,
                code="missing_required_skill",
                message="Published project roles require at least 1 required skill.",
            )

    material_changed = payload.title != role.title or payload.slots != role.slots
    role.title = payload.title
    role.description = payload.description
    role.slots = payload.slots
    role.experience_level = payload.experience_level
    if payload.is_open is not None:
        if payload.is_open and role.filled_count >= role.slots:
            raise AppError(
                status_code=409,
                code="role_already_full",
                message="Increase role slots before reopening a filled role.",
            )
        role.is_open = payload.is_open
    elif role.filled_count >= role.slots:
        role.is_open = False

    if payload.skills is not None:
        _persist_role_skills(db, role_id=role.id, skills=payload.skills)
        material_changed = True

    if material_changed:
        _notify_project_applicants_of_edit(
            db,
            project=project,
            summary=f'Role "{role.title}" details or requirements were updated.',
        )

    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def replace_role_skills(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    owner: User,
    skills: list[RoleSkillInput],
) -> ProjectDetailResponse:
    """Set required and nice-to-have skills for an existing role."""
    project = require_project_owner(project_id, db, owner)
    if project.status == "completed":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Completed projects cannot modify role skills.",
        )

    role = db.scalar(
        select(ProjectRole).where(ProjectRole.id == role_id, ProjectRole.project_id == project.id)
    )
    if role is None:
        raise AppError(status_code=404, code="not_found", message="Project role not found.")

    if (
        project.status in {"open", "in_progress"}
        and sum(1 for item in skills if item.importance == "required") < 1
    ):
        raise AppError(
            status_code=422,
            code="missing_required_skill",
            message="Published project roles require at least 1 required skill.",
        )

    _persist_role_skills(db, role_id=role.id, skills=skills)
    _notify_project_applicants_of_edit(
        db,
        project=project,
        summary=f'Skill requirements updated on role "{role.title}".',
    )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def toggle_role_recruiting(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    owner: User,
    is_open: bool,
) -> ProjectDetailResponse:
    """Close or reopen recruiting on an individual role."""
    project = require_project_owner(project_id, db, owner)
    if project.status in {"completed", "archived"}:
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Cannot change role recruiting status on completed or archived projects.",
        )

    role = db.scalar(
        select(ProjectRole).where(ProjectRole.id == role_id, ProjectRole.project_id == project.id)
    )
    if role is None:
        raise AppError(status_code=404, code="not_found", message="Project role not found.")

    if is_open and role.filled_count >= role.slots:
        raise AppError(
            status_code=409,
            code="role_already_full",
            message="Cannot reopen a role whose slots are already filled.",
        )

    role.is_open = is_open
    if not is_open:
        _auto_reject_pending_for_role(
            db,
            project=project,
            role=role,
            actor_id=owner.id,
            decision_note="This role was closed by the project owner.",
            notif_title=f'Role closed on "{project.title}"',
            notif_body=f'The "{role.title}" role is no longer recruiting.',
        )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def delete_project_role(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    owner: User,
) -> ProjectDetailResponse:
    """Delete an unfilled role, notifying any pending applicants cleanly."""
    project = require_project_owner(project_id, db, owner)
    if project.status == "completed":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Roles on completed projects cannot be deleted.",
        )

    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    role = next((r for r in roles if r.id == role_id), None)
    if role is None:
        raise AppError(status_code=404, code="not_found", message="Project role not found.")

    role_members = db.scalars(
        select(Membership).where(
            Membership.role_id == role.id,
            Membership.is_owner.is_(False),
            Membership.left_at.is_(None),
        )
    ).all()
    if role.filled_count > 0 or len(role_members) > 0:
        raise AppError(
            status_code=409,
            code="role_has_members",
            message="Roles with accepted members cannot be deleted. Close recruiting instead.",
        )

    if project.status in {"open", "in_progress"} and len(roles) <= 1:
        raise AppError(
            status_code=409,
            code="minimum_role_required",
            message="Active projects must retain at least 1 role.",
        )

    now = _utcnow()
    pending_apps = db.scalars(
        select(Application).where(
            Application.role_id == role.id,
            Application.status == "pending",
        )
    ).all()
    affected_applicants: set[uuid.UUID] = set()
    for app in pending_apps:
        app.status = "rejected"
        app.decided_by = owner.id
        app.decided_at = now
        app.decision_note = "This role was removed by the project owner."
        affected_applicants.add(app.applicant_id)

    if affected_applicants:
        _notify_applicants(
            db,
            project=project,
            applicant_ids=affected_applicants,
            notif_type="role.deleted",
            title=f'Role removed on "{project.title}"',
            body=f'The "{role.title}" role you applied for was removed by the project owner.',
        )

    db.execute(delete(RoleSkill).where(RoleSkill.role_id == role.id))
    db.execute(delete(ProjectRole).where(ProjectRole.id == role.id))
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def publish_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> ProjectDetailResponse:
    """Validate completeness + email verification and transition draft -> open."""
    project = require_project_owner(project_id, db, owner)
    if project.status != "draft":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only draft projects can be published.",
        )
    if owner.email_verified_at is None:
        raise AppError(
            status_code=403,
            code="email_not_verified",
            message="Verify your email address before publishing a project.",
        )

    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    missing = _evaluate_publish_readiness(db, project=project, roles=roles)
    if missing:
        raise AppError(
            status_code=422,
            code="publish_validation_failed",
            message="Project is not ready to publish yet.",
            details=[ErrorDetail(field="project", message=msg) for msg in missing],
        )

    now = _utcnow()
    project.slug = _generate_unique_slug(db, project.title, exclude_project_id=project.id)
    project.status = "open"
    if project.published_at is None:
        project.published_at = now

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.published",
            target_type="project",
            target_id=project.id,
            summary=f'Published "{project.title}" and opened recruiting.',
        )
    )
    db.commit()
    db.refresh(project)
    return _serialize_project_detail(db, project=project, viewer=owner)


def unpublish_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> ProjectDetailResponse:
    """Return open project to draft if zero non-owner accepted members exist."""
    project = require_project_owner(project_id, db, owner)
    if project.status != "open":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only open projects can be unpublished back to draft.",
        )

    if _count_non_owner_members(db, project.id) > 0:
        raise AppError(
            status_code=409,
            code="project_has_members",
            message="Cannot unpublish a project after collaborators have joined.",
        )

    project.status = "draft"
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def start_project_work(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: ProjectStartWorkRequest,
) -> ProjectDetailResponse:
    """Transition project from open -> in_progress, optionally closing recruiting."""
    project = require_project_owner(project_id, db, owner)
    if project.status != "open":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only open projects can move to in progress.",
        )

    project.status = "in_progress"
    if payload.close_recruiting:
        roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
        for role in roles:
            if role.is_open:
                role.is_open = False
                _auto_reject_pending_for_role(
                    db,
                    project=project,
                    role=role,
                    actor_id=owner.id,
                    decision_note="Recruiting closed when active build started.",
                    notif_title=f'Recruiting closed on "{project.title}"',
                    notif_body=f'The "{role.title}" role closed as active project work started.',
                )

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.started",
            target_type="project",
            target_id=project.id,
            summary=f'Started active work on "{project.title}".',
        )
    )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def complete_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
    payload: ProjectCompleteRequest,
) -> ProjectDetailResponse:
    """Transition in_progress -> completed with open-task confirmation and member prompts."""
    project = require_project_owner(project_id, db, owner)
    if project.status != "in_progress":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only in-progress projects can be marked completed.",
        )

    tasks = db.scalars(select(Task).where(Task.project_id == project.id)).all()
    open_tasks = [t for t in tasks if t.status != "done"]

    if not payload.confirm:
        raise AppError(
            status_code=409,
            code="confirmation_required",
            message=(
                f"Confirm completion ({len(open_tasks)} open task(s) remain). "
                "Workspace tasks will become read-only."
            ),
        )

    now = _utcnow()
    project.status = "completed"
    project.completed_at = now
    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    for role in roles:
        role.is_open = False

    members = db.scalars(
        select(Membership).where(
            Membership.project_id == project.id,
            Membership.is_owner.is_(False),
            Membership.left_at.is_(None),
        )
    ).all()
    resolved_settings = get_settings()
    for m in members:
        dispatch_notification(
            db,
            user_id=m.user_id,
            notif_type="project.completed",
            title=f'"{project.title}" marked completed',
            body=(
                "Leave peer reviews for your teammates and add this shipped project "
                "to your portfolio."
            ),
            link=f"/projects/{project.slug}",
            data={"project_id": str(project.id)},
            settings=resolved_settings,
        )

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.completed",
            target_type="project",
            target_id=project.id,
            summary=f'Completed "{project.title}".',
        )
    )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def archive_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> ProjectDetailResponse:
    """Archive open or in_progress project, cancelling pending applications cleanly."""
    project = require_project_owner(project_id, db, owner)
    if project.status not in {"open", "in_progress"}:
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only open or in-progress projects can be archived.",
        )

    now = _utcnow()
    project.status = "archived"
    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    for role in roles:
        role.is_open = False

    pending_apps = db.scalars(
        select(Application).where(
            Application.project_id == project.id,
            Application.status == "pending",
        )
    ).all()
    applicant_ids: set[uuid.UUID] = set()
    for app in pending_apps:
        app.status = "rejected"
        app.decided_by = owner.id
        app.decided_at = now
        app.decision_note = "Project was archived by its owner."
        applicant_ids.add(app.applicant_id)

    if applicant_ids:
        _notify_applicants(
            db,
            project=project,
            applicant_ids=applicant_ids,
            notif_type="project.archived",
            title=f'"{project.title}" was archived',
            body="Pending applications were closed because the project was archived.",
        )

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.archived",
            target_type="project",
            target_id=project.id,
            summary=f'Archived "{project.title}".',
        )
    )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def restore_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> ProjectDetailResponse:
    """Restore an archived project back to public open status."""
    project = require_project_owner(project_id, db, owner)
    if project.status != "archived":
        raise AppError(
            status_code=409,
            code="invalid_state_transition",
            message="Only archived projects can be restored.",
        )

    project.status = "open"
    roles = db.scalars(select(ProjectRole).where(ProjectRole.project_id == project.id)).all()
    for role in roles:
        role.is_open = role.filled_count < role.slots

    db.add(
        ActivityEvent(
            id=uuid.uuid4(),
            project_id=project.id,
            actor_id=owner.id,
            type="project.restored",
            target_type="project",
            target_id=project.id,
            summary=f'Restored "{project.title}" to open recruiting.',
        )
    )
    db.commit()
    return _serialize_project_detail(db, project=project, viewer=owner)


def soft_delete_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> None:
    """Soft delete a project ONLY when draft or free of non-owner members."""
    project = require_project_owner(project_id, db, owner)
    if project.status != "draft" and _count_non_owner_members(db, project.id) > 0:
        raise AppError(
            status_code=409,
            code="project_has_members",
            message="Projects with active collaborators cannot be deleted. Archive it instead.",
        )
    project.deleted_at = _utcnow()
    db.commit()


def get_project_detail(
    db: DbSession,
    *,
    slug_or_id: str,
    viewer: User | None,
    client_ip: str,
    background_tasks: BackgroundTasks | None = None,
) -> ProjectDetailResponse:
    """Fetch public or owner view of a project by UUID or slug and record daily view event."""
    project: Project | None = None
    try:
        parsed_uuid = uuid.UUID(slug_or_id.strip())
        project = db.scalar(
            select(Project).where(Project.id == parsed_uuid, Project.deleted_at.is_(None))
        )
    except ValueError:
        project = db.scalar(
            select(Project).where(
                func.lower(Project.slug) == slug_or_id.strip().lower(),
                Project.deleted_at.is_(None),
            )
        )

    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    is_owner = viewer is not None and project.owner_id == viewer.id
    is_admin = viewer is not None and viewer.role == "admin"

    if project.status == "draft" and not (is_owner or is_admin):
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.status == "archived" and not (is_owner or is_admin):
        is_member = (
            viewer is not None
            and db.scalar(
                select(Membership.id).where(
                    Membership.project_id == project.id,
                    Membership.user_id == viewer.id,
                    Membership.left_at.is_(None),
                )
            )
            is not None
        )
        if not is_member:
            raise AppError(status_code=404, code="not_found", message="Project not found.")

    _record_project_view(
        db,
        project=project,
        viewer=viewer,
        client_ip=client_ip,
        background_tasks=background_tasks,
    )
    return _serialize_project_detail(db, project=project, viewer=viewer)


def get_owner_dashboard(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    owner: User,
) -> ProjectOwnerDashboardResponse:
    """Aggregate applications by status, role slots, members, and recent activity for owner."""
    project = require_project_owner(project_id, db, owner)
    detail = _serialize_project_detail(db, project=project, viewer=owner)

    counts = {"pending": 0, "accepted": 0, "rejected": 0, "withdrawn": 0}
    apps = db.scalars(select(Application).where(Application.project_id == project.id)).all()
    for app in apps:
        if app.status in counts:
            counts[app.status] += 1

    tasks = db.scalars(select(Task).where(Task.project_id == project.id)).all()
    open_tasks_count = sum(1 for t in tasks if t.status != "done")

    events = db.scalars(
        select(ActivityEvent)
        .where(ActivityEvent.project_id == project.id)
        .order_by(ActivityEvent.created_at.desc())
    ).all()
    profiles = {p.user_id: p.full_name for p in db.scalars(select(Profile)).all()}

    return ProjectOwnerDashboardResponse(
        project=detail,
        applications_by_status=counts,
        open_roles_count=sum(1 for r in detail.roles if r.is_open and r.filled_count < r.slots),
        total_slots=sum(r.slots for r in detail.roles),
        filled_slots=sum(r.filled_count for r in detail.roles),
        open_tasks_count=open_tasks_count,
        members=detail.members,
        recent_activity=[
            ActivityEventSummary(
                id=ev.id,
                type=ev.type,
                summary=ev.summary,
                actor_name=profiles.get(ev.actor_id) if ev.actor_id else None,
                created_at=ev.created_at,
            )
            for ev in events[:15]
        ],
    )


def list_my_projects(db: DbSession, *, user: User) -> MyProjectsResponse:
    """List non-deleted projects owned by or joined by the current creator."""
    projects = db.scalars(
        select(Project).where(Project.deleted_at.is_(None)).order_by(Project.updated_at.desc())
    ).all()
    memberships = db.scalars(
        select(Membership).where(Membership.user_id == user.id, Membership.left_at.is_(None))
    ).all()
    joined_ids = {m.project_id for m in memberships if not m.is_owner}

    all_roles = db.scalars(select(ProjectRole)).all()
    roles_by_project: dict[uuid.UUID, list[ProjectRole]] = {}
    for r in all_roles:
        roles_by_project.setdefault(r.project_id, []).append(r)

    def _to_card(proj: Project) -> ProjectBriefCard:
        roles = roles_by_project.get(proj.id, [])
        return ProjectBriefCard(
            id=proj.id,
            title=proj.title,
            slug=proj.slug,
            summary=proj.summary,
            category=proj.category,
            stage=proj.stage,
            status=proj.status,
            cover_image_url=proj.cover_image_url,
            open_roles_count=sum(1 for r in roles if r.is_open and r.filled_count < r.slots),
            total_roles_count=len(roles),
            weekly_commitment_hours=proj.weekly_commitment_hours,
            is_remote=proj.is_remote,
            created_at=proj.created_at,
            published_at=proj.published_at,
        )

    owned = [_to_card(p) for p in projects if p.owner_id == user.id]
    joined = [_to_card(p) for p in projects if p.owner_id != user.id and p.id in joined_ids]
    return MyProjectsResponse(owned=owned, joined=joined)
