from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

NotificationFilter = Literal["all", "unread"]


class NotificationItemResponse(BaseModel):
    """Single in-app notification row."""

    id: uuid.UUID
    type: str
    category: str
    title: str
    body: str
    link: str | None = None
    data: dict[str, Any] = Field(default_factory=dict)
    read_at: datetime | None = None
    created_at: datetime


class NotificationListResponse(BaseModel):
    """Paginated notification inbox response."""

    items: list[NotificationItemResponse] = Field(default_factory=list)
    total: int = 0
    unread_count: int = 0
    page: int = 1
    page_size: int = 20


class UnreadCountResponse(BaseModel):
    """Lightweight polling payload for top-bar bell badge."""

    unread_count: int = 0


class MarkAllReadResponse(BaseModel):
    """Summary returned after marking all unread notifications read."""

    updated_count: int = 0


class NotificationPreferenceItem(BaseModel):
    """Per-event-type delivery preference paired with catalog metadata."""

    type: str
    label: str
    description: str
    category: str
    default_in_app: bool
    default_email: bool
    email_mode: Literal["immediate", "digest", "none"]
    in_app: bool
    email: bool
    email_locked: bool = False


class NotificationPreferencesResponse(BaseModel):
    """All configurable notification preferences for the signed-in user."""

    items: list[NotificationPreferenceItem] = Field(default_factory=list)


class NotificationPreferenceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(min_length=1, max_length=60)
    in_app: bool
    email: bool


class NotificationPreferencesUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preferences: list[NotificationPreferenceUpdate] = Field(min_length=1)


class UnsubscribeResponse(BaseModel):
    """Confirmation returned after clicking a signed one-click email unsubscribe link."""

    event_type: str
    label: str
    email_enabled: bool
    message: str
