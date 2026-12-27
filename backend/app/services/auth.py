from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings
from app.core.errors import AppError, ErrorDetail
from app.core.rate_limit import auth_rate_limiter
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    generate_unique_username,
    hash_opaque_token,
    hash_password,
    summarize_user_agent,
    validate_password_strength,
    verify_password,
    verify_password_dummy,
)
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
from app.schemas.auth import (
    AuthUserProfileSummary,
    AuthUserResponse,
    ChangeEmailRequest,
    ChangePasswordRequest,
    DeleteAccountRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    SessionInfoResponse,
    SessionListResponse,
)
from app.services.email import (
    send_email_change_verification,
    send_password_reset_email,
    send_security_alert_email,
    send_verification_email,
)


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _ensure_tz_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _assert_strong_password(
    password: str,
    *,
    email: str | None,
    full_name: str | None,
    field: str,
) -> None:
    issues = validate_password_strength(password, email=email, full_name=full_name)
    if issues:
        raise AppError(
            status_code=422,
            code="validation_error",
            message="Password does not meet security requirements.",
            details=[ErrorDetail(field=field, message=issue) for issue in issues],
        )


def _record_audit(
    db: DbSession,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    target_type: str,
    target_id: str | None = None,
    metadata: dict[str, object] | None = None,
) -> None:
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            actor_id=actor_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            metadata_json=metadata or {},
        )
    )


def build_auth_user_response(db: DbSession, user: User) -> AuthUserResponse:
    """Serialize ``User`` together with its profile summary."""
    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is None:
        summary = AuthUserProfileSummary(
            username=f"user_{user.id.hex[:8]}",
            full_name="Creator",
            avatar_url=None,
            profile_completeness=0,
        )
    else:
        summary = AuthUserProfileSummary(
            username=profile.username,
            full_name=profile.full_name,
            avatar_url=profile.avatar_url,
            profile_completeness=profile.profile_completeness,
        )
    return AuthUserResponse(
        id=user.id,
        email=user.email,
        role=user.role,
        is_verified=user.email_verified_at is not None,
        email_verified_at=user.email_verified_at,
        deletion_scheduled_at=user.deletion_scheduled_at,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        profile=summary,
    )


def _create_session_pair(
    db: DbSession,
    *,
    user: User,
    user_agent: str | None,
    ip_address: str | None,
    settings: Settings,
    family_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> tuple[str, str]:
    current = now or _utcnow()
    raw_refresh = generate_opaque_token()
    session_row = RefreshSession(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash=hash_opaque_token(raw_refresh),
        family_id=family_id or uuid.uuid4(),
        user_agent=user_agent[:512] if user_agent else None,
        ip_address=ip_address[:64] if ip_address else None,
        expires_at=current + timedelta(days=settings.refresh_token_expire_days),
        revoked_at=None,
    )
    db.add(session_row)
    access_jwt = create_access_token(
        user_id=user.id,
        role=user.role,
        settings=settings,
        now=current,
    )
    return access_jwt, raw_refresh


def _create_email_token(
    db: DbSession,
    *,
    user_id: uuid.UUID,
    pending_email: str | None = None,
    now: datetime | None = None,
) -> str:
    current = now or _utcnow()
    db.execute(
        update(EmailVerificationToken)
        .where(
            EmailVerificationToken.user_id == user_id,
            EmailVerificationToken.used_at.is_(None),
        )
        .values(used_at=current)
    )
    raw = generate_opaque_token()
    db.add(
        EmailVerificationToken(
            id=uuid.uuid4(),
            user_id=user_id,
            token_hash=hash_opaque_token(raw),
            pending_email=pending_email,
            expires_at=current + timedelta(hours=24),
        )
    )
    return raw


def register_user(
    db: DbSession,
    *,
    payload: RegisterRequest,
    client_ip: str,
    user_agent: str | None,
    settings: Settings,
) -> tuple[AuthUserResponse, str, str]:
    """Create account + unique username profile, start session, and send verification."""
    auth_rate_limiter.check_sliding_window(
        bucket="register_ip", key=client_ip, limit=20, window_seconds=900
    )
    normalized_email = str(payload.email).strip().lower()
    _assert_strong_password(
        payload.password,
        email=normalized_email,
        full_name=payload.full_name,
        field="password",
    )

    existing = db.scalar(select(User.id).where(func.lower(User.email) == normalized_email))
    if existing is not None:
        raise AppError(
            status_code=409,
            code="email_already_registered",
            message="An account with this email address already exists.",
            details=[
                ErrorDetail(
                    field="email",
                    message="This email address is already registered.",
                )
            ],
        )

    now = _utcnow()
    user = User(
        id=uuid.uuid4(),
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role="member",
        is_active=True,
        email_verified_at=None,
        last_login_at=now,
        deleted_at=None,
        deletion_scheduled_at=None,
    )
    db.add(user)
    db.flush()

    username = generate_unique_username(db, full_name=payload.full_name, email=normalized_email)
    profile = Profile(
        id=uuid.uuid4(),
        user_id=user.id,
        username=username,
        full_name=payload.full_name,
        experience_level="beginner",
        availability_hours_per_week=10,
        open_to_collaborate=True,
        profile_completeness=25,
    )
    db.add(profile)

    verify_token = _create_email_token(db, user_id=user.id, now=now)
    access_jwt, raw_refresh = _create_session_pair(
        db,
        user=user,
        user_agent=user_agent,
        ip_address=client_ip,
        settings=settings,
        now=now,
    )
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.registered",
        target_type="user",
        target_id=str(user.id),
        metadata={"ip_address": client_ip},
    )
    db.commit()
    db.refresh(user)

    send_verification_email(
        to_email=user.email,
        full_name=profile.full_name,
        token=verify_token,
        settings=settings,
    )
    return build_auth_user_response(db, user), access_jwt, raw_refresh


