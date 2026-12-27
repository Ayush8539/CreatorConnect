from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class _StrictAuthSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class RegisterRequest(_StrictAuthSchema):
    """Account registration payload."""

    full_name: str = Field(..., min_length=2, max_length=60)
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("full_name")
    @classmethod
    def validate_full_name_non_blank(cls, value: str) -> str:
        collapsed = " ".join(value.split())
        if len(collapsed) < 2:
            raise ValueError("Full name must contain at least 2 characters.")
        return collapsed


class LoginRequest(_StrictAuthSchema):
    """Sign-in credentials payload."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class VerifyEmailRequest(_StrictAuthSchema):
    """Email verification token confirmation payload."""

    token: str = Field(..., min_length=16, max_length=256)


class ForgotPasswordRequest(_StrictAuthSchema):
    """Password reset request payload."""

    email: EmailStr


class ResetPasswordRequest(_StrictAuthSchema):
    """Single-use token password reset payload."""

    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=1, max_length=128)


class ChangePasswordRequest(_StrictAuthSchema):
    """Authenticated password update payload."""

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=1, max_length=128)


class ChangeEmailRequest(_StrictAuthSchema):
    """Authenticated email change request requiring password verification."""

    password: str = Field(..., min_length=1, max_length=128)
    new_email: EmailStr


class DeleteAccountRequest(_StrictAuthSchema):
    """Account deactivation (14-day cooling-off) or immediate anonymization payload."""

    password: str = Field(..., min_length=1, max_length=128)
    cooling_off: bool = True


class AuthUserProfileSummary(BaseModel):
    """Embedded creator profile summary returned alongside authenticated user."""

    username: str
    full_name: str
    avatar_url: str | None = None
    profile_completeness: int


class AuthUserResponse(BaseModel):
    """Authenticated user account payload."""

    id: uuid.UUID
    email: str
    role: str
    is_verified: bool
    email_verified_at: datetime | None = None
    deletion_scheduled_at: datetime | None = None
    last_login_at: datetime | None = None
    created_at: datetime
    profile: AuthUserProfileSummary


class MessageResponse(BaseModel):
    """Generic status confirmation message payload."""

    message: str


class SessionInfoResponse(BaseModel):
    """Active refresh token session entry for device/session management."""

    id: uuid.UUID
    device: str
    ip_address: str | None = None
    created_at: datetime
    last_active_at: datetime
    expires_at: datetime
    is_current: bool


class SessionListResponse(BaseModel):
    """List of active sessions for the signed-in account."""

    items: list[SessionInfoResponse]
    total: int
