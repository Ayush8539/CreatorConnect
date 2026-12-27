import { apiRequest } from "@/shared/lib/api";

import type {
  AdminAuditLogListResponse,
  AdminOverviewStats,
  AdminProjectItem,
  AdminProjectListResponse,
  AdminReportItem,
  AdminReportListResponse,
  AdminSkillCatalogResponse,
  AdminSkillItem,
  AdminSkillRequestItem,
  AdminUserItem,
  AdminUserListResponse,
  ModerationActionType,
  ProjectReviewStatusResponse,
  ReportConfirmationResponse,
  ReportReason,
  ReportTargetType,
  ReviewItem,
  UserReviewsResponse,
} from "./types";

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

export function getProjectReviews(projectId: string): Promise<ProjectReviewStatusResponse> {
  return apiRequest<ProjectReviewStatusResponse>(`/workspace/${projectId}/reviews`);
}

export function createProjectReview(
  projectId: string,
  payload: { reviewee_id: string; rating: number; comment?: string },
): Promise<ReviewItem> {
  return apiRequest<ReviewItem>(`/workspace/${projectId}/reviews`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getPublicUserReviews(username: string): Promise<UserReviewsResponse> {
  return apiRequest<UserReviewsResponse>(`/people/${encodeURIComponent(username)}/reviews`);
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

export function submitReport(payload: {
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  details?: string;
}): Promise<ReportConfirmationResponse> {
  return apiRequest<ReportConfirmationResponse>("/reports", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export function getAdminOverview(): Promise<AdminOverviewStats> {
  return apiRequest<AdminOverviewStats>("/admin/overview");
}

export function listAdminReports(params?: {
  status?: string;
  target_type?: string;
  reason?: string;
}): Promise<AdminReportListResponse> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.target_type) qs.set("target_type", params.target_type);
  if (params?.reason) qs.set("reason", params.reason);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<AdminReportListResponse>(`/admin/reports${suffix}`);
}

export function performModerationAction(
  reportId: string,
  payload: { action: ModerationActionType; reason: string; notify_reporter?: boolean },
): Promise<{ report: AdminReportItem; action: ModerationActionType; message: string }> {
  return apiRequest(`/admin/reports/${reportId}/action`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAdminUsers(params?: {
  q?: string;
  active_only?: boolean;
}): Promise<AdminUserListResponse> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.active_only !== undefined) qs.set("active_only", String(params.active_only));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<AdminUserListResponse>(`/admin/users${suffix}`);
}

export function updateAdminUserStatus(
  userId: string,
  payload: { is_active: boolean; reason: string },
): Promise<AdminUserItem> {
  return apiRequest<AdminUserItem>(`/admin/users/${userId}/status`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAdminProjects(params?: {
  q?: string;
  status?: string;
}): Promise<AdminProjectListResponse> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<AdminProjectListResponse>(`/admin/projects${suffix}`);
}

export function updateAdminProjectStatus(
  projectId: string,
  payload: { action: "deactivate" | "restore"; reason: string },
): Promise<AdminProjectItem> {
  return apiRequest<AdminProjectItem>(`/admin/projects/${projectId}/status`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getAdminSkillsCatalog(): Promise<AdminSkillCatalogResponse> {
  return apiRequest<AdminSkillCatalogResponse>("/admin/skills");
}

export function createAdminSkill(payload: {
  name: string;
  category: string;
  aliases?: string[];
}): Promise<AdminSkillItem> {
  return apiRequest<AdminSkillItem>("/admin/skills", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminSkill(
  skillId: string,
  payload: { name?: string; category?: string; is_active?: boolean },
): Promise<AdminSkillItem> {
  return apiRequest<AdminSkillItem>(`/admin/skills/${skillId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function mergeAdminSkills(payload: {
  source_skill_id: string;
  target_skill_id: string;
  reason?: string;
}): Promise<AdminSkillItem> {
  return apiRequest<AdminSkillItem>("/admin/skills/merge", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function reviewAdminSkillRequest(
  requestId: string,
  payload: { decision: "approve" | "reject"; reason?: string },
): Promise<AdminSkillRequestItem> {
  return apiRequest<AdminSkillRequestItem>(`/admin/skill-requests/${requestId}/review`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAdminAuditLogs(params?: {
  action?: string;
  target_type?: string;
}): Promise<AdminAuditLogListResponse> {
  const qs = new URLSearchParams();
  if (params?.action) qs.set("action", params.action);
  if (params?.target_type) qs.set("target_type", params.target_type);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<AdminAuditLogListResponse>(`/admin/audit-logs${suffix}`);
}
