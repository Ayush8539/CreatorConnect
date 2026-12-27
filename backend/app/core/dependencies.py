from __future__ import annotations

import uuid
from collections.abc import Generator

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.database import get_session_factory
from app.core.errors import AppError
from app.core.security import ACCESS_COOKIE_NAME, decode_access_token
from app.models.identity import User
from app.models.profile import Profile
from app.models.project import Project
from app.models.recruitment import Membership


def get_db() -> Generator[DbSession, None, None]:
    """Yield a SQLAlchemy session per request and close it on completion."""
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def get_client_ip(request: Request) -> str:
    """Resolve best-effort client IP respecting X-Forwarded-For."""
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def get_current_user_optional(
    request: Request,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """Return authenticated active User when access cookie is valid, else None."""
    token = request.cookies.get(ACCESS_COOKIE_NAME)
    if not token:
        return None

    try:
        claims = decode_access_token(token, settings)
    except AppError:
        return None

    user = db.scalar(
        select(User).where(
            User.id == claims.user_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if user is None:
        return None

    request.state.user_id = user.id
    return user


def get_current_user(
    request: Request,
    db: DbSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    """Require an active authenticated user from the httpOnly access cookie."""
    token = request.cookies.get(ACCESS_COOKIE_NAME)
    if not token:
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Authentication required.",
        )

    claims = decode_access_token(token, settings)
    user = db.scalar(
        select(User).where(
            User.id == claims.user_id,
            User.is_active.is_(True),
            User.deleted_at.is_(None),
        )
    )
    if user is None:
        raise AppError(
            status_code=401,
            code="unauthorized",
            message="Authentication session is invalid or inactive.",
        )

    request.state.user_id = user.id
    return user


def get_verified_user(
    current_user: User = Depends(get_current_user),
) -> User:
    """Require an authenticated user whose email address has been verified."""
    if current_user.email_verified_at is None:
        raise AppError(
            status_code=403,
            code="email_not_verified",
            message="Verify your email address before performing this action.",
        )
    return current_user


def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Require administrator role."""
    if current_user.role != "admin":
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Administrator access required.",
        )
    return current_user


def get_user_profile_or_fail(db: DbSession, user: User) -> Profile:
    """Fetch user's profile row or raise internal error if missing."""
    profile = db.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is None:
        raise AppError(
            status_code=500,
            code="profile_missing",
            message="User profile record is missing.",
        )
    return profile


def get_viewable_project(
    project_id: uuid.UUID,
    db: DbSession,
    viewer: User | None,
) -> Project:
    """Fetch a project if viewable; hide draft/deleted existence from non-authorized users."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.status != "draft":
        return project

    if viewer is not None and (viewer.role == "admin" or project.owner_id == viewer.id):
        return project

    if viewer is not None:
        membership = db.scalar(
            select(Membership.id).where(
                Membership.project_id == project.id,
                Membership.user_id == viewer.id,
                Membership.left_at.is_(None),
            )
        )
        if membership is not None:
            return project

    raise AppError(status_code=404, code="not_found", message="Project not found.")


def require_project_owner(
    project_id: uuid.UUID,
    db: DbSession,
    current_user: User,
) -> Project:
    """Require the project to exist and be owned by ``current_user``."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.owner_id != current_user.id:
        if project.status == "draft":
            raise AppError(status_code=404, code="not_found", message="Project not found.")
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Only the project owner can perform this action.",
        )
    return project


def require_project_member(
    project_id: uuid.UUID,
    db: DbSession,
    current_user: User,
) -> Project:
    """Require active team membership (or ownership) on an existing project."""
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.deleted_at.is_(None))
    )
    if project is None:
        raise AppError(status_code=404, code="not_found", message="Project not found.")

    if project.owner_id == current_user.id:
        return project

    membership = db.scalar(
        select(Membership.id).where(
            Membership.project_id == project.id,
            Membership.user_id == current_user.id,
            Membership.left_at.is_(None),
        )
    )
    if membership is None:
        if project.status == "draft":
            raise AppError(status_code=404, code="not_found", message="Project not found.")
        raise AppError(
            status_code=403,
            code="forbidden",
            message="Project team membership is required for this action.",
        )
    return project
