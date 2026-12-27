from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final, Literal

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings
from app.core.errors import AppError
from app.models.engagement import Notification, NotificationPreference
from app.models.identity import User
from app.models.profile import Profile
from app.schemas.notifications import (
    MarkAllReadResponse,
    NotificationItemResponse,
    NotificationListResponse,
    NotificationPreferenceItem,
    NotificationPreferencesResponse,
    NotificationPreferencesUpdateRequest,
    UnreadCountResponse,
    UnsubscribeResponse,
)
from app.services.email import (
    enqueue_email_delivery,
    generate_unsubscribe_token,
    render_branded_email,
    verify_unsubscribe_token,
)

EmailDeliveryMode = Literal["immediate", "digest", "none"]

_MENTION_RE = re.compile(r"(?<![\w@])@([a-zA-Z0-9_]{3,30})")


@dataclass(frozen=True)
class NotificationEventSpec:
    """Catalog metadata and default delivery channels for a notification event type."""

    type: str
    label: str
    description: str
    category: str
    default_in_app: bool
    default_email: bool
    email_mode: EmailDeliveryMode
    email_locked: bool = False


EVENT_CATALOG: Final[tuple[NotificationEventSpec, ...]] = (
    NotificationEventSpec(
        type="application.submitted",
        label="Application received",
        description="When someone applies to one of your open project roles.",
        category="Applications",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="application.accepted",
        label="Application accepted",
        description="When a project owner accepts you onto their team.",
        category="Applications",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="application.rejected",
        label="Application declined",
        description="When an owner declines or closes a role you applied to.",
        category="Applications",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="application.withdrawn",
        label="Application withdrawn",
        description="When an applicant withdraws a pending application.",
        category="Applications",
        default_in_app=True,
        default_email=False,
        email_mode="none",
    ),
    NotificationEventSpec(
        type="invitation.received",
        label="Invitation received",
        description="When an owner directly invites you to join a project role.",
        category="Invitations",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="invitation.response",
        label="Invitation accepted or declined",
        description="When an invited creator responds to your invitation.",
        category="Invitations",
        default_in_app=True,
        default_email=False,
        email_mode="none",
    ),
    NotificationEventSpec(
        type="membership.changed",
        label="Team membership updates",
        description="When members join, leave, or are removed from a team.",
        category="Team",
        default_in_app=True,
        default_email=False,
        email_mode="none",
    ),
    NotificationEventSpec(
        type="membership.removed",
        label="Removed from project",
        description="When an owner removes you from a project team.",
        category="Team",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="task.assigned",
        label="Task assigned",
        description="When a workspace task is assigned to you.",
        category="Workspace",
        default_in_app=True,
        default_email=True,
        email_mode="digest",
    ),
    NotificationEventSpec(
        type="task.due_soon",
        label="Task due soon (24h)",
        description="Reminder when a task assigned to you is due within 24 hours.",
        category="Workspace",
        default_in_app=True,
        default_email=True,
        email_mode="digest",
    ),
    NotificationEventSpec(
        type="mention.created",
        label="@username mentions",
        description="When a teammate mentions you in a task comment or discussion.",
        category="Workspace",
        default_in_app=True,
        default_email=True,
        email_mode="digest",
    ),
    NotificationEventSpec(
        type="discussion.announcement",
        label="Team announcements",
        description="When a project owner posts an announcement thread.",
        category="Workspace",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="milestone.due_soon",
        label="Milestone due soon",
        description="Reminder when an open project milestone approaches its due date.",
        category="Workspace",
        default_in_app=True,
        default_email=False,
        email_mode="none",
    ),
    NotificationEventSpec(
        type="project.completed",
        label="Project completed & review prompt",
        description="Prompts collaborators to submit peer reviews and update portfolios.",
        category="Projects",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
    ),
    NotificationEventSpec(
        type="security.alert",
        label="Security alerts",
        description="New logins, password changes, and account safety alerts.",
        category="Security",
        default_in_app=True,
        default_email=True,
        email_mode="immediate",
        email_locked=True,
    ),
    NotificationEventSpec(
        type="report.outcome",
        label="Report outcomes",
        description="Updates when moderators resolve a report you submitted.",
        category="Safety",
        default_in_app=True,
        default_email=False,
        email_mode="none",
    ),
)

CATALOG_BY_TYPE: Final[dict[str, NotificationEventSpec]] = {
    spec.type: spec for spec in EVENT_CATALOG
}

# Normalize granular runtime notification types onto canonical preference keys.
TYPE_TO_PREFERENCE_KEY: Final[dict[str, str]] = {
    "application.auto_rejected": "application.rejected",
    "role.deleted": "application.rejected",
    "project.archived": "application.rejected",
    "invitation.accepted": "invitation.response",
    "invitation.declined": "invitation.response",
    "invitation.cancelled": "invitation.response",
    "team.member_added": "membership.changed",
    "membership.left": "membership.changed",
    "project.ownership_transferred": "membership.changed",
    "task.commented": "mention.created",
    "discussion.replied": "mention.created",
    "project.updated": "discussion.announcement",
    "security.new_login": "security.alert",
    "security.password_changed": "security.alert",
}