def login_user(
    db: DbSession,
    *,
    payload: LoginRequest,
    client_ip: str,
    user_agent: str | None,
    settings: Settings,
) -> tuple[AuthUserResponse, str, str]:
    """Authenticate credentials with equal-time check, rehashing, and lockout backoff."""
    normalized_email = str(payload.email).strip().lower()
    auth_rate_limiter.check_login_lockout(ip=client_ip, email=normalized_email)

    user = db.scalar(
        select(User).where(
            func.lower(User.email) == normalized_email,
            User.deleted_at.is_(None),
        )
    )

    if user is None:
        verify_password_dummy(payload.password)
        lock_seconds = auth_rate_limiter.record_login_failure(ip=client_ip, email=normalized_email)
        if lock_seconds:
            raise AppError(
                status_code=429,
                code="rate_limited",
                message=(
                    f"Too many failed sign-in attempts. Please wait {lock_seconds} seconds "
                    f"before trying again."
                ),
                headers={"Retry-After": str(lock_seconds)},
            )
        raise AppError(
            status_code=401,
            code="invalid_credentials",
            message="Invalid email or password.",
        )

    is_valid, needs_rehash = verify_password(payload.password, user.password_hash)
    if not is_valid:
        lock_seconds = auth_rate_limiter.record_login_failure(ip=client_ip, email=normalized_email)
        if lock_seconds:
            raise AppError(
                status_code=429,
                code="rate_limited",
                message=(
                    f"Too many failed sign-in attempts. Please wait {lock_seconds} seconds "
                    f"before trying again."
                ),
                headers={"Retry-After": str(lock_seconds)},
            )
        raise AppError(
            status_code=401,
            code="invalid_credentials",
            message="Invalid email or password.",
        )

    if not user.is_active:
        raise AppError(
            status_code=403,
            code="account_inactive",
            message="This account has been deactivated.",
        )

    now = _utcnow()
    auth_rate_limiter.clear_login_failures(ip=client_ip, email=normalized_email)
    if needs_rehash:
        user.password_hash = hash_password(payload.password)
    user.last_login_at = now

    access_jwt, raw_refresh = _create_session_pair(
        db,
        user=user,
        user_agent=user_agent,
        ip_address=client_ip,
        settings=settings,
        now=now,
    )
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.login",
        target_type="user",
        target_id=str(user.id),
        metadata={"ip_address": client_ip, "device": summarize_user_agent(user_agent)},
    )
    db.commit()
    db.refresh(user)
    return build_auth_user_response(db, user), access_jwt, raw_refresh


