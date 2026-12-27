from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.dependencies import (
    get_client_ip,
    get_current_user,
    get_current_user_optional,
    get_db,
)
from app.models.identity import User
from app.schemas.profile import (
    CompletedProjectPrefillItem,
    MediaUploadResponse,
    MyProfileResponse,
    OnboardingUpdateRequest,
    PeopleDirectoryResponse,
    PortfolioItemInput,
    PortfolioItemResponse,
    PortfolioReorderRequest,
    ProfileUpdateRequest,
    PublicProfileResponse,
    ReplaceUserSkillsRequest,
    SkillCatalogResponse,
    SkillRequestCreate,
    SkillRequestResponse,
    UsernameAvailabilityResponse,
)
from app.services import profile as profile_service
from app.services import storage as storage_service

profiles_router = APIRouter(prefix="/profiles", tags=["profiles"])
skills_router = APIRouter(prefix="/skills", tags=["skills"])
portfolio_router = APIRouter(prefix="/portfolio", tags=["portfolio"])
people_router = APIRouter(prefix="/people", tags=["people"])
media_router = APIRouter(prefix="/media", tags=["media"])


@profiles_router.get("/me", response_model=MyProfileResponse)
def get_my_profile(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProfileResponse:
    """Return full authenticated creator profile, skills, portfolio, and completeness."""
    return profile_service.build_my_profile_response(db, user=current_user)


@profiles_router.put("/me", response_model=MyProfileResponse)
def update_my_profile(
    payload: ProfileUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProfileResponse:
    """Validate and save full creator profile edits including username cooldown check."""
    return profile_service.update_my_profile(db, user=current_user, payload=payload)


@profiles_router.patch("/me/onboarding", response_model=MyProfileResponse)
def update_onboarding_step(
    payload: OnboardingUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProfileResponse:
    """Save onboarding wizard progress, goal, or skip state incrementally."""
    return profile_service.update_onboarding_progress(db, user=current_user, payload=payload)


@profiles_router.put("/me/skills", response_model=MyProfileResponse)
def replace_my_skills(
    payload: ReplaceUserSkillsRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProfileResponse:
    """Atomically replace up to 30 curated creator skills."""
    return profile_service.replace_user_skills(db, user=current_user, payload=payload)


@profiles_router.post("/me/avatar", response_model=MediaUploadResponse)
async def upload_my_avatar(
    file: UploadFile = File(...),
    crop_x: float | None = Form(default=None),
    crop_y: float | None = Form(default=None),
    crop_size: float | None = Form(default=None),
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MediaUploadResponse:
    """Validate, square-crop, resize, strip EXIF, store avatar, and update completeness."""
    raw = await file.read()
    stored = storage_service.process_and_store_avatar(
        raw,
        content_type=file.content_type,
        settings=settings,
        crop_x=crop_x,
        crop_y=crop_y,
        crop_size=crop_size,
    )
    updated = profile_service.update_profile_avatar_url(
        db,
        user=current_user,
        new_avatar_url=stored.relative_url,
        settings=settings,
    )
    return MediaUploadResponse(
        url=stored.relative_url,
        width=stored.width,
        height=stored.height,
        profile_completeness=updated.profile_completeness,
    )


@profiles_router.delete("/me/avatar", response_model=MyProfileResponse)
def remove_my_avatar(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MyProfileResponse:
    """Remove custom avatar and return updated completeness score."""
    return profile_service.update_profile_avatar_url(
        db, user=current_user, new_avatar_url=None, settings=settings
    )


@profiles_router.get("/me/completed-projects", response_model=list[CompletedProjectPrefillItem])
def list_my_completed_projects(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CompletedProjectPrefillItem]:
    """Return completed platform projects eligible for Add to Portfolio pre-fill."""
    return profile_service.list_completed_projects_for_prefill(db, user=current_user)


@profiles_router.get("/username-available", response_model=UsernameAvailabilityResponse)
def check_username_available(
    username: str = Query(..., min_length=1, max_length=60),
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
) -> UsernameAvailabilityResponse:
    """Check whether a handle meets format rules and is available."""
    return profile_service.check_username_availability(db, raw_username=username, viewer=viewer)


@profiles_router.get("/{username}", response_model=PublicProfileResponse)
def get_public_profile(
    username: str,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
    client_ip: str = Depends(get_client_ip),
) -> PublicProfileResponse:
    """Fetch public shareable creator profile (privacy-trimmed when unauthenticated)."""
    return profile_service.get_public_profile(
        db,
        username=username,
        viewer=viewer,
        client_ip=client_ip,
        background_tasks=background_tasks,
    )


@skills_router.get("", response_model=SkillCatalogResponse)
def list_curated_skills(
    q: str | None = Query(default=None, max_length=60),
    category: str | None = Query(default=None, max_length=20),
    db: DbSession = Depends(get_db),
) -> SkillCatalogResponse:
    """Search active curated skills matching name, slug, or aliases."""
    return profile_service.search_skills_catalog(db, query=q, category=category)


@skills_router.post(
    "/requests",
    response_model=SkillRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
def suggest_skill(
    payload: SkillRequestCreate,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SkillRequestResponse:
    """Submit a missing skill suggestion to the admin queue."""
    return profile_service.create_skill_request(db, user=current_user, payload=payload)


@portfolio_router.get("/me", response_model=list[PortfolioItemResponse])
def list_my_portfolio(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[PortfolioItemResponse]:
    """List current user's portfolio showcase items in display order."""
    return profile_service.list_my_portfolio(db, user=current_user)


@portfolio_router.post("/images", response_model=MediaUploadResponse)
async def upload_portfolio_image(
    file: UploadFile = File(...),
    _current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MediaUploadResponse:
    """Validate, resize, strip EXIF, and store a portfolio showcase image."""
    raw = await file.read()
    stored = storage_service.process_and_store_portfolio_image(
        raw, content_type=file.content_type, settings=settings
    )
    return MediaUploadResponse(url=stored.relative_url, width=stored.width, height=stored.height)


@portfolio_router.post(
    "",
    response_model=PortfolioItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_portfolio_item(
    payload: PortfolioItemInput,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PortfolioItemResponse:
    """Create a portfolio item (limit 12)."""
    return profile_service.create_portfolio_item(db, user=current_user, payload=payload)


@portfolio_router.put("/reorder", response_model=list[PortfolioItemResponse])
def reorder_portfolio(
    payload: PortfolioReorderRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[PortfolioItemResponse]:
    """Persist reordered portfolio items."""
    return profile_service.reorder_portfolio_items(db, user=current_user, payload=payload)


@portfolio_router.put("/{item_id}", response_model=PortfolioItemResponse)
def update_portfolio_item(
    item_id: uuid.UUID,
    payload: PortfolioItemInput,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PortfolioItemResponse:
    """Update a portfolio item owned by the signed-in user."""
    return profile_service.update_portfolio_item(
        db, user=current_user, item_id=item_id, payload=payload
    )


@portfolio_router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_portfolio_item(
    item_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete a portfolio item and update profile completeness."""
    profile_service.delete_portfolio_item(db, user=current_user, item_id=item_id)


@people_router.get("", response_model=PeopleDirectoryResponse)
def list_people_directory(
    q: str | None = Query(default=None, max_length=80),
    skill: str | None = Query(default=None, max_length=60),
    location: str | None = Query(default=None, max_length=80),
    experience_level: str | None = Query(default=None, max_length=20),
    min_hours: int | None = Query(default=None, ge=1, le=40),
    max_hours: int | None = Query(default=None, ge=1, le=40),
    sort: str = Query(default="completeness", pattern="^(completeness|availability|newest)$"),
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=20, ge=1, le=50),
    db: DbSession = Depends(get_db),
) -> PeopleDirectoryResponse:
    """Search discoverable creators open to collaboration."""
    return profile_service.search_people_directory(
        db,
        q=q,
        skill=skill,
        location=location,
        experience_level=experience_level,
        min_hours=min_hours,
        max_hours=max_hours,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@media_router.get("/{folder}/{filename}")
def serve_media_file(
    folder: str,
    filename: str,
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Serve sanitized uploaded WebP image assets with nosniff security header."""
    path, media_type = storage_service.resolve_media_file(folder, filename, settings)
    return FileResponse(
        path=path,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "public, max-age=86400",
        },
    )
