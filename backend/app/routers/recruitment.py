from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session as DbSession

from app.core.config import Settings, get_settings
from app.core.dependencies import (
    get_current_user,
    get_current_user_optional,
    get_db,
    get_verified_user,
)
from app.models.identity import User
from app.schemas.recruitment import (
    ApplicationCreateRequest,
    ApplicationItemResponse,
    ApplicationRejectRequest,
    BulkRejectRequest,
    BulkRejectResponse,
    InvitableProjectOption,
    InvitationCreateRequest,
    InvitationItemResponse,
    InvitationListResponse,
    MemberRemoveRequest,
    MyApplicationsResponse,
    OwnershipTransferRequest,
    ProjectApplicationsManagerResponse,
    ProjectMembersListResponse,
)
from app.services import recruitment as recruitment_service

applications_router = APIRouter(prefix="/applications", tags=["applications"])
invitations_router = APIRouter(prefix="/invitations", tags=["invitations"])
project_recruitment_router = APIRouter(prefix="/projects", tags=["recruitment"])


@project_recruitment_router.post(
    "/{project_id}/roles/{role_id}/apply",
    response_model=ApplicationItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def apply_to_project_role(
    project_id: uuid.UUID,
    role_id: uuid.UUID,
    payload: ApplicationCreateRequest,
    background_tasks: BackgroundTasks,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_verified_user),
) -> ApplicationItemResponse:
    """Apply to an open project role (verified account required)."""
    return recruitment_service.apply_to_role(
        db,
        project_id=project_id,
        role_id=role_id,
        applicant=current_user,
        payload=payload,
        background_tasks=background_tasks,
    )


