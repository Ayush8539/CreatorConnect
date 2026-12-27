from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session as DbSession

from app.core.dependencies import get_current_user, get_db, require_admin
from app.core.rate_limit import auth_rate_limiter
from app.models.identity import User
from app.schemas.moderation import (
    AdminAuditLogListResponse,
    AdminModerationActionRequest,
    AdminModerationActionResponse,
    AdminOverviewStats,
    AdminProjectItem,
    AdminProjectListResponse,
    AdminProjectStatusRequest,
    AdminReportListResponse,
    AdminSkillCatalogResponse,
    AdminSkillCreateRequest,
    AdminSkillItem,
    AdminSkillMergeRequest,
    AdminSkillRequestItem,
    AdminSkillRequestReviewRequest,
    AdminSkillUpdateRequest,
    AdminUserItem,
    AdminUserListResponse,
    AdminUserStatusRequest,
    ProjectReviewStatusResponse,
    ReportConfirmationResponse,
    ReportCreateRequest,
    ReviewCreateRequest,
    ReviewItemResponse,
    UserReviewsResponse,
)
from app.services import admin as admin_service
from app.services import reports as report_service
from app.services import reviews as review_service

reviews_router = APIRouter(tags=["reviews"])
reports_router = APIRouter(tags=["reports"])
admin_router = APIRouter(prefix="/admin", tags=["admin"])


# ---------------------------------------------------------------------------
# Reviews (11.1)
# ---------------------------------------------------------------------------


