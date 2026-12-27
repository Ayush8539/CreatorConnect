from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Final

from fastapi import BackgroundTasks
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings
from app.core.dependencies import get_user_profile_or_fail
from app.core.errors import AppError, ErrorDetail
from app.jobs.runner import enqueue_interaction_event
from app.models.engagement import Review
from app.models.identity import User
from app.models.profile import (
    SKILL_CATEGORIES,
    PortfolioItem,
    Profile,
    Skill,
    SkillAlias,
    SkillRequest,
    UserSkill,
)
from app.models.project import Project
from app.models.recruitment import Membership
from app.schemas.profile import (
    PROFICIENCY_LABELS,
    RESERVED_USERNAMES,
    USERNAME_RE,
    CompletedProjectPrefillItem,
    MyProfileResponse,
    OnboardingUpdateRequest,
    PeopleDirectoryResponse,
    PersonSummaryResponse,
    PersonTopSkill,
    PortfolioItemInput,
    PortfolioItemResponse,
    PortfolioReorderRequest,
    ProfileUpdateRequest,
    PublicProfileResponse,
    PublicProjectSummary,
    ReplaceUserSkillsRequest,
    SkillCatalogItem,
    SkillCatalogResponse,
    SkillRequestCreate,
    SkillRequestResponse,
    UsernameAvailabilityResponse,
    UserSkillResponse,
)
from app.services.storage import delete_media_by_url

MAX_PORTFOLIO_ITEMS: Final[int] = 12
USERNAME_COOLDOWN_DAYS: Final[int] = 30


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _clean_links_dict(raw_links: dict[str, object] | None) -> dict[str, str]:
    if not raw_links:
        return {}
    cleaned: dict[str, str] = {}
    for key, val in raw_links.items():
        if isinstance(val, str) and val.strip():
            cleaned[str(key)] = val.strip()
    return cleaned


def calculate_profile_completeness(
    *,
    avatar_url: str | None,
    headline: str | None,
    bio: str | None,
    skills_count: int,
    portfolio_count: int,
    links: dict[str, str],
) -> tuple[int, list[str]]:
    """Compute weighted 0-100 completeness score and ordered next-step suggestions."""
    score = 0
    next_steps: list[str] = []

    if avatar_url:
        score += 15
    else:
        next_steps.append("Upload a square profile photo or avatar.")

    if headline and headline.strip():
        score += 15
    else:
        next_steps.append("Add a short one-line headline describing what you build.")

    if bio and bio.strip():
        score += 15
    else:
        next_steps.append("Write a brief bio explaining your interests and working style.")

    if skills_count >= 3:
        score += 25
    else:
        remaining = 3 - skills_count
        next_steps.append(f"Add at least {remaining} more curated skill(s) (minimum 3).")

    if portfolio_count >= 1:
        score += 15
    else:
        next_steps.append("Add at least 1 portfolio project to show real work.")

    if any(bool(v) for v in links.values()):
        score += 15
    else:
        next_steps.append("Link your GitHub, portfolio website, or LinkedIn.")

    return score, next_steps


def recalculate_profile_completeness(
    db: DbSession,
    *,
    profile: Profile,
) -> tuple[int, list[str]]:
    """Recount user skills & portfolio items, persist ``profile_completeness``, and return hints."""
    user_skills = db.scalars(select(UserSkill).where(UserSkill.user_id == profile.user_id)).all()
    portfolio_items = db.scalars(
        select(PortfolioItem).where(PortfolioItem.user_id == profile.user_id)
    ).all()
    links = _clean_links_dict(profile.links)

    score, next_steps = calculate_profile_completeness(
        avatar_url=profile.avatar_url,
        headline=profile.headline,
        bio=profile.bio,
        skills_count=len(user_skills),
        portfolio_count=len(portfolio_items),
        links=links,
    )
    profile.profile_completeness = score
    return score, next_steps


