from __future__ import annotations

import uuid
from typing import Final

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.errors import AppError
from app.models.collaboration import Discussion, DiscussionComment, TaskComment
from app.models.engagement import Report, Review
from app.models.identity import User
from app.models.profile import Profile
from app.models.project import Project
from app.schemas.moderation import (
    ReportConfirmationResponse,
    ReportCreateRequest,
    ReportReason,
    ReportStatus,
    ReportTargetType,
)
from app.services.notifications import dispatch_notification

OPEN_REPORT_STATUSES: Final[frozenset[str]] = frozenset({"open", "reviewing"})


def resolve_report_target(
    db: DbSession,
    *,
    target_type: ReportTargetType,
    target_id: uuid.UUID,
) -> tuple[str, str | None, uuid.UUID | None]:
    """Validate report target exists and return (summary, link, owner_user_id)."""
    if target_type == "user":
        user = db.scalar(select(User).where(User.id == target_id))
        if user is None:
            raise AppError(status_code=404, code="not_found", message="User not found.")
        profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
        if profile is not None:
            return (
                f"User: {profile.full_name} (@{profile.username})",
                f"/u/{profile.username}",
                user.id,
            )
        return f"User account ({user.email})", None, user.id

    if target_type == "project":
        project = db.scalar(select(Project).where(Project.id == target_id))
        if project is None:
            raise AppError(status_code=404, code="not_found", message="Project not found.")
        return (
            f'Project: "{project.title}"',
            f"/projects/{project.slug}",
            project.owner_id,
        )

    if target_type == "discussion":
        disc = db.scalar(select(Discussion).where(Discussion.id == target_id))
        if disc is None:
            raise AppError(status_code=404, code="not_found", message="Discussion not found.")
        return (
            f'Discussion: "{disc.title}"',
            f"/workspace/{disc.project_id}/discussions",
            disc.author_id,
        )

    if target_type == "comment":
        d_comment = db.scalar(select(DiscussionComment).where(DiscussionComment.id == target_id))
        if d_comment is not None:
            disc = db.scalar(select(Discussion).where(Discussion.id == d_comment.discussion_id))
            link = f"/workspace/{disc.project_id}/discussions" if disc else None
            return f'Comment: "{d_comment.body[:100]}"', link, d_comment.author_id
        t_comment = db.scalar(select(TaskComment).where(TaskComment.id == target_id))
        if t_comment is not None:
            return f'Task comment: "{t_comment.body[:100]}"', None, t_comment.author_id
        raise AppError(status_code=404, code="not_found", message="Comment not found.")

    review = db.scalar(select(Review).where(Review.id == target_id))
    if review is None:
        raise AppError(status_code=404, code="not_found", message="Review not found.")
    reviewee_profile = db.scalar(select(Profile).where(Profile.user_id == review.reviewee_id))
    link = f"/u/{reviewee_profile.username}" if reviewee_profile else None
    snippet = (review.comment or "(no comment)")[:100]
    return f'Review ({review.rating}/5): "{snippet}"', link, review.reviewer_id


def submit_report(
    db: DbSession,
    *,
    reporter: User,
    payload: ReportCreateRequest,
) -> ReportConfirmationResponse:
    """Create a moderation report enforcing one open report per reporter per target."""
    if payload.target_type == "user" and payload.target_id == reporter.id:
        raise AppError(
            status_code=422,
            code="cannot_report_self",
            message="You cannot report your own account.",
        )

    _summary, _link, _owner_id = resolve_report_target(
        db,
        target_type=payload.target_type,
        target_id=payload.target_id,
    )

    existing_rows = db.scalars(
        select(Report).where(
            Report.reporter_id == reporter.id,
            Report.target_type == payload.target_type,
            Report.target_id == payload.target_id,
        )
    ).all()
    if any(r.status in OPEN_REPORT_STATUSES for r in existing_rows):
        raise AppError(
            status_code=409,
            code="duplicate_report",
            message="You already have an open report for this item.",
        )

    report = Report(
        id=uuid.uuid4(),
        reporter_id=reporter.id,
        target_type=payload.target_type,
        target_id=payload.target_id,
        reason=payload.reason,
        details=payload.details,
        status="open",
    )
    db.add(report)

    dispatch_notification(
        db,
        user_id=reporter.id,
        notif_type="report.outcome",
        title="Report received",
        body=(
            f"Thanks for reporting this {payload.target_type}. "
            "Our moderation team will review it shortly."
        ),
        link="/notifications",
        data={"report_id": str(report.id), "stage": "received"},
        settings=None,
    )
    db.commit()

    return ReportConfirmationResponse(
        id=report.id,
        target_type=payload.target_type,
        target_id=report.target_id,
        reason=payload.reason,
        status="open",
        message="Thank you. Your report has been submitted for moderation review.",
        created_at=report.created_at,
    )


def format_report_status(value: str) -> ReportStatus:
    if value in {"open", "reviewing", "resolved", "dismissed"}:
        return value  # type: ignore[return-value]
    return "open"


def format_report_reason(value: str) -> ReportReason:
    if value in {"spam", "harassment", "inappropriate", "impersonation", "other"}:
        return value  # type: ignore[return-value]
    return "other"
