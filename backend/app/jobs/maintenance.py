from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Final

from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.database import get_session_factory
from app.models.collaboration import Milestone, Task
from app.models.engagement import Notification
from app.models.identity import (
    AuditLog,
    EmailVerificationToken,
    PasswordResetToken,
    User,
)
from app.models.identity import (
    Session as RefreshSession,
)
from app.models.profile import Profile
from app.models.project import Project
from app.models.recruitment import Membership
from app.services.email import enqueue_email_delivery, render_branded_email
from app.services.notifications import dispatch_notification, get_effective_channels

logger = logging.getLogger("creatorconnect.jobs")
DEFAULT_READ_NOTIFICATION_RETENTION_DAYS: Final[int] = 90


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def send_due_soon_reminders(
    db: DbSession,
    *,
    settings: Settings | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    """Send idempotent due-soon reminders for tasks (24h) and milestones (48h)."""
    current = now or _utcnow()
    today = current.date()
    task_cutoff = today + timedelta(days=1)
    milestone_cutoff = today + timedelta(days=2)

    active_projects = {
        p.id: p
        for p in db.scalars(select(Project).where(Project.deleted_at.is_(None))).all()
        if p.status in {"open", "in_progress"}
    }
    if not active_projects:
        return {"task_reminders": 0, "milestone_reminders": 0}

    existing_notifs = list(db.scalars(select(Notification)).all())
    existing_keys = {
        (n.user_id, str((n.data or {}).get("dedup_key", "")))
        for n in existing_notifs
        if (n.data or {}).get("dedup_key")
    }

    task_reminders = 0
    for task in db.scalars(select(Task)).all():
        project = active_projects.get(task.project_id)
        if project is None or task.status == "done" or task.assignee_id is None:
            continue
        if task.due_date is None or not (today <= task.due_date <= task_cutoff):
            continue

        dedup_key = f"task.due_soon:{task.id}:{task.due_date.isoformat()}"
        if (task.assignee_id, dedup_key) in existing_keys:
            continue

        notif = dispatch_notification(
            db,
            user_id=task.assignee_id,
            notif_type="task.due_soon",
            title=f'Task due soon on "{project.title}"',
            body=f'"{task.title}" is due on {task.due_date.isoformat()}.',
            link=f"/workspace/{project.id}/tasks",
            data={
                "project_id": str(project.id),
                "task_id": str(task.id),
                "dedup_key": dedup_key,
            },
            settings=settings,
        )
        if notif is not None:
            existing_keys.add((task.assignee_id, dedup_key))
            task_reminders += 1

    members_by_project: dict[uuid.UUID, set[uuid.UUID]] = {}
    for proj_id, proj in active_projects.items():
        members_by_project[proj_id] = {proj.owner_id}
    for m in db.scalars(select(Membership)).all():
        if m.left_at is None and m.project_id in members_by_project:
            members_by_project[m.project_id].add(m.user_id)

    milestone_reminders = 0
    for ms in db.scalars(select(Milestone)).all():
        project = active_projects.get(ms.project_id)
        if project is None or ms.status != "open" or ms.due_date is None:
            continue
        if not (today <= ms.due_date <= milestone_cutoff):
            continue

        dedup_key = f"milestone.due_soon:{ms.id}:{ms.due_date.isoformat()}"
        for member_id in members_by_project.get(project.id, set()):
            if (member_id, dedup_key) in existing_keys:
                continue
            notif = dispatch_notification(
                db,
                user_id=member_id,
                notif_type="milestone.due_soon",
                title=f'Milestone due soon on "{project.title}"',
                body=f'Milestone "{ms.title}" is due on {ms.due_date.isoformat()}.',
                link=f"/workspace/{project.id}/milestones",
                data={
                    "project_id": str(project.id),
                    "milestone_id": str(ms.id),
                    "dedup_key": dedup_key,
                },
                settings=settings,
            )
            if notif is not None:
                existing_keys.add((member_id, dedup_key))
                milestone_reminders += 1

    if task_reminders > 0 or milestone_reminders > 0:
        db.commit()

    return {
        "task_reminders": task_reminders,
        "milestone_reminders": milestone_reminders,
    }


def send_daily_digests(
    db: DbSession,
    *,
    settings: Settings,
    now: datetime | None = None,
) -> int:
    """Aggregate unsent digest-eligible unread notifications into one daily email per user."""
    _ = now or _utcnow()
    all_unread = db.scalars(select(Notification).where(Notification.read_at.is_(None))).all()

    by_user: dict[uuid.UUID, list[Notification]] = {}
    for notif in all_unread:
        meta = notif.data or {}
        if meta.get("email_mode") == "digest" and meta.get("digest_sent") is False:
            by_user.setdefault(notif.user_id, []).append(notif)

    sent_users = 0
    base = settings.frontend_public_url.rstrip("/")
    for user_id, items in by_user.items():
        user = db.scalar(select(User).where(User.id == user_id))
        if user is None or not user.is_active or user.deleted_at is not None:
            continue

        profile = db.scalar(select(Profile).where(Profile.user_id == user_id))
        eligible: list[Notification] = []
        for item in items:
            _in_app, email_enabled, _spec = get_effective_channels(
                db,
                user_id=user_id,
                notif_type=item.type,
            )
            if email_enabled:
                eligible.append(item)

        if eligible:
            summary_lines = [f"• {n.title}: {n.body}" for n in eligible[:15]]
            if len(eligible) > 15:
                summary_lines.append(f"...and {len(eligible) - 15} more updates.")
            payload = render_branded_email(
                to_email=user.email,
                subject=f"Your CreatorConnect daily digest ({len(eligible)} update(s))",
                headline=f"{len(eligible)} new workspace update(s)",
                greeting_name=profile.full_name if profile else "there",
                paragraphs=[
                    "Here is a quick summary of your recent tasks, mentions, and reminders:",
                    *summary_lines,
                ],
                action_label="Open notifications",
                action_url=f"{base}/notifications",
                settings=settings,
                is_security=False,
            )
            enqueue_email_delivery(payload, settings)
            sent_users += 1

        for item in items:
            updated_meta = dict(item.data or {})
            updated_meta["digest_sent"] = True
            item.data = updated_meta

    if by_user:
        db.commit()
    return sent_users


def purge_expired_tokens_and_old_notifications(
    db: DbSession,
    *,
    now: datetime | None = None,
    read_retention_days: int = DEFAULT_READ_NOTIFICATION_RETENTION_DAYS,
) -> dict[str, int]:
    """Delete expired/used auth tokens and read notifications older than ~90 days."""
    current = now or _utcnow()
    cutoff = current - timedelta(days=read_retention_days)

    verify_rows = [
        row
        for row in db.scalars(select(EmailVerificationToken)).all()
        if _as_utc(row.expires_at) <= current or row.used_at is not None
    ]
    for verify_row in verify_rows:
        db.execute(delete(EmailVerificationToken).where(EmailVerificationToken.id == verify_row.id))

    reset_rows = [
        row
        for row in db.scalars(select(PasswordResetToken)).all()
        if _as_utc(row.expires_at) <= current or row.used_at is not None
    ]
    for reset_row in reset_rows:
        db.execute(delete(PasswordResetToken).where(PasswordResetToken.id == reset_row.id))

    old_notifs = [
        row
        for row in db.scalars(select(Notification)).all()
        if row.read_at is not None and _as_utc(row.read_at) <= cutoff
    ]
    for notif_row in old_notifs:
        db.execute(delete(Notification).where(Notification.id == notif_row.id))

    if verify_rows or reset_rows or old_notifs:
        db.commit()

    return {
        "expired_verification_tokens": len(verify_rows),
        "expired_reset_tokens": len(reset_rows),
        "purged_notifications": len(old_notifs),
    }


def finalize_deactivated_accounts(
    db: DbSession,
    *,
    now: datetime | None = None,
) -> int:
    """Anonymize and disable accounts whose deletion cooling-off window has elapsed."""
    current = now or _utcnow()
    users = list(db.scalars(select(User)).all())
    finalized = 0

    for user in users:
        if user.deleted_at is not None or user.deletion_scheduled_at is None:
            continue
        if _as_utc(user.deletion_scheduled_at) > current:
            continue

        user.deleted_at = current
        user.is_active = False
        user.email = f"deleted+{user.id.hex}@deleted.invalid"
        user.updated_at = current

        profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
        if profile is not None:
            profile.full_name = "Deleted User"
            profile.headline = None
            profile.bio = None
            profile.location = None
            profile.avatar_url = None
            profile.links = {}
            profile.open_to_collaborate = False
            profile.updated_at = current

        sessions = db.scalars(select(RefreshSession).where(RefreshSession.user_id == user.id)).all()
        for session_row in sessions:
            if session_row.revoked_at is None:
                session_row.revoked_at = current

        db.add(
            AuditLog(
                id=uuid.uuid4(),
                actor_id=None,
                action="account.deletion_finalized",
                target_type="user",
                target_id=str(user.id),
                metadata_json={"finalized_at": current.isoformat()},
            )
        )
        finalized += 1

    if finalized > 0:
        db.commit()
    return finalized


def run_scheduled_maintenance() -> dict[str, object]:
    """Entry point running all Phase 10 idempotent maintenance jobs sequentially."""
    settings = get_settings()
    session = get_session_factory()()
    try:
        reminders = send_due_soon_reminders(session, settings=settings)
        digests = send_daily_digests(session, settings=settings)
        purged = purge_expired_tokens_and_old_notifications(session)
        finalized = finalize_deactivated_accounts(session)
        summary: dict[str, object] = {
            "reminders": reminders,
            "digests_sent": digests,
            "purged": purged,
            "accounts_finalized": finalized,
        }
        logger.info("scheduled_maintenance_completed", extra={"summary": summary})
        return summary
    finally:
        session.close()