def _serialize_user_skills(db: DbSession, user_id: uuid.UUID) -> list[UserSkillResponse]:
    entries = db.scalars(select(UserSkill).where(UserSkill.user_id == user_id)).all()
    if not entries:
        return []

    skills = db.scalars(select(Skill)).all()
    skill_map = {s.id: s for s in skills}

    items: list[UserSkillResponse] = []
    for entry in entries:
        skill = skill_map.get(entry.skill_id)
        if skill is None:
            continue
        items.append(
            UserSkillResponse(
                id=entry.id,
                skill_id=skill.id,
                name=skill.name,
                slug=skill.slug,
                category=skill.category,
                proficiency=entry.proficiency,
                proficiency_label=PROFICIENCY_LABELS.get(entry.proficiency, "Comfortable"),
                years_experience=entry.years_experience,
            )
        )
    items.sort(key=lambda item: (-item.proficiency, item.category, item.name.lower()))
    return items


def _serialize_portfolio(db: DbSession, user_id: uuid.UUID) -> list[PortfolioItemResponse]:
    rows = db.scalars(
        select(PortfolioItem)
        .where(PortfolioItem.user_id == user_id)
        .order_by(PortfolioItem.display_order.asc(), PortfolioItem.created_at.asc())
    ).all()
    return [
        PortfolioItemResponse(
            id=row.id,
            title=row.title,
            description=row.description,
            project_url=row.project_url,
            repository_url=row.repository_url,
            image_urls=list(row.image_urls or []),
            tags=list(row.tags or []),
            display_order=row.display_order,
            linked_project_id=row.linked_project_id,
            created_at=row.created_at,
        )
        for row in rows
    ]


def build_my_profile_response(db: DbSession, *, user: User) -> MyProfileResponse:
    """Assemble full authenticated creator profile payload."""
    profile = get_user_profile_or_fail(db, user)
    score, next_steps = recalculate_profile_completeness(db, profile=profile)
    skills = _serialize_user_skills(db, user.id)
    portfolio = _serialize_portfolio(db, user.id)

    now = _utcnow()
    can_change_username = True
    next_change_at: datetime | None = None
    if profile.username_changed_at is not None:
        eligible_at = _ensure_utc(profile.username_changed_at) + timedelta(
            days=USERNAME_COOLDOWN_DAYS
        )
        if eligible_at > now:
            can_change_username = False
            next_change_at = eligible_at

    return MyProfileResponse(
        id=profile.id,
        user_id=user.id,
        username=profile.username,
        full_name=profile.full_name,
        headline=profile.headline,
        bio=profile.bio,
        location=profile.location,
        avatar_url=profile.avatar_url,
        experience_level=profile.experience_level,
        availability_hours_per_week=profile.availability_hours_per_week,
        open_to_collaborate=profile.open_to_collaborate,
        interests=list(profile.interests or []),
        links=_clean_links_dict(profile.links),
        profile_completeness=score,
        completeness_next_steps=next_steps,
        can_change_username=can_change_username,
        username_changed_at=profile.username_changed_at,
        username_next_change_at=next_change_at,
        collaboration_goal=profile.collaboration_goal,
        onboarding_step=profile.onboarding_step,
        onboarding_completed_at=profile.onboarding_completed_at,
        is_verified=user.email_verified_at is not None,
        member_since=user.created_at,
        skills=skills,
        portfolio_items=portfolio,
    )