@applications_router.get("/mine", response_model=MyApplicationsResponse)
def get_my_applications(
    status_filter: str | None = Query(default=None, alias="status"),
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyApplicationsResponse:
    """List applications submitted by the authenticated user."""
    return recruitment_service.list_my_applications(
        db,
        applicant=current_user,
        status_filter=status_filter,
    )


@applications_router.post("/{application_id}/withdraw", response_model=ApplicationItemResponse)
def withdraw_my_application(
    application_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ApplicationItemResponse:
    """Withdraw a pending role application."""
    return recruitment_service.withdraw_application(
        db,
        application_id=application_id,
        applicant=current_user,
    )


@project_recruitment_router.get(
    "/{project_id}/applications",
    response_model=ProjectApplicationsManagerResponse,
)
def list_project_applications_for_owner(
    project_id: uuid.UUID,
    role_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    sort: str = Query(default="newest", pattern="^(newest|oldest|match)$"),
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectApplicationsManagerResponse:
    """List incoming project applications grouped by role for the project owner."""
    return recruitment_service.list_project_applications(
        db,
        project_id=project_id,
        owner=current_user,
        role_id=role_id,
        status_filter=status_filter,
        sort=sort,
    )


@applications_router.post("/{application_id}/accept", response_model=ApplicationItemResponse)
def accept_role_application(
    application_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ApplicationItemResponse:
    """Atomically accept a pending application and reserve the role slot."""
    return recruitment_service.accept_application(
        db,
        application_id=application_id,
        owner=current_user,
    )


@applications_router.post("/{application_id}/reject", response_model=ApplicationItemResponse)
def reject_role_application(
    application_id: uuid.UUID,
    payload: ApplicationRejectRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ApplicationItemResponse:
    """Decline a pending application with an optional note."""
    return recruitment_service.reject_application(
        db,
        application_id=application_id,
        owner=current_user,
        payload=payload,
    )


@project_recruitment_router.post(
    "/{project_id}/applications/bulk-reject",
    response_model=BulkRejectResponse,
)
def bulk_reject_project_applications(
    project_id: uuid.UUID,
    payload: BulkRejectRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BulkRejectResponse:
    """Bulk reject pending applications on a project or role."""
    return recruitment_service.bulk_reject_applications(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
    )


@invitations_router.get("/mine", response_model=InvitationListResponse)
def get_my_invitations(
    status_filter: str | None = Query(default=None, alias="status"),
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InvitationListResponse:
    """List direct invitations received by the signed-in user."""
    return recruitment_service.list_my_invitations(
        db,
        invitee=current_user,
        status_filter=status_filter,
    )


@invitations_router.get("/invitable-projects", response_model=list[InvitableProjectOption])
def get_invitable_projects(
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[InvitableProjectOption]:
    """List open owner projects with unfilled open roles eligible for inviting creators."""
    return recruitment_service.list_invitable_projects(db, owner=current_user)


@project_recruitment_router.get(
    "/{project_id}/invitations",
    response_model=InvitationListResponse,
)
def get_project_invitations(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InvitationListResponse:
    """List invitations sent by a project owner."""
    return recruitment_service.list_project_invitations(
        db,
        project_id=project_id,
        owner=current_user,
    )


@project_recruitment_router.post(
    "/{project_id}/invitations",
    response_model=InvitationItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def send_project_invitation(
    project_id: uuid.UUID,
    payload: InvitationCreateRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_verified_user),
    settings: Settings = Depends(get_settings),
) -> InvitationItemResponse:
    """Invite an open-to-collaborate creator into a specific open role."""
    return recruitment_service.create_invitation(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
        settings=settings,
    )


@invitations_router.post("/{invitation_id}/accept", response_model=InvitationItemResponse)
def accept_project_invitation(
    invitation_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_verified_user),
) -> InvitationItemResponse:
    """Atomically accept a pending invitation and join the project team."""
    return recruitment_service.accept_invitation(
        db,
        invitation_id=invitation_id,
        invitee=current_user,
    )


@invitations_router.post("/{invitation_id}/decline", response_model=InvitationItemResponse)
def decline_project_invitation(
    invitation_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InvitationItemResponse:
    """Decline a pending project invitation."""
    return recruitment_service.decline_invitation(
        db,
        invitation_id=invitation_id,
        invitee=current_user,
    )


@invitations_router.post("/{invitation_id}/cancel", response_model=InvitationItemResponse)
def cancel_project_invitation(
    invitation_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InvitationItemResponse:
    """Cancel a pending invitation as the project owner."""
    return recruitment_service.cancel_invitation(
        db,
        invitation_id=invitation_id,
        owner=current_user,
    )


@project_recruitment_router.get(
    "/{project_id}/members",
    response_model=ProjectMembersListResponse,
)
def get_project_members(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    viewer: User | None = Depends(get_current_user_optional),
) -> ProjectMembersListResponse:
    """List active collaborators on a viewable project."""
    return recruitment_service.list_project_members(
        db,
        project_id=project_id,
        viewer=viewer,
    )


@project_recruitment_router.post(
    "/{project_id}/members/{user_id}/remove",
    response_model=ProjectMembersListResponse,
)
def remove_member_from_project(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: MemberRemoveRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectMembersListResponse:
    """Remove an active team member (requires explanation, unassigns open tasks)."""
    return recruitment_service.remove_project_member(
        db,
        project_id=project_id,
        user_id=user_id,
        owner=current_user,
        payload=payload,
    )


@project_recruitment_router.post(
    "/{project_id}/leave",
    response_model=ProjectMembersListResponse,
)
def leave_project_team(
    project_id: uuid.UUID,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectMembersListResponse:
    """Allow an active non-owner collaborator to leave a project team."""
    return recruitment_service.leave_project(
        db,
        project_id=project_id,
        member=current_user,
    )


@project_recruitment_router.post(
    "/{project_id}/transfer-ownership",
    response_model=ProjectMembersListResponse,
)
def transfer_project_ownership(
    project_id: uuid.UUID,
    payload: OwnershipTransferRequest,
    db: DbSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectMembersListResponse:
    """Verify current password and transfer ownership to an active team member."""
    return recruitment_service.transfer_ownership(
        db,
        project_id=project_id,
        owner=current_user,
        payload=payload,
    )
