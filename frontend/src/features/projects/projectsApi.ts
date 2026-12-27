import type { MediaUploadResponse } from "@/features/profile/types";
import { apiRequest } from "@/shared/lib/api";

import type {
  BookmarkedProjectsResponse,
  BookmarkToggleResponse,
  DashboardSummary,
  MyProjectsResponse,
  ProjectCreatePayload,
  ProjectDetail,
  ProjectFacetsResponse,
  ProjectOwnerDashboard,
  ProjectSearchCard,
  ProjectSearchParams,
  ProjectSearchResponse,
  ProjectUpdatePayload,
  RoleCreatePayload,
  RoleSkillInput,
  RoleUpdatePayload,
} from "./types";

export function searchProjects(
  params: ProjectSearchParams,
  signal?: AbortSignal,
): Promise<ProjectSearchResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.skills && params.skills.length > 0) {
    qs.set("skills", params.skills.join(","));
  }
  if (params.skill_mode && params.skill_mode !== "any") {
    qs.set("skill_mode", params.skill_mode);
  }
  if (params.category) qs.set("category", params.category);
  if (params.stage) qs.set("stage", params.stage);
  if (params.experience_level) qs.set("experience_level", params.experience_level);
  if (typeof params.remote === "boolean") qs.set("remote", String(params.remote));
  if (typeof params.min_hours === "number") qs.set("min_hours", String(params.min_hours));
  if (typeof params.max_hours === "number") qs.set("max_hours", String(params.max_hours));
  if (typeof params.has_open_roles === "boolean") {
    qs.set("has_open_roles", String(params.has_open_roles));
  }
  if (params.posted_within) qs.set("posted_within", params.posted_within);
  if (params.sort) qs.set("sort", params.sort);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));

  const query = qs.toString();
  return apiRequest<ProjectSearchResponse>(`/projects${query ? `?${query}` : ""}`, {
    method: "GET",
    signal,
  });
}

export function fetchProjectFacets(signal?: AbortSignal): Promise<ProjectFacetsResponse> {
  return apiRequest<ProjectFacetsResponse>("/projects/facets", { method: "GET", signal });
}

export function fetchTrendingProjects(limit = 6): Promise<ProjectSearchCard[]> {
  return apiRequest<ProjectSearchCard[]>(`/projects/trending?limit=${limit}`, { method: "GET" });
}

export function bookmarkProject(projectId: string): Promise<BookmarkToggleResponse> {
  return apiRequest<BookmarkToggleResponse>(`/projects/${encodeURIComponent(projectId)}/bookmark`, {
    method: "POST",
  });
}

export function unbookmarkProject(projectId: string): Promise<void> {
  return apiRequest<void>(`/projects/${encodeURIComponent(projectId)}/bookmark`, {
    method: "DELETE",
  });
}

export function fetchSavedProjects(page = 1, pageSize = 18): Promise<BookmarkedProjectsResponse> {
  return apiRequest<BookmarkedProjectsResponse>(`/bookmarks?page=${page}&page_size=${pageSize}`, {
    method: "GET",
  });
}

export function fetchDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>("/dashboard", { method: "GET" });
}

export function dismissDashboardSuggestion(projectId: string): Promise<void> {
  return apiRequest<void>(`/dashboard/suggestions/${encodeURIComponent(projectId)}/dismiss`, {
    method: "POST",
  });
}

export function logSuggestionClick(
  projectId: string,
  source: "dashboard" | "discovery" | "trending" = "dashboard",
): Promise<void> {
  return apiRequest<void>("/dashboard/clicks", {
    method: "POST",
    body: JSON.stringify({ project_id: projectId, source }),
  });
}

export function fetchMyProjects(): Promise<MyProjectsResponse> {
  return apiRequest<MyProjectsResponse>("/projects/mine", { method: "GET" });
}

export function fetchProjectDetail(slugOrId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(slugOrId)}`, {
    method: "GET",
  });
}

export function fetchProjectDashboard(projectId: string): Promise<ProjectOwnerDashboard> {
  return apiRequest<ProjectOwnerDashboard>(`/projects/${encodeURIComponent(projectId)}/dashboard`, {
    method: "GET",
  });
}

export function uploadProjectCover(file: File): Promise<MediaUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<MediaUploadResponse>("/projects/cover", {
    method: "POST",
    body: form,
  });
}

export function createProjectDraft(payload: ProjectCreatePayload): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>("/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateProject(
  projectId: string,
  payload: ProjectUpdatePayload,
): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteProject(projectId: string): Promise<void> {
  return apiRequest<void>(`/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
  });
}

export function publishProject(projectId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/publish`, {
    method: "POST",
  });
}

export function unpublishProject(projectId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/unpublish`, {
    method: "POST",
  });
}

export function startProjectWork(
  projectId: string,
  closeRecruiting: boolean,
): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/start`, {
    method: "POST",
    body: JSON.stringify({ close_recruiting: closeRecruiting }),
  });
}

export function completeProject(projectId: string, confirm: boolean): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/complete`, {
    method: "POST",
    body: JSON.stringify({ confirm }),
  });
}

export function archiveProject(projectId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/archive`, {
    method: "POST",
  });
}

export function restoreProject(projectId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/restore`, {
    method: "POST",
  });
}

export function addProjectRole(
  projectId: string,
  payload: RoleCreatePayload,
): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}/roles`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateProjectRole(
  projectId: string,
  roleId: string,
  payload: RoleUpdatePayload,
): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(
    `/projects/${encodeURIComponent(projectId)}/roles/${encodeURIComponent(roleId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export function replaceRoleSkills(
  projectId: string,
  roleId: string,
  skills: RoleSkillInput[],
): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(
    `/projects/${encodeURIComponent(projectId)}/roles/${encodeURIComponent(roleId)}/skills`,
    {
      method: "PUT",
      body: JSON.stringify({ skills }),
    },
  );
}

export function toggleRoleRecruiting(
  projectId: string,
  roleId: string,
  isOpen: boolean,
): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(
    `/projects/${encodeURIComponent(projectId)}/roles/${encodeURIComponent(roleId)}/recruiting`,
    {
      method: "PATCH",
      body: JSON.stringify({ is_open: isOpen }),
    },
  );
}

export function deleteProjectRole(projectId: string, roleId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(
    `/projects/${encodeURIComponent(projectId)}/roles/${encodeURIComponent(roleId)}`,
    {
      method: "DELETE",
    },
  );
}