def update_my_profile(
    db: DbSession,
    *,
    user: User,
    payload: ProfileUpdateRequest,
) -> MyProfileResponse:
    """Validate and update authenticated creator profile including username cooldown."""
    profile = get_user_profile_or_fail(db, user)
    now = _utcnow()

    if payload.username != profile.username:
        if profile.username_changed_at is not None:
            eligible = _ensure_utc(profile.username_changed_at) + timedelta(
                days=USERNAME_COOLDOWN_DAYS
            )
            if eligible > now:
                raise AppError(
                    status_code=409,
                    code="username_change_cooldown",
                    message=(
                        f"Username can be changed once every {USERNAME_COOLDOWN_DAYS} days. "
                        f"Next change available on {eligible.date().isoformat()}."
                    ),
                    details=[
                        ErrorDetail(
                            field="username",
                            message="Username was recently changed within the last 30 days.",
                        )
                    ],
                )
        existing = db.scalar(
            select(Profile.id).where(
                func.lower(Profile.username) == payload.username.lower(),
                Profile.id != profile.id,
            )
        )
        if existing is not None:
            raise AppError(
                status_code=409,
                code="username_taken",
                message="That username is already in use.",
                details=[ErrorDetail(field="username", message="Choose another username.")],
            )
        profile.username = payload.username
        profile.username_changed_at = now

    profile.full_name = payload.full_name
    profile.headline = payload.headline
    profile.bio = payload.bio
    profile.location = payload.location
    profile.experience_level = payload.experience_level
    profile.availability_hours_per_week = payload.availability_hours_per_week
    profile.open_to_collaborate = payload.open_to_collaborate
    profile.interests = list(payload.interests)
    profile.links = {
        k: v
        for k, v in payload.links.model_dump(exclude_none=True).items()
        if isinstance(v, str) and v.strip()
    }
    if payload.collaboration_goal is not None:
        profile.collaboration_goal = payload.collaboration_goal

    recalculate_profile_completeness(db, profile=profile)
    db.commit()
    return build_my_profile_response(db, user=user)


def update_onboarding_progress(
    db: DbSession,
    *,
    user: User,
    payload: OnboardingUpdateRequest,
) -> MyProfileResponse:
    """Persist onboarding step changes immediately (supports skip & resume)."""
    profile = get_user_profile_or_fail(db, user)

    if payload.full_name is not None:
        profile.full_name = payload.full_name
    if payload.headline is not None:
        profile.headline = payload.headline or None
    if payload.location is not None:
        profile.location = payload.location or None
    if payload.experience_level is not None:
        profile.experience_level = payload.experience_level
    if payload.availability_hours_per_week is not None:
        profile.availability_hours_per_week = payload.availability_hours_per_week
    if payload.open_to_collaborate is not None:
        profile.open_to_collaborate = payload.open_to_collaborate
    if payload.interests is not None:
        profile.interests = list(payload.interests)
    if payload.collaboration_goal is not None:
        profile.collaboration_goal = payload.collaboration_goal
    if payload.onboarding_step is not None:
        profile.onboarding_step = payload.onboarding_step
    if payload.completed is True:
        profile.onboarding_completed_at = _utcnow()
        profile.onboarding_step = 5

    recalculate_profile_completeness(db, profile=profile)
    db.commit()
    return build_my_profile_response(db, user=user)


def update_profile_avatar_url(
    db: DbSession,
    *,
    user: User,
    new_avatar_url: str | None,
    settings: Settings,
) -> MyProfileResponse:
    """Set or clear profile avatar URL and clean up superseded local asset."""
    profile = get_user_profile_or_fail(db, user)
    previous_url = profile.avatar_url
    profile.avatar_url = new_avatar_url
    recalculate_profile_completeness(db, profile=profile)
    db.commit()

    if previous_url and previous_url != new_avatar_url:
        delete_media_by_url(previous_url, settings)
    return build_my_profile_response(db, user=user)


def check_username_availability(
    db: DbSession,
    *,
    raw_username: str,
    viewer: User | None = None,
) -> UsernameAvailabilityResponse:
    """Check username format rules, reserved words, and case-insensitive availability."""
    candidate = raw_username.strip().lower()
    if not USERNAME_RE.match(candidate):
        return UsernameAvailabilityResponse(
            username=candidate,
            available=False,
            reason="Use 3-30 lowercase letters, digits, '_' or '-'.",
        )
    if candidate in RESERVED_USERNAMES:
        return UsernameAvailabilityResponse(
            username=candidate,
            available=False,
            reason="This username is reserved.",
        )

    existing = db.scalar(select(Profile).where(func.lower(Profile.username) == candidate))
    if existing is not None and (viewer is None or existing.user_id != viewer.id):
        return UsernameAvailabilityResponse(
            username=candidate,
            available=False,
            reason="This username is already taken.",
        )
    return UsernameAvailabilityResponse(username=candidate, available=True, reason=None)


