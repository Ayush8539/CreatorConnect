from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Any, Final

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Response
from jwt import InvalidTokenError
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession
from starlette.requests import Request

from app.core.config import Settings
from app.core.errors import AppError

ACCESS_COOKIE_NAME: Final[str] = "cc_access_token"
REFRESH_COOKIE_NAME: Final[str] = "cc_refresh_token"
JWT_ALGORITHM: Final[str] = "HS256"

PASSWORD_MIN_LENGTH: Final[int] = 10
PASSWORD_MAX_LENGTH: Final[int] = 128

COMMON_PASSWORDS: Final[frozenset[str]] = frozenset(
    {
        "1234567890",
        "123456789a",
        "1234567890a",
        "0123456789",
        "password12",
        "password123",
        "password1234",
        "passw0rd123",
        "qwerty1234",
        "qwerty12345",
        "letmein1234",
        "welcome1234",
        "admin12345",
        "creatorconnect",
        "creatorconnect1",
        "creatorconnect123",
        "changeme123",
        "iloveyou123",
        "sunshine123",
        "princess123",
        "football123",
        "abc1234567",
        "asdfghjkl1",
    }
)

_PASSWORD_HASHER: Final[PasswordHasher] = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)


@dataclass(frozen=True)
class AccessTokenClaims:
    """Validated JWT claims extracted from an access token cookie."""

    user_id: uuid.UUID
    role: str
    issued_at: datetime
    expires_at: datetime


@lru_cache(maxsize=1)
def _get_dummy_password_hash() -> str:
    """Precomputed Argon2id hash used for equal-time checks on missing emails."""
    return _PASSWORD_HASHER.hash("DummyTimingEqualizer!2026")


def get_current_user_id_for_logging(request: Request) -> str | None:
    """Return authenticated user ID from request state when resolved."""
    user_id = getattr(request.state, "user_id", None)
    return str(user_id) if user_id is not None else None


def validate_password_strength(
    password: str,
    *,
    email: str | None = None,
    full_name: str | None = None,
) -> list[str]:
    """Return validation failure messages if password violates Phase 4 strength policy."""
    errors: list[str] = []
    if len(password) < PASSWORD_MIN_LENGTH:
        errors.append(f"Password must be at least {PASSWORD_MIN_LENGTH} characters long.")
    if len(password) > PASSWORD_MAX_LENGTH:
        errors.append(f"Password cannot exceed {PASSWORD_MAX_LENGTH} characters.")
    if not any(ch.isalpha() for ch in password):
        errors.append("Password must include at least one letter.")
    if not any(ch.isdigit() for ch in password):
        errors.append("Password must include at least one digit.")

    lowered = password.lower()
    if lowered in COMMON_PASSWORDS:
        errors.append("Password is too common. Choose a less predictable passphrase.")

    if email:
        local_part = email.strip().lower().split("@", 1)[0]
        if len(local_part) >= 4 and local_part in lowered:
            errors.append("Password must not contain your email address.")

    if full_name:
        tokens = [part.lower() for part in re.split(r"\s+", full_name.strip()) if len(part) >= 4]
        if any(token in lowered for token in tokens):
            errors.append("Password must not contain your name.")

    return errors


def hash_password(password: str) -> str:
    """Hash a plaintext password with Argon2id."""
    return _PASSWORD_HASHER.hash(password)


def verify_password(password: str, password_hash: str) -> tuple[bool, bool]:
    """Verify plaintext password against Argon2id hash -> (is_valid, needs_rehash)."""
    try:
        verified = _PASSWORD_HASHER.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False, False
    if not verified:
        return False, False
    return True, _PASSWORD_HASHER.check_needs_rehash(password_hash)


