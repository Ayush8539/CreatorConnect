from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.dependencies import (
    get_client_ip,
    get_current_user,
    get_current_user_optional,
    get_db,
)
from app.models.identity import User
from app.schemas.profile import MediaUploadResponse
from app.schemas.project import (
    BookmarkToggleResponse,
    MyProjectsResponse,
    PostedWithinWindow,
    ProjectCompleteRequest,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectFacetsResponse,
    ProjectOwnerDashboardResponse,
    ProjectSearchCard,
    ProjectSearchResponse,
    ProjectSort,
    ProjectStage,
    ProjectStartWorkRequest,
    ProjectUpdateRequest,
    RoleCreateRequest,
    RoleSkillsReplaceRequest,
    RoleToggleRequest,
    RoleUpdateRequest,
    SkillMatchMode,
)
from app.services import discovery as discovery_service
from app.services import project as project_service
from app.services import storage as storage_service

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=ProjectSearchResponse)
def search_projects(
    background_tasks: BackgroundTasks,
    q: str | None = Query(default=None, max_length=120),
    skills: list[str] | None = Query(default=None),
    skill_mode: SkillMatchMode = Query(default="any"),
    category: str | None = Query(default=None, max_length=60),
    stage: ProjectStage | None = Query(default=None),
    experience_level: str | None = Query(
        default=None, pattern="^(beginner|intermediate|advanced)$"
    ),
    remote: bool | None = Query(default=None),
    min_hours: int | None = Query(default=None, ge=1, le=60),
    max_hours: int | None = Query(default=None, ge=1, le=60),
    has_open_roles: bool = Query(default=True),
    posted_within: PostedWithinWindow | None = Query(default=None),
    sort: ProjectSort | None = Query(default=None),
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=18, ge=1, le=50),
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
) -> ProjectSearchResponse:
    """Search, filter, sort, and paginate published projects for public discovery."""
    return discovery_service.search_projects(
        db,
        viewer=viewer,
        q=q,
        skills=skills,
        skill_mode=skill_mode,
        category=category,
        stage=stage,
        experience_level=experience_level,
        remote=remote,
        min_hours=min_hours,
        max_hours=max_hours,
        has_open_roles=has_open_roles,
        posted_within=posted_within,
        sort=sort,
        page=page,
        page_size=page_size,
        background_tasks=background_tasks,
    )


@router.get("/facets", response_model=ProjectFacetsResponse)
def get_project_facets(db: DbSession = Depends(get_db)) -> ProjectFacetsResponse:
    """Return facet counts across currently published projects."""
    return discovery_service.get_discovery_facets(db)


@router.get("/trending", response_model=list[ProjectSearchCard])
def list_trending_projects(
    limit: int = Query(default=6, ge=1, le=20),
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
) -> list[ProjectSearchCard]:
    """Return open projects ranked by recent 7-day application and bookmark activity."""
    return discovery_service.list_trending_projects(db, viewer=viewer, limit=limit)


