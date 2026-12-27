import type { UserSkill } from "@/features/profile/types";
import type { RoleSkillItem } from "@/features/projects/types";
import { apiRequest } from "@/shared/lib/api";

import type {
  ApplicationItem,
  ApplicationStatus,
  BulkRejectResponse,
  ClientSkillMatchPreview,
  InvitableProjectOption,
  InvitationItem,
  InvitationListResponse,
  InvitationStatus,
  MyApplicationsResponse,
  ProjectApplicationsManagerResponse,
  ProjectMembersListResponse,
} from "./types";

export function applyToRole(
  projectId: string,
  roleId: string,
  payload: { message: string; portfolio_item_id?: string | null },
): Promise<ApplicationItem> {
  return apiRequest<ApplicationItem>(`/projects/${projectId}/roles/${roleId}/apply`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchMyApplications(status?: ApplicationStatus): Promise<MyApplicationsResponse> {
  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  const query = qs.toString();
  return apiRequest<MyApplicationsResponse>(`/applications/mine${query ? `?${query}` : ""}`);
}

export function withdrawApplication(applicationId: string): Promise<ApplicationItem> {
  return apiRequest<ApplicationItem>(`/applications/${applicationId}/withdraw`, {
    method: "POST",
  });
}

export function fetchProjectApplications(
  projectId: string,
  params?: {
    role_id?: string;
    status?: ApplicationStatus;
    sort?: "newest" | "oldest" | "match";
  },
): Promise<ProjectApplicationsManagerResponse> {
  const qs = new URLSearchParams();
  if (params?.role_id) qs.set("role_id", params.role_id);
  if (params?.status) qs.set("status", params.status);
  if (params?.sort) qs.set("sort", params.sort);
  const query = qs.toString();
  return apiRequest<ProjectApplicationsManagerResponse>(
    `/projects/${projectId}/applications${query ? `?${query}` : ""}`,
  );
}

export function acceptApplication(applicationId: string): Promise<ApplicationItem> {
  return apiRequest<ApplicationItem>(`/applications/${applicationId}/accept`, {
    method: "POST",
  });
}

export function rejectApplication(
  applicationId: string,
  decisionNote?: string | null,
): Promise<ApplicationItem> {
  return apiRequest<ApplicationItem>(`/applications/${applicationId}/reject`, {
    method: "POST",
    body: JSON.stringify({ decision_note: decisionNote || null }),
  });
}

export function bulkRejectApplications(
  projectId: string,
  payload: { role_id?: string; application_ids?: string[]; decision_note?: string | null },
): Promise<BulkRejectResponse> {
  return apiRequest<BulkRejectResponse>(`/projects/${projectId}/applications/bulk-reject`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchInvitableProjects(): Promise<InvitableProjectOption[]> {
  return apiRequest<InvitableProjectOption[]>("/invitations/invitable-projects");
}

export function fetchMyInvitations(status?: InvitationStatus): Promise<InvitationListResponse> {
  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  const query = qs.toString();
  return apiRequest<InvitationListResponse>(`/invitations/mine${query ? `?${query}` : ""}`);
}

export function fetchProjectInvitations(projectId: string): Promise<InvitationListResponse> {
  return apiRequest<InvitationListResponse>(`/projects/${projectId}/invitations`);
}

export function createProjectInvitation(
  projectId: string,
  payload: { invitee_id: string; role_id: string; message?: string | null },
): Promise<InvitationItem> {
  return apiRequest<InvitationItem>(`/projects/${projectId}/invitations`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function acceptInvitation(invitationId: string): Promise<InvitationItem> {
  return apiRequest<InvitationItem>(`/invitations/${invitationId}/accept`, {
    method: "POST",
  });
}

export function declineInvitation(invitationId: string): Promise<InvitationItem> {
  return apiRequest<InvitationItem>(`/invitations/${invitationId}/decline`, {
    method: "POST",
  });
}

export function cancelInvitation(invitationId: string): Promise<InvitationItem> {
  return apiRequest<InvitationItem>(`/invitations/${invitationId}/cancel`, {
    method: "POST",
  });
}

export function fetchProjectMembers(projectId: string): Promise<ProjectMembersListResponse> {
  return apiRequest<ProjectMembersListResponse>(`/projects/${projectId}/members`);
}

export function removeProjectMember(
  projectId: string,
  userId: string,
  reason: string,
): Promise<ProjectMembersListResponse> {
  return apiRequest<ProjectMembersListResponse>(`/projects/${projectId}/members/${userId}/remove`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function leaveProject(projectId: string): Promise<ProjectMembersListResponse> {
  return apiRequest<ProjectMembersListResponse>(`/projects/${projectId}/leave`, {
    method: "POST",
  });
}

export function transferProjectOwnership(
  projectId: string,
  payload: { new_owner_id: string; current_password: string },
): Promise<ProjectMembersListResponse> {
  return apiRequest<ProjectMembersListResponse>(`/projects/${projectId}/transfer-ownership`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function computeClientSkillMatch(
  roleSkills: RoleSkillItem[],
  userSkills: UserSkill[],
): ClientSkillMatchPreview {
  const ownedIds = new Set(userSkills.map((s) => s.skill_id));
  const ownedNames = new Set(userSkills.map((s) => s.name.toLowerCase()));

  const matchedRequired: RoleSkillItem[] = [];
  const missingRequired: RoleSkillItem[] = [];
  const matchedNice: RoleSkillItem[] = [];
  const missingNice: RoleSkillItem[] = [];

  for (const rs of roleSkills) {
    const matched = ownedIds.has(rs.skill_id) || ownedNames.has(rs.name.toLowerCase());
    if (rs.importance === "required") {
      if (matched) matchedRequired.push(rs);
      else missingRequired.push(rs);
    } else {
      if (matched) matchedNice.push(rs);
      else missingNice.push(rs);
    }
  }

  return { matchedRequired, missingRequired, matchedNice, missingNice };
}
