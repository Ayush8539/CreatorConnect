from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Final

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.errors import AppError
from app.models.engagement import Review
from app.models.identity import User
from app.models.profile import Profile
from app.models.project import Project, ProjectRole
from app.models.recruitment import Membership
from app.schemas.moderation import (
    ProjectReviewStatusResponse,
    ReviewableTeammate,
    ReviewAuthorSummary,
    ReviewCreateRequest,
    ReviewItemResponse,
    UserReviewsResponse,
)

REVIEW_WINDOW_DAYS: Final[int] = 30
AVERAGE_RATING_MIN_REVIEWS: Final[int] = 3


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _get_project_member_ids(db: DbSession, project: Project) -> set[uuid.UUID]:
    memberships = db.scalars(select(Membership).where(Membership.project_id == project.id)).all()
    ids = {m.user_id for m in memberships}
    ids.add(project.owner_id)
    return ids


def _serialize_author(profile: Profile | None, user_id: uuid.UUID) -> ReviewAuthorSummary:
    if profile is None:
        return ReviewAuthorSummary(
            user_id=user_id,
            username="deleted",
            full_name="Former Member",
            avatar_url=None,
        )
    return ReviewAuthorSummary(
        user_id=user_id,
        username=profile.username,
        full_name=profile.full_name,
        avatar_url=profile.avatar_url,
    )


def _serialize_review(
    review: Review,
    *,
    projects_by_id: dict[uuid.UUID, Project],
    profiles_by_user: dict[uuid.UUID, Profile],
) -> ReviewItemResponse:
    project = projects_by_id.get(review.project_id)
    return ReviewItemResponse(
        id=review.id,
        project_id=review.project_id,
        project_title=project.title if project else "Archived project",
        project_slug=project.slug if project else "",
        reviewer=_serialize_author(profiles_by_user.get(review.reviewer_id), review.reviewer_id),
        reviewee=_serialize_author(profiles_by_user.get(review.reviewee_id), review.reviewee_id),
        rating=review.rating,
        comment=review.comment,
        is_hidden=review.hidden_at is not None,
        created_at=review.created_at,
    )