def search_skills_catalog(
    db: DbSession,
    *,
    query: str | None = None,
    category: str | None = None,
) -> SkillCatalogResponse:
    """Search curated skills matching both canonical name and aliases."""
    skills = db.scalars(select(Skill).where(Skill.is_active.is_(True))).all()
    aliases = db.scalars(select(SkillAlias)).all()
    aliases_by_skill: dict[uuid.UUID, list[str]] = {}
    for alias in aliases:
        aliases_by_skill.setdefault(alias.skill_id, []).append(alias.alias)

    q = (query or "").strip().lower()
    cat = (category or "").strip().lower()

    matched: list[SkillCatalogItem] = []
    for skill in skills:
        if cat and skill.category.lower() != cat:
            continue
        skill_aliases = sorted(aliases_by_skill.get(skill.id, []))
        if q:
            in_name = q in skill.name.lower() or q in skill.slug.lower()
            in_alias = any(q in a.lower() for a in skill_aliases)
            if not (in_name or in_alias):
                continue
        matched.append(
            SkillCatalogItem(
                id=skill.id,
                name=skill.name,
                slug=skill.slug,
                category=skill.category,
                aliases=skill_aliases,
            )
        )

    matched.sort(key=lambda item: (item.category, item.name.lower()))
    return SkillCatalogResponse(items=matched, categories=list(SKILL_CATEGORIES))


def replace_user_skills(
    db: DbSession,
    *,
    user: User,
    payload: ReplaceUserSkillsRequest,
) -> MyProfileResponse:
    """Atomically replace up to 30 curated user skills and recalculate completeness."""
    profile = get_user_profile_or_fail(db, user)

    seen_ids: set[uuid.UUID] = set()
    for item in payload.skills:
        if item.skill_id in seen_ids:
            raise AppError(
                status_code=422,
                code="duplicate_skill",
                message="Each skill can appear only once on your profile.",
            )
        seen_ids.add(item.skill_id)

    active_skills = {
        s.id: s for s in db.scalars(select(Skill).where(Skill.is_active.is_(True))).all()
    }
    for skill_id in seen_ids:
        if skill_id not in active_skills:
            raise AppError(
                status_code=422,
                code="invalid_skill",
                message="One or more selected skills are not in the curated catalog.",
            )

    db.execute(delete(UserSkill).where(UserSkill.user_id == user.id))
    for item in payload.skills:
        db.add(
            UserSkill(
                id=uuid.uuid4(),
                user_id=user.id,
                skill_id=item.skill_id,
                proficiency=item.proficiency,
                years_experience=item.years_experience,
            )
        )

    db.flush()
    recalculate_profile_completeness(db, profile=profile)
    db.commit()
    return build_my_profile_response(db, user=user)