def verify_password_dummy(password: str) -> None:
    """Run an equal-cost Argon2id verification to mitigate account enumeration timing."""
    try:
        _PASSWORD_HASHER.verify(_get_dummy_password_hash(), password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return


def generate_opaque_token() -> str:
    """Generate a high-entropy URL-safe opaque token (refresh / verification / reset)."""
    return secrets.token_urlsafe(48)


def hash_opaque_token(token: str) -> str:
    """Hash an opaque token with SHA-256 hex digest before DB lookup/storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_access_token(
    *,
    user_id: uuid.UUID,
    role: str,
    settings: Settings,
    now: datetime | None = None,
) -> str:
    """Create a short-lived signed HS256 JWT access token."""
    issued = now or datetime.now(UTC)
    expires = issued + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "type": "access",
        "jti": str(uuid.uuid4()),
        "iat": int(issued.timestamp()),
        "exp": int(expires.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str, settings: Settings) -> AccessTokenClaims:
    """Verify and decode an access JWT; raise AppError(401) if invalid or expired."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "role", "type", "exp", "iat"]},
        )
    except InvalidTokenError as exc:
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Authentication session is invalid or has expired.",
        ) from exc

    if payload.get("type") != "access":
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Invalid authentication token type.",
        )

    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Invalid authentication subject.",
        ) from exc

    return AccessTokenClaims(
        user_id=user_id,
        role=str(payload["role"]),
        issued_at=datetime.fromtimestamp(int(payload["iat"]), tz=UTC),
        expires_at=datetime.fromtimestamp(int(payload["exp"]), tz=UTC),
    )


def refresh_cookie_path(settings: Settings) -> str:
    """Restrict refresh cookie scope to /api/v1/auth routes only."""
    return f"{settings.api_v1_prefix.rstrip('/')}/auth"


def set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    settings: Settings,
) -> None:
    """Attach httpOnly access and path-restricted refresh cookies."""
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        max_age=settings.access_token_expire_minutes * 60,
        path="/",
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        httponly=True,
        samesite=settings.cookie_samesite,
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.refresh_token_expire_days * 86400,
        path=refresh_cookie_path(settings),
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        httponly=True,
        samesite=settings.cookie_samesite,
    )


def clear_auth_cookies(response: Response, settings: Settings) -> None:
    """Expire both access and refresh httpOnly cookies."""
    response.delete_cookie(
        key=ACCESS_COOKIE_NAME,
        path="/",
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        httponly=True,
        samesite=settings.cookie_samesite,
    )
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=refresh_cookie_path(settings),
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        httponly=True,
        samesite=settings.cookie_samesite,
    )


def summarize_user_agent(user_agent: str | None) -> str:
    """Return a clean human-readable device summary from a User-Agent string."""
    if not user_agent or not user_agent.strip():
        return "Unknown browser or API client"

    ua = user_agent
    browser = "Browser"
    if "Edg/" in ua:
        browser = "Microsoft Edge"
    elif "Firefox/" in ua:
        browser = "Firefox"
    elif "Chrome/" in ua and "Chromium" not in ua:
        browser = "Chrome"
    elif "Safari/" in ua and "Chrome/" not in ua:
        browser = "Safari"
    elif "curl/" in ua.lower():
        browser = "curl CLI"
    elif "testclient" in ua.lower() or "httpx" in ua.lower():
        browser = "Test client"

    os_name = "Unknown OS"
    if "Windows" in ua:
        os_name = "Windows"
    elif "Mac OS X" in ua or "Macintosh" in ua:
        os_name = "macOS"
    elif "Android" in ua:
        os_name = "Android"
    elif "iPhone" in ua or "iPad" in ua:
        os_name = "iOS"
    elif "Linux" in ua:
        os_name = "Linux"

    return f"{browser} on {os_name}"


def generate_unique_username(db: DbSession, *, full_name: str, email: str) -> str:
    """Generate a unique lowercase handle matching ^[a-z0-9_-]{3,30}$ from name or email."""
    from app.models.profile import Profile

    source = full_name.strip().lower() or email.split("@", 1)[0].lower()
    slug = re.sub(r"[^a-z0-9_-]+", "_", source).strip("_-")
    if len(slug) < 3:
        slug = f"{slug}creator"[:12]

    base = slug[:22]
    candidate = base
    for attempt in range(20):
        exists = db.scalar(
            select(Profile.id).where(func.lower(Profile.username) == candidate.lower())
        )
        if exists is None:
            return candidate
        suffix = f"_{secrets.randbelow(9000) + 1000}" if attempt > 0 else "_1"
        candidate = f"{base[: 30 - len(suffix)]}{suffix}"

    return f"{base[:20]}_{uuid.uuid4().hex[:8]}"