@router.get("/mine", response_model=MyProjectsResponse)
def list_my_projects(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyProjectsResponse:
    """List projects owned or joined by the current creator."""
    return project_service.list_my_projects(db, user=current_user)


@router.post("/cover", response_model=MediaUploadResponse)
async def upload_project_cover(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> MediaUploadResponse:
    """Validate, resize, strip EXIF, and store a WebP project cover image."""
    _ = current_user
    raw = await file.read()
    stored = storage_service.process_and_store_cover_image(
        raw,
        content_type=file.content_type,
        settings=settings,
    )
    return MediaUploadResponse(
        url=stored.relative_url,
        width=stored.width,
        height=stored.height,
    )


@router.post("", response_model=ProjectDetailResponse, status_code=status.HTTP_201_CREATED)
def create_project_draft(
    payload: ProjectCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Create a new draft project with owner membership and optional initial roles."""
    return project_service.create_project_draft(db, owner=current_user, payload=payload)


@router.get("/{slug_or_id}", response_model=ProjectDetailResponse)
def get_project_detail(
    slug_or_id: str,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
    client_ip: str = Depends(get_client_ip),
) -> ProjectDetailResponse:
    """Fetch public or owner view of a project by slug or UUID and track daily view."""
    return project_service.get_project_detail(
        db,
        slug_or_id=slug_or_id,
        viewer=viewer,
        client_ip=client_ip,
        background_tasks=background_tasks,
    )


@router.post("/{project_id}/bookmark", response_model=BookmarkToggleResponse)
def add_project_bookmark(
    project_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BookmarkToggleResponse:
    """Save a project to the authenticated user's private bookmarks."""
    return discovery_service.add_bookmark(
        db,
        project_id=project_id,
        user=current_user,
        background_tasks=background_tasks,
    )


@router.delete("/{project_id}/bookmark", status_code=status.HTTP_204_NO_CONTENT)
def remove_project_bookmark(
    project_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Remove a project from the authenticated user's saved bookmarks."""
    discovery_service.remove_bookmark(
        db,
        project_id=project_id,
        user=current_user,
        background_tasks=background_tasks,
    )


@router.put("/{project_id}", response_model=ProjectDetailResponse)
def update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Save partial or full project edits and notify applicants on material changes."""
    return project_service.update_project(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def soft_delete_project(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Soft delete a draft or member-free project."""
    project_service.soft_delete_project(db, project_id=project_id, owner=current_user)


@router.post("/{project_id}/publish", response_model=ProjectDetailResponse)
def publish_project(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Validate completeness and verified email, then publish draft -> open."""
    return project_service.publish_project(db, project_id=project_id, owner=current_user)


@router.post("/{project_id}/unpublish", response_model=ProjectDetailResponse)
def unpublish_project(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Revert open -> draft when no non-owner members have joined."""
    return project_service.unpublish_project(db, project_id=project_id, owner=current_user)


@router.post("/{project_id}/start", response_model=ProjectDetailResponse)
def start_project_work(
    project_id: uuid.UUID,
    payload: ProjectStartWorkRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Transition open -> in_progress, optionally closing recruiting on open roles."""
    return project_service.start_project_work(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
    )


@router.post("/{project_id}/complete", response_model=ProjectDetailResponse)
def complete_project(
    project_id: uuid.UUID,
    payload: ProjectCompleteRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Mark an in_progress project completed and notify collaborators."""
    return project_service.complete_project(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
    )


@router.post("/{project_id}/archive", response_model=ProjectDetailResponse)
def archive_project(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Archive an open or in_progress project and notify pending applicants."""
    return project_service.archive_project(db, project_id=project_id, owner=current_user)


@router.post("/{project_id}/restore", response_model=ProjectDetailResponse)
def restore_project(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Restore an archived project back to open status."""
    return project_service.restore_project(db, project_id=project_id, owner=current_user)


@router.get("/{project_id}/dashboard", response_model=ProjectOwnerDashboardResponse)
def get_owner_dashboard(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectOwnerDashboardResponse:
    """Return application counts, role summary, members, and activity for owner manage view."""
    return project_service.get_owner_dashboard(db, project_id=project_id, owner=current_user)


@router.post(
    "/{project_id}/roles",
    response_model=ProjectDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_project_role(
    project_id: uuid.UUID,
    payload: RoleCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Add a collaborator role to a project (maximum 8 roles)."""
    return project_service.add_project_role(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
    )


@router.put("/{project_id}/roles/{role_id}", response_model=ProjectDetailResponse)
def update_project_role(
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    payload: RoleUpdateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Update a role enforcing filled-count floor and required skill checks."""
    return project_service.update_project_role(
        db,
        project_id=project_id,
        role_id=role_id,
        owner=current_user,
        payload=payload,
    )


@router.put("/{project_id}/roles/{role_id}/skills", response_model=ProjectDetailResponse)
def replace_role_skills(
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    payload: RoleSkillsReplaceRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Replace required and nice-to-have skills for a collaborator role."""
    return project_service.replace_role_skills(
        db,
        project_id=project_id,
        role_id=role_id,
        owner=current_user,
        skills=payload.skills,
    )


@router.patch("/{project_id}/roles/{role_id}/recruiting", response_model=ProjectDetailResponse)
def toggle_role_recruiting(
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    payload: RoleToggleRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Open or close recruiting on an individual role."""
    return project_service.toggle_role_recruiting(
        db,
        project_id=project_id,
        role_id=role_id,
        owner=current_user,
        is_open=payload.is_open,
    )


@router.delete("/{project_id}/roles/{role_id}", response_model=ProjectDetailResponse)
def delete_project_role(
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailResponse:
    """Delete an unfilled role and notify any pending applicants."""
    return project_service.delete_project_role(
        db,
        project_id=project_id,
        role_id=role_id,
        owner=current_user,
    )