def create_skill_request(
    db: DbSession,
    *,
    user: User,
    payload: SkillRequestCreate,
) -> SkillRequestResponse:
    """Queue a missing-skill suggestion for admin review."""
    normalized = " ".join(payload.name.split()).strip()
    existing_skill = db.scalar(select(Skill.id).where(func.lower(Skill.name) == normalized.lower()))
    if existing_skill is not None:
        raise AppError(
            status_code=409,
            code="skill_already_exists",
            message="This skill is already in the curated catalog.",
        )
    existing_alias = db.scalar(
        select(SkillAlias.id).where(func.lower(SkillAlias.alias) == normalized.lower())
    )
    if existing_alias is not None:
        raise AppError(
            status_code=409,
            code="skill_already_exists",
            message="This skill already matches an existing catalog alias.",
        )
    pending_req = db.scalar(
        select(SkillRequest.id).where(
            func.lower(SkillRequest.name) == normalized.lower(),
            SkillRequest.status == "pending",
        )
    )
    if pending_req is not None:
        raise AppError(
            status_code=409,
            code="skill_request_exists",
            message="This skill has already been suggested and is awaiting review.",
        )

    req = SkillRequest(
        id=uuid.uuid4(),
        requester_id=user.id,
        name=normalized,
        category=payload.category,
        notes=payload.notes,
        status="pending",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return SkillRequestResponse(
        id=req.id,
        name=req.name,
        category=req.category,
        notes=req.notes,
        status=req.status,
        created_at=req.created_at,
    )


def _assert_linked_completed_project(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    user: User,
) -> Project:
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None or project.status != "completed":
        raise AppError(
            status_code=422,
            code="invalid_linked_project",
            message="Only completed CreatorConnect projects you participated in can be linked.",
        )
    if project.owner_id == user.id:
        return project
    membership = db.scalar(
        select(Membership.id).where(
            Membership.project_id == project.id,
            Membership.user_id == user.id,
        )
    )
    if membership is None:
        raise AppError(
            status_code=403,
            code="forbidden",
            message="You must be a contributor to link this completed project.",
        )
    return project


def list_my_portfolio(db: DbSession, *, user: User) -> list[PortfolioItemResponse]:
    """List portfolio items for the signed-in creator."""
    return _serialize_portfolio(db, user.id)


def create_portfolio_item(
    db: DbSession,
    *,
    user: User,
    payload: PortfolioItemInput,
) -> PortfolioItemResponse:
    """Create a portfolio showcase entry (max 12 per creator)."""
    profile = get_user_profile_or_fail(db, user)
    existing_items = db.scalars(select(PortfolioItem).where(PortfolioItem.user_id == user.id)).all()
    if len(existing_items) >= MAX_PORTFOLIO_ITEMS:
        raise AppError(
            status_code=409,
            code="portfolio_limit_reached",
            message=f"You can showcase up to {MAX_PORTFOLIO_ITEMS} portfolio items.",
        )

    if payload.linked_project_id is not None:
        _assert_linked_completed_project(db, project_id=payload.linked_project_id, user=user)

    next_order = max((item.display_order for item in existing_items), default=-1) + 1
    item = PortfolioItem(
        id=uuid.uuid4(),
        user_id=user.id,
        title=payload.title,
        description=payload.description,
        project_url=payload.project_url,
        repository_url=payload.repository_url,
        image_urls=list(payload.image_urls),
        tags=list(payload.tags),
        display_order=next_order,
        linked_project_id=payload.linked_project_id,
    )
    db.add(item)
    db.flush()
    recalculate_profile_completeness(db, profile=profile)
    db.commit()
    db.refresh(item)
    return PortfolioItemResponse(
        id=item.id,
        title=item.title,
        description=item.description,
        project_url=item.project_url,
        repository_url=item.repository_url,
        image_urls=list(item.image_urls or []),
        tags=list(item.tags or []),
        display_order=item.display_order,
        linked_project_id=item.linked_project_id,
        created_at=item.created_at,
    )


def update_portfolio_item(
    db: DbSession,
    *,
    user: User,
    item_id: uuid.UUID,
    payload: PortfolioItemInput,
) -> PortfolioItemResponse:
    """Update a portfolio item owned by ``user``."""
    item = db.scalar(
        select(PortfolioItem).where(PortfolioItem.id == item_id, PortfolioItem.user_id == user.id)
    )
    if item is None:
        raise AppError(status_code=404, code="not_found", message="Portfolio item not found.")

    if payload.linked_project_id is not None:
        _assert_linked_completed_project(db, project_id=payload.linked_project_id, user=user)

    item.title = payload.title
    item.description = payload.description
    item.project_url = payload.project_url
    item.repository_url = payload.repository_url
    item.image_urls = list(payload.image_urls)
    item.tags = list(payload.tags)
    item.linked_project_id = payload.linked_project_id

    profile = get_user_profile_or_fail(db, user)
    recalculate_profile_completeness(db, profile=profile)
    db.commit()
    db.refresh(item)
    return PortfolioItemResponse(
        id=item.id,
        title=item.title,
        description=item.description,
        project_url=item.project_url,
        repository_url=item.repository_url,
        image_urls=list(item.image_urls or []),
        tags=list(item.tags or []),
        display_order=item.display_order,
        linked_project_id=item.linked_project_id,
        created_at=item.created_at,
    )


def delete_portfolio_item(
    db: DbSession,
    *,
    user: User,
    item_id: uuid.UUID,
) -> None:
    """Remove a portfolio item owned by ``user`` and recalculate completeness."""
    item = db.scalar(
        select(PortfolioItem).where(PortfolioItem.id == item_id, PortfolioItem.user_id == user.id)
    )
    if item is None:
        raise AppError(status_code=404, code="not_found", message="Portfolio item not found.")

    db.execute(
        delete(PortfolioItem).where(PortfolioItem.id == item_id, PortfolioItem.user_id == user.id)
    )
    profile = get_user_profile_or_fail(db, user)
    recalculate_profile_completeness(db, profile=profile)
    db.commit()


def reorder_portfolio_items(
    db: DbSession,
    *,
    user: User,
    payload: PortfolioReorderRequest,
) -> list[PortfolioItemResponse]:
    """Update ``display_order`` sequentially matching ``ordered_ids``."""
    items = db.scalars(select(PortfolioItem).where(PortfolioItem.user_id == user.id)).all()
    by_id = {item.id: item for item in items}

    if len(payload.ordered_ids) != len(by_id) or set(payload.ordered_ids) != set(by_id.keys()):
        raise AppError(
            status_code=422,
            code="invalid_reorder",
            message="ordered_ids must contain each of your portfolio items exactly once.",
        )

    for order_idx, item_id in enumerate(payload.ordered_ids):
        by_id[item_id].display_order = order_idx

    db.commit()
    return _serialize_portfolio(db, user.id)


def list_completed_projects_for_prefill(
    db: DbSession,
    *,
    user: User,
) -> list[CompletedProjectPrefillItem]:
    """Return completed projects user owned or joined for portfolio pre-fill."""
    memberships = db.scalars(select(Membership).where(Membership.user_id == user.id)).all()
    joined_project_ids = {m.project_id for m in memberships}
    projects = db.scalars(
        select(Project).where(Project.status == "completed", Project.deleted_at.is_(None))
    ).all()

    eligible = [p for p in projects if p.owner_id == user.id or p.id in joined_project_ids]
    eligible.sort(
        key=lambda p: p.completed_at or p.updated_at,
        reverse=True,
    )
    return [
        CompletedProjectPrefillItem(
            id=proj.id,
            title=proj.title,
            slug=proj.slug,
            summary=proj.summary,
            repository_url=proj.repository_url,
            website_url=proj.website_url,
            tags=list(proj.tags or []),
            completed_at=proj.completed_at,
        )
        for proj in eligible
    ]


def get_public_profile(
    db: DbSession,
    *,
    username: str,
    viewer: User | None,
    client_ip: str = "unknown",
    background_tasks: BackgroundTasks | None = None,
) -> PublicProfileResponse:
    """Resolve public creator profile without ever returning email; limit anonymous preview."""
    candidate = username.strip().lower()
    profile = db.scalar(select(Profile).where(func.lower(Profile.username) == candidate))
    if profile is None:
        raise AppError(status_code=404, code="not_found", message="Creator profile not found.")

    owner = db.scalar(
        select(User).where(
            User.id == profile.user_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if owner is None:
        raise AppError(status_code=404, code="not_found", message="Creator profile not found.")

    all_skills = _serialize_user_skills(db, owner.id)
    all_portfolio = _serialize_portfolio(db, owner.id)

    memberships = db.scalars(
        select(Membership).where(Membership.user_id == owner.id, Membership.left_at.is_(None))
    ).all()
    member_proj_ids = {m.project_id for m in memberships}
    non_draft_projects = db.scalars(
        select(Project).where(Project.status != "draft", Project.deleted_at.is_(None))
    ).all()
    related_projects = [
        PublicProjectSummary(
            id=proj.id,
            title=proj.title,
            slug=proj.slug,
            summary=proj.summary,
            status=proj.status,
            category=proj.category,
            is_owner=(proj.owner_id == owner.id),
        )
        for proj in non_draft_projects
        if proj.owner_id == owner.id or proj.id in member_proj_ids
    ]

    reviews = db.scalars(select(Review).where(Review.reviewee_id == owner.id)).all()
    review_count = len(reviews)
    average_rating = (
        round(sum(r.rating for r in reviews) / review_count, 2) if review_count > 0 else None
    )

    if viewer is None or viewer.id != owner.id:
        viewer_key = f"user:{viewer.id}" if viewer else f"ip:{client_ip}"
        enqueue_interaction_event(
            user_id=viewer.id if viewer else None,
            event_type="profile_view",
            target_type="user",
            target_id=owner.id,
            metadata={"username": profile.username},
            dedup_key=viewer_key,
            background_tasks=background_tasks,
            db=db,
        )

    is_authenticated_view = viewer is not None
    if is_authenticated_view:
        return PublicProfileResponse(
            user_id=profile.user_id,
            username=profile.username,
            full_name=profile.full_name,
            headline=profile.headline,
            bio=profile.bio,
            location=profile.location,
            avatar_url=profile.avatar_url,
            experience_level=profile.experience_level,
            availability_hours_per_week=profile.availability_hours_per_week,
            open_to_collaborate=profile.open_to_collaborate,
            interests=list(profile.interests or []),
            links=_clean_links_dict(profile.links),
            profile_completeness=profile.profile_completeness,
            collaboration_goal=profile.collaboration_goal,
            member_since=owner.created_at,
            is_authenticated_view=True,
            is_limited_preview=False,
            skills=all_skills,
            portfolio_items=all_portfolio,
            projects=related_projects,
            review_count=review_count,
            average_rating=average_rating,
        )

    # Logged-out visitor receives safe limited preview (links redacted, subset of portfolio)
    limited_bio = (
        profile.bio[:240] + "..." if profile.bio and len(profile.bio) > 240 else profile.bio
    )
    limited_portfolio = [
        item.model_copy(update={"project_url": None, "repository_url": None})
        for item in all_portfolio[:2]
    ]
    return PublicProfileResponse(
        username=profile.username,
        full_name=profile.full_name,
        headline=profile.headline,
        bio=limited_bio,
        location=profile.location,
        avatar_url=profile.avatar_url,
        experience_level=profile.experience_level,
        availability_hours_per_week=profile.availability_hours_per_week,
        open_to_collaborate=profile.open_to_collaborate,
        interests=list(profile.interests or [])[:4],
        links={},
        profile_completeness=profile.profile_completeness,
        collaboration_goal=profile.collaboration_goal,
        member_since=owner.created_at,
        is_authenticated_view=False,
        is_limited_preview=True,
        skills=all_skills[:6],
        portfolio_items=limited_portfolio,
        projects=related_projects[:3],
        review_count=review_count,
        average_rating=average_rating,
    )


def search_people_directory(
    db: DbSession,
    *,
    q: str | None = None,
    skill: str | None = None,
    location: str | None = None,
    experience_level: str | None = None,
    min_hours: int | None = None,
    max_hours: int | None = None,
    sort: str = "completeness",
    page: int = 1,
    page_size: int = 20,
) -> PeopleDirectoryResponse:
    """Search active creators open to collaboration with deterministic sorting."""
    users = db.scalars(
        select(User).where(User.is_active.is_(True), User.deleted_at.is_(None))
    ).all()
    active_user_ids = {u.id: u for u in users}
    profiles = db.scalars(select(Profile).where(Profile.open_to_collaborate.is_(True))).all()

    skills = db.scalars(select(Skill).where(Skill.is_active.is_(True))).all()
    skill_by_id = {s.id: s for s in skills}
    skill_by_slug = {s.slug.lower(): s.id for s in skills}
    aliases = db.scalars(select(SkillAlias)).all()
    alias_to_skill_id = {a.alias.lower(): a.skill_id for a in aliases}

    target_skill_id: uuid.UUID | None = None
    if skill and skill.strip():
        s_clean = skill.strip()
        try:
            target_skill_id = uuid.UUID(s_clean)
        except ValueError:
            lowered = s_clean.lower()
            target_skill_id = skill_by_slug.get(lowered) or alias_to_skill_id.get(lowered)
            if target_skill_id is None:
                # Match by exact lowercase name fallback
                target_skill_id = next(
                    (s.id for s in skills if s.name.lower() == lowered),
                    uuid.UUID(int=0),
                )

    all_user_skills = db.scalars(select(UserSkill)).all()
    skills_by_user: dict[uuid.UUID, list[PersonTopSkill]] = {}
    user_skill_id_sets: dict[uuid.UUID, set[uuid.UUID]] = {}
    for us in all_user_skills:
        skill_obj = skill_by_id.get(us.skill_id)
        if skill_obj is None:
            continue
        user_skill_id_sets.setdefault(us.user_id, set()).add(skill_obj.id)
        skills_by_user.setdefault(us.user_id, []).append(
            PersonTopSkill(
                id=skill_obj.id,
                name=skill_obj.name,
                category=skill_obj.category,
                proficiency=us.proficiency,
            )
        )

    for top_list in skills_by_user.values():
        top_list.sort(key=lambda item: (-item.proficiency, item.name.lower()))

    q_clean = (q or "").strip().lower()
    loc_clean = (location or "").strip().lower()
    exp_clean = (experience_level or "").strip().lower()

    matched: list[Profile] = []
    for profile in profiles:
        if profile.user_id not in active_user_ids:
            continue
        if exp_clean and profile.experience_level.lower() != exp_clean:
            continue
        if loc_clean and loc_clean not in (profile.location or "").lower():
            continue
        if min_hours is not None and profile.availability_hours_per_week < min_hours:
            continue
        if max_hours is not None and profile.availability_hours_per_week > max_hours:
            continue
        if target_skill_id is not None and target_skill_id not in user_skill_id_sets.get(
            profile.user_id, set()
        ):
            continue
        if q_clean:
            user_skill_names = " ".join(
                s.name.lower() for s in skills_by_user.get(profile.user_id, [])
            )
            haystack = " ".join(
                part.lower()
                for part in (
                    profile.full_name,
                    profile.username,
                    profile.headline or "",
                    profile.location or "",
                    user_skill_names,
                )
            )
            if q_clean not in haystack:
                continue
        matched.append(profile)

    if sort == "availability":
        matched.sort(
            key=lambda p: (-p.availability_hours_per_week, -p.profile_completeness, str(p.id))
        )
    elif sort == "newest":
        matched.sort(key=lambda p: (active_user_ids[p.user_id].created_at, str(p.id)), reverse=True)
    else:
        matched.sort(
            key=lambda p: (-p.profile_completeness, -p.availability_hours_per_week, str(p.id))
        )

    total = len(matched)
    offset = (page - 1) * page_size
    page_rows = matched[offset : offset + page_size]

    return PeopleDirectoryResponse(
        items=[
            PersonSummaryResponse(
                user_id=prof.user_id,
                username=prof.username,
                full_name=prof.full_name,
                headline=prof.headline,
                location=prof.location,
                avatar_url=prof.avatar_url,
                experience_level=prof.experience_level,
                availability_hours_per_week=prof.availability_hours_per_week,
                profile_completeness=prof.profile_completeness,
                top_skills=skills_by_user.get(prof.user_id, [])[:4],
            )
            for prof in page_rows
        ],
        total=total,
        page=page,
        page_size=page_size,
    )