def _utcnow() -> datetime:
    return datetime.now(UTC)


def resolve_preference_spec(notif_type: str) -> NotificationEventSpec:
    canonical = TYPE_TO_PREFERENCE_KEY.get(notif_type, notif_type)
    spec = CATALOG_BY_TYPE.get(canonical)
    if spec is not None:
        return spec
    return NotificationEventSpec(
        type=notif_type,
        label=notif_type.replace(".", " ").replace("_", " ").title(),
        description="Platform activity update.",
        category="General",
        default_in_app=True,
        default_email=False,
        email_mode="none",
    )


def get_effective_channels(
    db: DbSession,
    *,
    user_id: uuid.UUID,
    notif_type: str,
) -> tuple[bool, bool, NotificationEventSpec]:
    """Resolve (in_app_enabled, email_enabled, spec) honoring user overrides and locks."""
    spec = resolve_preference_spec(notif_type)
    pref = db.scalar(
        select(NotificationPreference).where(
            NotificationPreference.user_id == user_id,
            NotificationPreference.type == spec.type,
        )
    )
    in_app = pref.in_app if pref is not None else spec.default_in_app
    email = pref.email if pref is not None else spec.default_email
    if spec.email_locked:
        email = True
    return in_app, email, spec


def dispatch_notification(
    db: DbSession,
    *,
    user_id: uuid.UUID,
    notif_type: str,
    title: str,
    body: str,
    link: str | None = None,
    data: dict[str, Any] | None = None,
    settings: Settings | None = None,
    action_label: str = "Open in CreatorConnect",
    force_immediate_email: bool = False,
) -> Notification | None:
    """Create in-app notification and enqueue email respecting user preferences."""
    in_app_enabled, email_enabled, spec = get_effective_channels(
        db,
        user_id=user_id,
        notif_type=notif_type,
    )
    payload_data = dict(data or {})
    if email_enabled and spec.email_mode == "digest" and not force_immediate_email:
        payload_data.setdefault("email_mode", "digest")
        payload_data.setdefault("digest_sent", False)

    notification: Notification | None = None
    if in_app_enabled:
        notification = Notification(
            id=uuid.uuid4(),
            user_id=user_id,
            type=notif_type,
            title=title[:160],
            body=body[:500],
            link=link[:300] if link else None,
            data=payload_data,
            read_at=None,
        )
        db.add(notification)

    should_send_immediate = (
        settings is not None
        and email_enabled
        and (spec.email_locked or spec.email_mode == "immediate" or force_immediate_email)
    )
    if should_send_immediate and settings is not None:
        user = db.scalar(select(User).where(User.id == user_id))
        profile = db.scalar(select(Profile).where(Profile.user_id == user_id))
        if user is not None and user.is_active and user.deleted_at is None:
            base = settings.frontend_public_url.rstrip("/")
            action_url = f"{base}{link}" if link and link.startswith("/") else (link or base)
            unsub_url: str | None = None
            if not spec.email_locked:
                token = generate_unsubscribe_token(
                    user_id=user.id,
                    event_type=spec.type,
                    settings=settings,
                )
                unsub_url = f"{base}/api/v1/notifications/unsubscribe?token={token}"
            email_payload = render_branded_email(
                to_email=user.email,
                subject=title,
                headline=title,
                greeting_name=profile.full_name if profile else "there",
                paragraphs=[body],
                action_label=action_label,
                action_url=action_url,
                settings=settings,
                unsubscribe_url=unsub_url,
                is_security=spec.email_locked,
            )
            enqueue_email_delivery(email_payload, settings)

    return notification


def extract_mentioned_usernames(text: str) -> set[str]:
    """Extract unique lowercase @usernames from comment or discussion markdown."""
    return {match.group(1).lower() for match in _MENTION_RE.finditer(text)}


def _serialize_notification(row: Notification) -> NotificationItemResponse:
    spec = resolve_preference_spec(row.type)
    return NotificationItemResponse(
        id=row.id,
        type=row.type,
        category=spec.category,
        title=row.title,
        body=row.body,
        link=row.link,
        data=dict(row.data or {}),
        read_at=row.read_at,
        created_at=row.created_at,
    )


def list_notifications(
    db: DbSession,
    *,
    user: User,
    filter_mode: str = "all",
    page: int = 1,
    page_size: int = 20,
) -> NotificationListResponse:
    """List user notifications newest first with All/Unread filtering and pagination."""
    all_rows = list(db.scalars(select(Notification).where(Notification.user_id == user.id)).all())
    unread_count = sum(1 for row in all_rows if row.read_at is None)

    filtered = [row for row in all_rows if filter_mode != "unread" or row.read_at is None]
    filtered.sort(key=lambda row: row.created_at, reverse=True)

    total = len(filtered)
    start = max(0, (page - 1) * page_size)
    paged = filtered[start : start + page_size]

    return NotificationListResponse(
        items=[_serialize_notification(row) for row in paged],
        total=total,
        unread_count=unread_count,
        page=page,
        page_size=page_size,
    )