def create_review(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    reviewer: User,
    payload: ReviewCreateRequest,
) -> ReviewItemResponse:
    """Create a post-completion peer review enforcing all Phase 11.1 constraints."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.status != "completed" or project.completed_at is None:
        raise AppError(
            status_code=409,
            code="project_not_completed",
            message="Peer reviews open only after a project is marked completed.",
        )

    now = _utcnow()
    window_ends = _as_utc(project.completed_at) + timedelta(days=REVIEW_WINDOW_DAYS)
    if now > window_ends:
        raise AppError(
            status_code=409,
            code="review_window_closed",
            message="The 30-day review window for this project has closed.",
        )

    if payload.reviewee_id == reviewer.id:
        raise AppError(
            status_code=422,
            code="cannot_review_self",
            message="You cannot review yourself.",
        )

    member_ids = _get_project_member_ids(db, project)
    if reviewer.id not in member_ids:
        raise AppError(
            status_code=403,
            code="not_project_member",
            message="Only members of this project can submit reviews.",
        )
    if payload.reviewee_id not in member_ids:
        raise AppError(
            status_code=404,
            code="reviewee_not_member",
            message="That user was not a member of this project.",
        )

    existing = db.scalar(
        select(Review).where(
            Review.project_id == project.id,
            Review.reviewer_id == reviewer.id,
            Review.reviewee_id == payload.reviewee_id,
        )
    )
    if existing is not None:
        raise AppError(
            status_code=409,
            code="review_already_exists",
            message="You have already reviewed this teammate for this project.",
        )

    review = Review(
        id=uuid.uuid4(),
        project_id=project.id,
        reviewer_id=reviewer.id,
        reviewee_id=payload.reviewee_id,
        rating=payload.rating,
        comment=payload.comment,
        hidden_at=None,
    )
    db.add(review)
    db.commit()

    profiles = db.scalars(
        select(Profile).where(Profile.user_id.in_({reviewer.id, payload.reviewee_id}))
    ).all()
    profiles_by_user = {p.user_id: p for p in profiles}
    return _serialize_review(
        review,
        projects_by_id={project.id: project},
        profiles_by_user=profiles_by_user,
    )


def get_project_review_status(
    db: DbSession,
    *,
    project_id: uuid.UUID,
    viewer: User,
) -> ProjectReviewStatusResponse:
    """List teammates eligible for peer review on a completed project."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    member_ids = _get_project_member_ids(db, project)
    if viewer.id not in member_ids:
        raise AppError(
            status_code=403,
            code="not_project_member",
            message="Only members of this project can view review status.",
        )

    now = _utcnow()
    window_ends: datetime | None = None
    can_review_now = False
    if project.status == "completed" and project.completed_at is not None:
        window_ends = _as_utc(project.completed_at) + timedelta(days=REVIEW_WINDOW_DAYS)
        can_review_now = now <= window_ends

    memberships = db.scalars(select(Membership).where(Membership.project_id == project.id)).all()
    role_ids = {m.role_id for m in memberships if m.role_id is not None}
    roles_by_id = (
        {
            r.id: r.title
            for r in db.scalars(select(ProjectRole).where(ProjectRole.id.in_(role_ids))).all()
        }
        if role_ids
        else {}
    )
    role_title_by_user: dict[uuid.UUID, str] = {project.owner_id: "Project Owner"}
    for m in memberships:
        if m.role_id and m.role_id in roles_by_id:
            role_title_by_user[m.user_id] = roles_by_id[m.role_id]
        elif m.is_owner:
            role_title_by_user[m.user_id] = "Project Owner"

    profiles = db.scalars(select(Profile).where(Profile.user_id.in_(member_ids))).all()
    profiles_by_user = {p.user_id: p for p in profiles}

    submitted = db.scalars(
        select(Review).where(
            Review.project_id == project.id,
            Review.reviewer_id == viewer.id,
        )
    ).all()
    reviewed_ids = {r.reviewee_id for r in submitted}

    teammates: list[ReviewableTeammate] = []
    for uid in sorted(member_ids, key=lambda x: str(x)):
        if uid == viewer.id:
            continue
        prof = profiles_by_user.get(uid)
        if prof is None:
            continue
        teammates.append(
            ReviewableTeammate(
                user_id=uid,
                username=prof.username,
                full_name=prof.full_name,
                avatar_url=prof.avatar_url,
                role_title=role_title_by_user.get(uid),
                already_reviewed=uid in reviewed_ids,
            )
        )
    teammates.sort(key=lambda t: t.full_name.lower())

    return ProjectReviewStatusResponse(
        project_id=project.id,
        project_status=project.status,
        completed_at=project.completed_at,
        window_ends_at=window_ends,
        can_review_now=can_review_now,
        teammates=teammates,
        submitted_reviews=[
            _serialize_review(
                r,
                projects_by_id={project.id: project},
                profiles_by_user=profiles_by_user,
            )
            for r in sorted(submitted, key=lambda item: item.created_at, reverse=True)
        ],
    )


def list_user_public_reviews(
    db: DbSession,
    *,
    username: str,
) -> UserReviewsResponse:
    """Return visible reviews for a public profile; average rating shown only at >= 3 reviews."""
    target_profile = db.scalar(select(Profile).where(Profile.username == username.lower()))
    if target_profile is None:
        raise AppError(status_code=404, code="not_found", message="Profile not found.")

    all_reviews = db.scalars(
        select(Review).where(Review.reviewee_id == target_profile.user_id)
    ).all()
    visible = [r for r in all_reviews if r.hidden_at is None]
    visible.sort(key=lambda r: r.created_at, reverse=True)

    review_count = len(visible)
    average_rating: float | None = None
    if review_count >= AVERAGE_RATING_MIN_REVIEWS:
        average_rating = round(sum(r.rating for r in visible) / review_count, 2)

    project_ids = {r.project_id for r in visible}
    user_ids = {target_profile.user_id} | {r.reviewer_id for r in visible}
    projects_by_id = (
        {p.id: p for p in db.scalars(select(Project).where(Project.id.in_(project_ids))).all()}
        if project_ids
        else {}
    )
    profiles_by_user = {
        p.user_id: p for p in db.scalars(select(Profile).where(Profile.user_id.in_(user_ids))).all()
    }

    return UserReviewsResponse(
        username=target_profile.username,
        review_count=review_count,
        average_rating=average_rating,
        average_rating_min_threshold=AVERAGE_RATING_MIN_REVIEWS,
        items=[
            _serialize_review(
                r,
                projects_by_id=projects_by_id,
                profiles_by_user=profiles_by_user,
            )
            for r in visible
        ],
    )
