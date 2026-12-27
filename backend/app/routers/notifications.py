from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.dependencies import get_current_user, get_db
from app.models.identity import User
from app.schemas.notifications import (
    MarkAllReadResponse,
    NotificationFilter,
    NotificationItemResponse,
    NotificationListResponse,
    NotificationPreferencesResponse,
    NotificationPreferencesUpdateRequest,
    UnreadCountResponse,
    UnsubscribeResponse,
)
from app.services.notifications import (
    apply_unsubscribe_token,
    get_preferences,
    get_unread_count,
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    update_preferences,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=NotificationListResponse)
def get_notifications_route(
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
    filter_mode: Annotated[NotificationFilter, Query(alias="filter")] = "all",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 20,
) -> NotificationListResponse:
    """List the signed-in user's notifications newest first."""
    return list_notifications(
        db,
        user=user,
        filter_mode=filter_mode,
        page=page,
        page_size=page_size,
    )


@router.get("/unread-count", response_model=UnreadCountResponse)
def get_unread_count_route(
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> UnreadCountResponse:
    """Return unread count for lightweight top-bar bell polling."""
    return get_unread_count(db, user=user)


@router.post("/read-all", response_model=MarkAllReadResponse)
def mark_all_read_route(
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> MarkAllReadResponse:
    """Mark every unread notification read for the signed-in user."""
    return mark_all_notifications_read(db, user=user)


@router.get("/preferences", response_model=NotificationPreferencesResponse)
def get_preferences_route(
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> NotificationPreferencesResponse:
    """Return all catalog notification events and the user's current toggles."""
    return get_preferences(db, user=user)


@router.put("/preferences", response_model=NotificationPreferencesResponse)
def update_preferences_route(
    payload: NotificationPreferencesUpdateRequest,
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> NotificationPreferencesResponse:
    """Update per-event notification preferences while preserving mandatory security email."""
    return update_preferences(db, user=user, payload=payload)


@router.get("/unsubscribe", response_model=UnsubscribeResponse)
def unsubscribe_route(
    token: Annotated[str, Query(min_length=8)],
    db: Annotated[DbSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UnsubscribeResponse:
    """One-click HMAC-signed email unsubscribe for non-security notification types."""
    return apply_unsubscribe_token(db, token=token, settings=settings)


@router.post("/{notification_id}/read", response_model=NotificationItemResponse)
def mark_read_route(
    notification_id: uuid.UUID,
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> NotificationItemResponse:
    """Mark a single notification read (idempotent)."""
    return mark_notification_read(db, user=user, notification_id=notification_id)