def refresh_user_session(
    db: DbSession,
    *,
    refresh_token: str | None,
    client_ip: str,
    user_agent: str | None,
    settings: Settings,
) -> tuple[AuthUserResponse, str, str]:
    """Rotate refresh cookie and revoke whole token family on reuse detection."""
    if not refresh_token:
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Refresh session is missing.",
        )

    token_hash = hash_opaque_token(refresh_token)
    existing = db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_hash))
    if existing is None:
        raise AppError(
            status_code=401,
            code="invalid_session",
            message="Refresh session is invalid.",
        )

    now = _utcnow()
    if existing.revoked_at is not None:
        # Reuse detected: revoke every session in the token family immediately.
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.family_id == existing.family_id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        _record_audit(
            db,
            actor_id=existing.user_id,
            action="auth.refresh_reuse_detected",
            target_type="session",
            target_id=str(existing.id),
            metadata={"family_id": str(existing.family_id), "ip_address": client_ip},
        )
        db.commit()
        raise AppError(
            status_code=401,
            code="refresh_token_reused",
            message="Session invalidated for security. Please sign in again.",
        )

    if _ensure_tz_utc(existing.expires_at) <= now:
        existing.revoked_at = now
        db.commit()
        raise AppError(
            status_code=401,
            code="session_expired",
            message="Refresh session has expired. Please sign in again.",
        )

    user = db.scalar(
        select(User).where(
            User.id == existing.user_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if user is None:
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.family_id == existing.family_id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        db.commit()
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Account is unavailable.",
        )

    existing.revoked_at = now
    access_jwt, new_refresh = _create_session_pair(
        db,
        user=user,
        user_agent=user_agent,
        ip_address=client_ip,
        settings=settings,
        family_id=existing.family_id,
        now=now,
    )
    db.commit()
    return build_auth_user_response(db, user), access_jwt, new_refresh


def logout_current_session(
    db: DbSession,
    *,
    refresh_token: str | None,
    user: User | None,
) -> None:
    """Revoke the current refresh session if present."""
    if not refresh_token:
        return
    token_hash = hash_opaque_token(refresh_token)
    session_row = db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_hash))
    if session_row is not None and session_row.revoked_at is None:
        session_row.revoked_at = _utcnow()
        _record_audit(
            db,
            actor_id=user.id if user else session_row.user_id,
            action="auth.logout",
            target_type="session",
            target_id=str(session_row.id),
        )
        db.commit()


def logout_all_sessions(db: DbSession, *, user: User) -> None:
    """Revoke every active refresh session owned by ``user``."""
    now = _utcnow()
    db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.logout_all",
        target_type="user",
        target_id=str(user.id),
    )
    db.commit()


def verify_email_token(db: DbSession, *, raw_token: str) -> MessageResponse:
    """Verify initial account email or finalize a pending email change."""
    token_hash = hash_opaque_token(raw_token)
    record = db.scalar(
        select(EmailVerificationToken).where(EmailVerificationToken.token_hash == token_hash)
    )
    now = _utcnow()
    if record is None or record.used_at is not None or _ensure_tz_utc(record.expires_at) <= now:
        raise AppError(
            status_code=400,
            code="invalid_or_expired_token",
            message="This verification link is invalid or has expired.",
        )

    user = db.scalar(select(User).where(User.id == record.user_id, User.deleted_at.is_(None)))
    if user is None:
        raise AppError(
            status_code=400,
            code="invalid_or_expired_token",
            message="This verification link is invalid.",
        )

    if record.pending_email:
        target_email = record.pending_email.strip().lower()
        conflict = db.scalar(
            select(User.id).where(
                func.lower(User.email) == target_email,
                User.id != user.id,
            )
        )
        if conflict is not None:
            raise AppError(
                status_code=409,
                code="email_already_registered",
                message="That email address is already linked to another account.",
            )
        old_email = user.email
        user.email = target_email
        user.email_verified_at = now
        record.used_at = now
        _record_audit(
            db,
            actor_id=user.id,
            action="auth.email_changed",
            target_type="user",
            target_id=str(user.id),
            metadata={"old_email": old_email, "new_email": target_email},
        )
        db.commit()
        return MessageResponse(message=f"Your email address has been updated to {target_email}.")

    if user.email_verified_at is None:
        user.email_verified_at = now
    record.used_at = now
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.email_verified",
        target_type="user",
        target_id=str(user.id),
    )
    db.commit()
    return MessageResponse(message="Your email address has been verified.")


