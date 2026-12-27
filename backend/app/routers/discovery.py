from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session as DbSession

from app.core.dependencies import get_current_user, get_current_user_optional, get_db
from app.models.identity import User
from app.schemas.project import (
    BookmarkedProjectsResponse,
    DashboardSummaryResponse,
    ProjectSearchCard,
    SuggestionClickRequest,
)
from app.services import discovery as discovery_service

bookmarks_router = APIRouter(prefix="/bookmarks", tags=["discovery"])
dashboard_router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@bookmarks_router.get("", response_model=BookmarkedProjectsResponse)
def list_saved_projects(
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=18, ge=1, le=50),
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BookmarkedProjectsResponse:
    """List current user's saved bookmarked projects."""
    return discovery_service.list_bookmarks(db, user=current_user, page=page, page_size=page_size)


@dashboard_router.get("", response_model=DashboardSummaryResponse)
def get_home_dashboard(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DashboardSummaryResponse:
    """Return personalized rule-based home dashboard sections."""
    return discovery_service.get_dashboard_summary(db, user=current_user)


@dashboard_router.get("/trending", response_model=list[ProjectSearchCard])
def get_trending_preview(
    limit: int = Query(default=6, ge=1, le=20),
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
) -> list[ProjectSearchCard]:
    """Return open projects with highest 7-day application and bookmark activity."""
    return discovery_service.list_trending_projects(db, viewer=viewer, limit=limit)


@dashboard_router.post("/suggestions/{project_id}/dismiss", status_code=status.HTTP_204_NO_CONTENT)
def dismiss_suggestion(
    project_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Dismiss a suggested project so rule-based dashboard suggestions exclude it."""
    discovery_service.dismiss_suggested_project(
        db,
        project_id=project_id,
        user=current_user,
        background_tasks=background_tasks,
    )


@dashboard_router.post("/clicks", status_code=status.HTTP_204_NO_CONTENT)
def log_suggestion_click(
    payload: SuggestionClickRequest,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Queue asynchronous interaction event for card clicks from dashboard or discovery."""
    discovery_service.record_suggestion_click(
        db,
        project_id=payload.project_id,
        source=payload.source,
        user=current_user,
        background_tasks=background_tasks,
    )