@reviews_router.get(
    "/workspace/{project_id}/reviews",
    response_model=ProjectReviewStatusResponse,
)
def get_project_reviews_route(
    project_id: uuid.UUID,
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> ProjectReviewStatusResponse:
    return review_service.get_project_review_status(db, project_id=project_id, viewer=user)


@reviews_router.post(
    "/workspace/{project_id}/reviews",
    response_model=ReviewItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_review_route(
    project_id: uuid.UUID,
    payload: ReviewCreateRequest,
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> ReviewItemResponse:
    auth_rate_limiter.check_sliding_window(
        bucket="review_create",
        key=str(user.id),
        limit=20,
        window_seconds=3600,
    )
    return review_service.create_review(
        db,
        project_id=project_id,
        reviewer=user,
        payload=payload,
    )


@reviews_router.get("/people/{username}/reviews", response_model=UserReviewsResponse)
def get_public_user_reviews_route(
    username: str,
    db: Annotated[DbSession, Depends(get_db)],
) -> UserReviewsResponse:
    return review_service.list_user_public_reviews(db, username=username)


# ---------------------------------------------------------------------------
# Reporting (11.2)
# ---------------------------------------------------------------------------


@reports_router.post(
    "/reports",
    response_model=ReportConfirmationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_report_route(
    payload: ReportCreateRequest,
    db: Annotated[DbSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> ReportConfirmationResponse:
    auth_rate_limiter.check_sliding_window(
        bucket="report_create",
        key=str(user.id),
        limit=10,
        window_seconds=3600,
    )
    return report_service.submit_report(db, reporter=user, payload=payload)


# ---------------------------------------------------------------------------
# Admin & Moderation (11.3 - 11.4) — ALL require admin role
# ---------------------------------------------------------------------------


@admin_router.get("/overview", response_model=AdminOverviewStats)
def admin_overview_route(
    db: Annotated[DbSession, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> AdminOverviewStats:
    return admin_service.get_admin_overview(db)


@admin_router.get("/reports", response_model=AdminReportListResponse)
def admin_list_reports_route(
    db: Annotated[DbSession, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    status_filter: Annotated[str | None, Query(alias="status")] = None,
    target_type: Annotated[str | None, Query()] = None,
    reason: Annotated[str | None, Query()] = None,
) -> AdminReportListResponse:
    return admin_service.list_reports(
        db,
        status_filter=status_filter,
        target_type_filter=target_type,
        reason_filter=reason,
    )


@admin_router.post(
    "/reports/{report_id}/action",
    response_model=AdminModerationActionResponse,
)
def admin_report_action_route(
    report_id: uuid.UUID,
    payload: AdminModerationActionRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminModerationActionResponse:
    return admin_service.perform_moderation_action(
        db,
        admin=admin,
        report_id=report_id,
        payload=payload,
    )


@admin_router.get("/users", response_model=AdminUserListResponse)
def admin_list_users_route(
    db: Annotated[DbSession, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    q: Annotated[str | None, Query(max_length=120)] = None,
    active_only: Annotated[bool | None, Query()] = None,
) -> AdminUserListResponse:
    return admin_service.list_admin_users(db, q=q, active_only=active_only)


@admin_router.post("/users/{user_id}/status", response_model=AdminUserItem)
def admin_user_status_route(
    user_id: uuid.UUID,
    payload: AdminUserStatusRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminUserItem:
    return admin_service.update_user_status(
        db,
        admin=admin,
        target_user_id=user_id,
        payload=payload,
    )


@admin_router.get("/projects", response_model=AdminProjectListResponse)
def admin_list_projects_route(
    db: Annotated[DbSession, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    q: Annotated[str | None, Query(max_length=120)] = None,
    status_filter: Annotated[str | None, Query(alias="status")] = None,
) -> AdminProjectListResponse:
    return admin_service.list_admin_projects(db, q=q, status_filter=status_filter)


@admin_router.post("/projects/{project_id}/status", response_model=AdminProjectItem)
def admin_project_status_route(
    project_id: uuid.UUID,
    payload: AdminProjectStatusRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminProjectItem:
    return admin_service.update_project_status(
        db,
        admin=admin,
        project_id=project_id,
        payload=payload,
    )


@admin_router.get("/skills", response_model=AdminSkillCatalogResponse)
def admin_skills_catalog_route(
    db: Annotated[DbSession, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> AdminSkillCatalogResponse:
    return admin_service.get_skill_catalog_admin(db)


@admin_router.post(
    "/skills",
    response_model=AdminSkillItem,
    status_code=status.HTTP_201_CREATED,
)
def admin_create_skill_route(
    payload: AdminSkillCreateRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminSkillItem:
    return admin_service.create_admin_skill(db, admin=admin, payload=payload)


@admin_router.patch("/skills/{skill_id}", response_model=AdminSkillItem)
def admin_update_skill_route(
    skill_id: uuid.UUID,
    payload: AdminSkillUpdateRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminSkillItem:
    return admin_service.update_admin_skill(
        db,
        admin=admin,
        skill_id=skill_id,
        payload=payload,
    )


@admin_router.post("/skills/merge", response_model=AdminSkillItem)
def admin_merge_skills_route(
    payload: AdminSkillMergeRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminSkillItem:
    return admin_service.merge_admin_skills(db, admin=admin, payload=payload)


@admin_router.post(
    "/skill-requests/{request_id}/review",
    response_model=AdminSkillRequestItem,
)
def admin_review_skill_request_route(
    request_id: uuid.UUID,
    payload: AdminSkillRequestReviewRequest,
    db: Annotated[DbSession, Depends(get_db)],
    admin: Annotated[User, Depends(require_admin)],
) -> AdminSkillRequestItem:
    return admin_service.review_skill_request(
        db,
        admin=admin,
        request_id=request_id,
        payload=payload,
    )


@admin_router.get("/audit-logs", response_model=AdminAuditLogListResponse)
def admin_audit_logs_route(
    db: Annotated[DbSession, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    action: Annotated[str | None, Query(max_length=80)] = None,
    target_type: Annotated[str | None, Query(max_length=40)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> AdminAuditLogListResponse:
    return admin_service.list_audit_logs(
        db,
        action_filter=action,
        target_type_filter=target_type,
        limit=limit,
    )