def resend_verification_email(
    db: DbSession,
    *,
    user: User,
    client_ip: str,
    settings: Settings,
) -> MessageResponse:
    """Rate-limited verification email resend for unverified users."""
    if user.email_verified_at is not None:
        return MessageResponse(message="Your email address is already verified.")

    auth_rate_limiter.check_sliding_window(
        bucket="resend_verification_user",
        key=str(user.id),
        limit=3,
        window_seconds=600,
    )
    auth_rate_limiter.check_sliding_window(
        bucket="resend_verification_ip",
        key=client_ip,
        limit=10,
        window_seconds=600,
    )

    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    full_name = profile.full_name if profile else "Creator"
    raw_token = _create_email_token(db, user_id=user.id)
    db.commit()

    send_verification_email(
        to_email=user.email,
        full_name=full_name,
        token=raw_token,
        settings=settings,
    )
    return MessageResponse(message="Verification email sent.")


def request_password_reset(
    db: DbSession,
    *,
    email: str,
    client_ip: str,
    settings: Settings,
) -> MessageResponse:
    """Issue a 1-hour single-use password reset token with non-enumerating response."""
    normalized_email = email.strip().lower()
    auth_rate_limiter.check_sliding_window(
        bucket="forgot_password_ip",
        key=client_ip,
        limit=15,
        window_seconds=900,
    )
    auth_rate_limiter.check_sliding_window(
        bucket="forgot_password_email",
        key=normalized_email,
        limit=5,
        window_seconds=900,
    )

    user = db.scalar(
        select(User).where(
            func.lower(User.email) == normalized_email,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if user is not None:
        now = _utcnow()
        db.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        raw_token = generate_opaque_token()
        db.add(
            PasswordResetToken(
                id=uuid.uuid4(),
                user_id=user.id,
                token_hash=hash_opaque_token(raw_token),
                expires_at=now + timedelta(hours=1),
            )
        )
        _record_audit(
            db,
            actor_id=user.id,
            action="auth.password_reset_requested",
            target_type="user",
            target_id=str(user.id),
            metadata={"ip_address": client_ip},
        )
        profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
        db.commit()
        send_password_reset_email(
            to_email=user.email,
            full_name=profile.full_name if profile else "Creator",
            token=raw_token,
            settings=settings,
        )

    return MessageResponse(
        message="If an account matches that email, we sent password reset instructions."
    )


def reset_password_with_token(
    db: DbSession,
    *,
    payload: ResetPasswordRequest,
    settings: Settings,
) -> MessageResponse:
    """Validate 1-hour reset token, update Argon2id hash, and revoke all sessions."""
    token_hash = hash_opaque_token(payload.token)
    reset_row = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    )
    now = _utcnow()
    if (
        reset_row is None
        or reset_row.used_at is not None
        or _ensure_tz_utc(reset_row.expires_at) <= now
    ):
        raise AppError(
            status_code=400,
            code="invalid_or_expired_token",
            message="This password reset link is invalid or has expired.",
        )

    user = db.scalar(
        select(User).where(
            User.id == reset_row.user_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if user is None:
        raise AppError(
            status_code=400,
            code="invalid_or_expired_token",
            message="Account unavailable for password reset.",
        )

    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    full_name = profile.full_name if profile else None
    _assert_strong_password(
        payload.new_password,
        email=user.email,
        full_name=full_name,
        field="new_password",
    )

    user.password_hash = hash_password(payload.new_password)
    reset_row.used_at = now
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.password_reset_completed",
        target_type="user",
        target_id=str(user.id),
    )
    db.add(
        Notification(
            id=uuid.uuid4(),
            user_id=user.id,
            type="security.password_changed",
            title="Your password was reset",
            body="All active sessions were signed out after your password reset.",
            link="/settings/security",
            data={"event": "password_reset"},
            read_at=None,
        )
    )
    db.commit()

    send_security_alert_email(
        to_email=user.email,
        full_name=full_name or "Creator",
        event_summary="Your CreatorConnect password was reset and all sessions were signed out.",
        settings=settings,
    )
    return MessageResponse(message="Password updated. Please sign in with your new password.")


def change_password(
    db: DbSession,
    *,
    user: User,
    current_refresh_token: str | None,
    payload: ChangePasswordRequest,
    settings: Settings,
) -> MessageResponse:
    """Change password cleanly, revoking all OTHER sessions and sending security alert."""
    valid, _ = verify_password(payload.current_password, user.password_hash)
    if not valid:
        raise AppError(
            status_code=400,
            code="invalid_current_password",
            message="Current password is incorrect.",
            details=[
                ErrorDetail(
                    field="current_password",
                    message="Current password is incorrect.",
                )
            ],
        )

    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    full_name = profile.full_name if profile else None
    _assert_strong_password(
        payload.new_password,
        email=user.email,
        full_name=full_name,
        field="new_password",
    )

    now = _utcnow()
    user.password_hash = hash_password(payload.new_password)

    revoke_stmt = update(RefreshSession).where(
        RefreshSession.user_id == user.id,
        RefreshSession.revoked_at.is_(None),
    )
    if current_refresh_token:
        revoke_stmt = revoke_stmt.where(
            RefreshSession.token_hash != hash_opaque_token(current_refresh_token)
        )
    db.execute(revoke_stmt.values(revoked_at=now))

    _record_audit(
        db,
        actor_id=user.id,
        action="auth.password_changed",
        target_type="user",
        target_id=str(user.id),
    )
    db.add(
        Notification(
            id=uuid.uuid4(),
            user_id=user.id,
            type="security.password_changed",
            title="Your password was changed",
            body="Other active sessions were signed out after your password change.",
            link="/settings/security",
            data={"event": "password_changed"},
            read_at=None,
        )
    )
    db.commit()

    send_security_alert_email(
        to_email=user.email,
        full_name=full_name or "Creator",
        event_summary=(
            "Your CreatorConnect password was changed and other active sessions were signed out."
        ),
        settings=settings,
    )
    return MessageResponse(message="Password changed. Other active sessions were signed out.")


def request_email_change(
    db: DbSession,
    *,
    user: User,
    payload: ChangeEmailRequest,
    settings: Settings,
) -> MessageResponse:
    """Verify password and send verification link to pending new email address."""
    valid, _ = verify_password(payload.password, user.password_hash)
    if not valid:
        raise AppError(
            status_code=400,
            code="invalid_password",
            message="Password confirmation failed.",
            details=[ErrorDetail(field="password", message="Password is incorrect.")],
        )

    new_email = str(payload.new_email).strip().lower()
    if new_email == user.email.lower():
        raise AppError(
            status_code=400,
            code="same_email",
            message="New email matches your current address.",
            details=[
                ErrorDetail(
                    field="new_email",
                    message="Enter a different email address than your current one.",
                )
            ],
        )

    conflict = db.scalar(select(User.id).where(func.lower(User.email) == new_email))
    if conflict is not None:
        raise AppError(
            status_code=409,
            code="email_already_registered",
            message="That email address is already associated with another account.",
            details=[
                ErrorDetail(
                    field="new_email",
                    message="This email address is already registered.",
                )
            ],
        )

    auth_rate_limiter.check_sliding_window(
        bucket="change_email_user",
        key=str(user.id),
        limit=5,
        window_seconds=3600,
    )

    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    full_name = profile.full_name if profile else "Creator"
    raw_token = _create_email_token(db, user_id=user.id, pending_email=new_email)
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.email_change_requested",
        target_type="user",
        target_id=str(user.id),
        metadata={"pending_email": new_email},
    )
    db.commit()

    send_email_change_verification(
        new_email=new_email,
        full_name=full_name,
        token=raw_token,
        settings=settings,
    )
    return MessageResponse(
        message=f"Verification link sent to {new_email}. Confirm it before your login changes."
    )


def list_active_sessions(
    db: DbSession,
    *,
    user: User,
    current_refresh_token: str | None,
) -> SessionListResponse:
    """List non-revoked, non-expired sessions for the authenticated user."""
    now = _utcnow()
    current_hash = hash_opaque_token(current_refresh_token) if current_refresh_token else None
    rows = db.scalars(
        select(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
            RefreshSession.expires_at > now,
        )
        .order_by(RefreshSession.updated_at.desc(), RefreshSession.created_at.desc())
    ).all()

    items = [
        SessionInfoResponse(
            id=row.id,
            device=summarize_user_agent(row.user_agent),
            ip_address=row.ip_address,
            created_at=row.created_at,
            last_active_at=row.updated_at,
            expires_at=row.expires_at,
            is_current=current_hash is not None and row.token_hash == current_hash,
        )
        for row in rows
    ]
    return SessionListResponse(items=items, total=len(items))


def revoke_session_by_id(
    db: DbSession,
    *,
    user: User,
    session_id: uuid.UUID,
    current_refresh_token: str | None,
) -> bool:
    """Revoke one active session owned by ``user``; return True if it was the current session."""
    session_row = db.scalar(
        select(RefreshSession).where(
            RefreshSession.id == session_id,
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
        )
    )
    if session_row is None:
        raise AppError(
            status_code=404,
            code="not_found",
            message="Session not found.",
        )

    is_current = current_refresh_token is not None and session_row.token_hash == hash_opaque_token(
        current_refresh_token
    )
    session_row.revoked_at = _utcnow()
    _record_audit(
        db,
        actor_id=user.id,
        action="auth.session_revoked",
        target_type="session",
        target_id=str(session_row.id),
    )
    db.commit()
    return is_current


def delete_account(
    db: DbSession,
    *,
    user: User,
    payload: DeleteAccountRequest,
) -> MessageResponse:
    """Deactivate with 14-day cooling-off or immediately anonymize when no active projects."""
    valid, _ = verify_password(payload.password, user.password_hash)
    if not valid:
        raise AppError(
            status_code=400,
            code="invalid_password",
            message="Password confirmation failed.",
            details=[ErrorDetail(field="password", message="Password is incorrect.")],
        )

    active_owned = db.scalar(
        select(Project.id).where(
            Project.owner_id == user.id,
            Project.deleted_at.is_(None),
            Project.status.notin_(("completed", "archived")),
        )
    )
    if active_owned is not None:
        raise AppError(
            status_code=409,
            code="active_owned_projects",
            message=(
                "Resolve, archive, or transfer ownership of your active projects "
                "before deleting your account."
            ),
        )

    now = _utcnow()
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )

    if payload.cooling_off:
        user.is_active = False
        user.deletion_scheduled_at = now + timedelta(days=14)
        _record_audit(
            db,
            actor_id=user.id,
            action="auth.account_deletion_scheduled",
            target_type="user",
            target_id=str(user.id),
            metadata={"deletion_scheduled_at": user.deletion_scheduled_at.isoformat()},
        )
        db.commit()
        return MessageResponse(
            message=(
                "Your account is deactivated and scheduled for permanent anonymization in 14 days."
            )
        )

    user.email = f"deleted-{user.id}@anonymized.local"
    user.password_hash = "!"
    user.is_active = False
    user.email_verified_at = None
    user.deleted_at = now
    user.deletion_scheduled_at = now

    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is not None:
        profile.full_name = "Deleted Creator"
        profile.username = f"deleted_{user.id.hex[:12]}"
        profile.headline = None
        profile.bio = None
        profile.location = None
        profile.avatar_url = None
        profile.interests = []
        profile.links = {}
        profile.open_to_collaborate = False
        profile.profile_completeness = 0

    _record_audit(
        db,
        actor_id=user.id,
        action="auth.account_anonymized",
        target_type="user",
        target_id=str(user.id),
    )
    db.commit()
    return MessageResponse(message="Your account has been permanently anonymized.")
