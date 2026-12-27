from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.dependencies import (
    get_client_ip,
    get_current_user,
    get_current_user_optional,
    get_db,
)
from app.core.errors import AppError, _current_request_id, _error_response
from app.core.security import REFRESH_COOKIE_NAME, clear_auth_cookies, set_auth_cookies
from app.models.identity import User
from app.schemas.auth import (
    AuthUserResponse,
    ChangeEmailRequest,
    ChangePasswordRequest,
    DeleteAccountRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    SessionListResponse,
    VerifyEmailRequest,
)
from app.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=AuthUserResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthUserResponse:
    """Create account, set httpOnly auth cookies, and dispatch verification email."""
    user_resp, access_jwt, refresh_tok = auth_service.register_user(
        db,
        payload=payload,
        client_ip=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
        settings=settings,
    )
    set_auth_cookies(
        response, access_token=access_jwt, refresh_token=refresh_tok, settings=settings
    )
    return user_resp


@router.post("/login", response_model=AuthUserResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthUserResponse:
    """Authenticate credentials and issue access + refresh httpOnly cookies."""
    user_resp, access_jwt, refresh_tok = auth_service.login_user(
        db,
        payload=payload,
        client_ip=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
        settings=settings,
    )
    set_auth_cookies(
        response, access_token=access_jwt, refresh_token=refresh_tok, settings=settings
    )
    return user_resp


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Revoke current refresh token and clear httpOnly cookies."""
    auth_service.logout_current_session(
        db,
        refresh_token=request.cookies.get(REFRESH_COOKIE_NAME),
        user=current_user,
    )
    clear_auth_cookies(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
def logout_all(
    response: Response,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Revoke all refresh sessions across every device and clear current cookies."""
    auth_service.logout_all_sessions(db, user=current_user)
    clear_auth_cookies(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/refresh", response_model=AuthUserResponse)
def refresh(
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthUserResponse | JSONResponse:
    """Rotate refresh token and issue fresh session cookies; clears cookies on failure."""
    refresh_tok = request.cookies.get(REFRESH_COOKIE_NAME)
    try:
        user_resp, new_access, new_refresh = auth_service.refresh_user_session(
            db,
            refresh_token=refresh_tok,
            client_ip=get_client_ip(request),
            user_agent=request.headers.get("User-Agent"),
            settings=settings,
        )
    except AppError as exc:
        err_response = _error_response(
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            request_id=_current_request_id(request),
            details=exc.details,
            headers=exc.headers,
        )
        clear_auth_cookies(err_response, settings)
        return err_response

    set_auth_cookies(
        response, access_token=new_access, refresh_token=new_refresh, settings=settings
    )
    return user_resp


@router.get("/me", response_model=AuthUserResponse)
def me(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AuthUserResponse:
    """Return currently signed-in account and embedded profile summary."""
    return auth_service.build_auth_user_response(db, current_user)


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(
    payload: VerifyEmailRequest,
    db: DbSession = Depends(get_db),
) -> MessageResponse:
    """Confirm account email verification or pending email address change."""
    return auth_service.verify_email_token(db, raw_token=payload.token)


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(
    request: Request,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Resend verification link with sliding-window rate limits."""
    return auth_service.resend_verification_email(
        db,
        user=current_user,
        client_ip=get_client_ip(request),
        settings=settings,
    )


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Trigger password reset email without disclosing account existence."""
    return auth_service.request_password_reset(
        db,
        email=str(payload.email),
        client_ip=get_client_ip(request),
        settings=settings,
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Apply a new password using a valid 1-hour single-use reset token."""
    return auth_service.reset_password_with_token(db, payload=payload, settings=settings)


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Change password cleanly while keeping current session and revoking others."""
    return auth_service.change_password(
        db,
        user=current_user,
        current_refresh_token=request.cookies.get(REFRESH_COOKIE_NAME),
        payload=payload,
        settings=settings,
    )


@router.post("/change-email", response_model=MessageResponse)
def change_email(
    payload: ChangeEmailRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Require password confirmation and send verification to pending email address."""
    return auth_service.request_email_change(
        db,
        user=current_user,
        payload=payload,
        settings=settings,
    )


@router.get("/sessions", response_model=SessionListResponse)
def list_sessions(
    request: Request,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SessionListResponse:
    """List active refresh sessions with device descriptions and current flag."""
    return auth_service.list_active_sessions(
        db,
        user=current_user,
        current_refresh_token=request.cookies.get(REFRESH_COOKIE_NAME),
    )


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_session(
    session_id: uuid.UUID,
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Revoke one active session individually; clears cookies if revoking current session."""
    was_current = auth_service.revoke_session_by_id(
        db,
        user=current_user,
        session_id=session_id,
        current_refresh_token=request.cookies.get(REFRESH_COOKIE_NAME),
    )
    if was_current:
        clear_auth_cookies(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/delete-account", response_model=MessageResponse)
def delete_account(
    payload: DeleteAccountRequest,
    response: Response,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Schedule 14-day deactivation or immediately anonymize after project ownership check."""
    result = auth_service.delete_account(db, user=current_user, payload=payload)
    clear_auth_cookies(response, settings)
    return result