def get_unread_count(db: DbSession, *, user: User) -> UnreadCountResponse:
    """Return unread notification count for lightweight header bell polling."""
    unread_rows = db.scalars(
        select(Notification).where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
        )
    ).all()
    return UnreadCountResponse(unread_count=len(unread_rows))


def mark_notification_read(
    db: DbSession,
    *,
    user: User,
    notification_id: uuid.UUID,
) -> NotificationItemResponse:
    """Mark one notification read (idempotent)."""
    row = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
    )
    if row is None:
        raise AppError(status_code=404, code="not_found", message="Notification not found.")

    if row.read_at is None:
        row.read_at = _utcnow()
        row.updated_at = row.read_at
        db.commit()
    return _serialize_notification(row)


def mark_all_notifications_read(
    db: DbSession,
    *,
    user: User,
) -> MarkAllReadResponse:
    """Mark every unread notification for the signed-in user as read."""
    now = _utcnow()
    unread_rows = db.scalars(
        select(Notification).where(
            Notification.user_id == user.id,
            Notification.read_at.is_(None),
        )
    ).all()
    for row in unread_rows:
        row.read_at = now
        row.updated_at = now
    if unread_rows:
        db.commit()
    return MarkAllReadResponse(updated_count=len(unread_rows))


def get_preferences(db: DbSession, *, user: User) -> NotificationPreferencesResponse:
    """Return every catalog event paired with the user's effective in-app and email toggles."""
    saved_rows = db.scalars(
        select(NotificationPreference).where(NotificationPreference.user_id == user.id)
    ).all()
    saved_by_type = {row.type: row for row in saved_rows}

    items: list[NotificationPreferenceItem] = []
    for spec in EVENT_CATALOG:
        saved = saved_by_type.get(spec.type)
        items.append(
            NotificationPreferenceItem(
                type=spec.type,
                label=spec.label,
                description=spec.description,
                category=spec.category,
                default_in_app=spec.default_in_app,
                default_email=spec.default_email,
                email_mode=spec.email_mode,
                in_app=saved.in_app if saved is not None else spec.default_in_app,
                email=True
                if spec.email_locked
                else (saved.email if saved is not None else spec.default_email),
                email_locked=spec.email_locked,
            )
        )
    return NotificationPreferencesResponse(items=items)


def update_preferences(
    db: DbSession,
    *,
    user: User,
    payload: NotificationPreferencesUpdateRequest,
) -> NotificationPreferencesResponse:
    """Upsert per-event notification preferences, preserving mandatory security email delivery."""
    saved_rows = db.scalars(
        select(NotificationPreference).where(NotificationPreference.user_id == user.id)
    ).all()
    saved_by_type = {row.type: row for row in saved_rows}
    now = _utcnow()

    for update in payload.preferences:
        spec = CATALOG_BY_TYPE.get(update.type)
        if spec is None:
            raise AppError(
                status_code=422,
                code="unknown_event_type",
                message=f"Unknown notification event type: {update.type}",
            )
        effective_email = True if spec.email_locked else update.email
        existing = saved_by_type.get(spec.type)
        if existing is not None:
            existing.in_app = update.in_app
            existing.email = effective_email
            existing.updated_at = now
        else:
            row = NotificationPreference(
                id=uuid.uuid4(),
                user_id=user.id,
                type=spec.type,
                in_app=update.in_app,
                email=effective_email,
            )
            db.add(row)
            saved_by_type[spec.type] = row

    db.commit()
    return get_preferences(db, user=user)


def apply_unsubscribe_token(
    db: DbSession,
    *,
    token: str,
    settings: Settings,
) -> UnsubscribeResponse:
    """Verify HMAC token and disable email delivery for a non-security notification type."""
    decoded = verify_unsubscribe_token(token, settings)
    if decoded is None:
        raise AppError(
            status_code=400,
            code="invalid_unsubscribe_token",
            message="Unsubscribe link is invalid or corrupted.",
        )
    user_id, event_type = decoded
    spec = CATALOG_BY_TYPE.get(event_type)
    if spec is None:
        raise AppError(
            status_code=404,
            code="not_found",
            message="Notification preference type not found.",
        )
    if spec.email_locked:
        raise AppError(
            status_code=409,
            code="security_email_required",
            message="Mandatory security emails cannot be unsubscribed.",
        )

    existing = db.scalar(
        select(NotificationPreference).where(
            NotificationPreference.user_id == user_id,
            NotificationPreference.type == spec.type,
        )
    )
    now = _utcnow()
    if existing is not None:
        existing.email = False
        existing.updated_at = now
    else:
        db.add(
            NotificationPreference(
                id=uuid.uuid4(),
                user_id=user_id,
                type=spec.type,
                in_app=spec.default_in_app,
                email=False,
            )
        )
    db.commit()
    return UnsubscribeResponse(
        event_type=spec.type,
        label=spec.label,
        email_enabled=False,
        message=f"Email alerts disabled for {spec.label}.",
    )
