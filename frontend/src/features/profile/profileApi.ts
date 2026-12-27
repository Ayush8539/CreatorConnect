import { apiRequest } from "@/shared/lib/api";

import type {
  CompletedProjectPrefill,
  MediaUploadResponse,
  MyProfile,
  OnboardingUpdatePayload,
  PeopleDirectoryResponse,
  PortfolioItem,
  PortfolioItemPayload,
  ProfileUpdatePayload,
  PublicProfile,
  SkillCatalogResponse,
  SkillRequestResponse,
  UsernameAvailability,
  UserSkillAssignment,
} from "./types";

export function fetchMyProfile(): Promise<MyProfile> {
  return apiRequest<MyProfile>("/profiles/me", { method: "GET" });
}

export function updateMyProfile(payload: ProfileUpdatePayload): Promise<MyProfile> {
  return apiRequest<MyProfile>("/profiles/me", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function updateOnboarding(payload: OnboardingUpdatePayload): Promise<MyProfile> {
  return apiRequest<MyProfile>("/profiles/me/onboarding", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function uploadAvatar(
  file: File,
  crop?: { cropX?: number; cropY?: number; cropSize?: number },
): Promise<MediaUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  if (crop?.cropX !== undefined) form.append("crop_x", String(crop.cropX));
  if (crop?.cropY !== undefined) form.append("crop_y", String(crop.cropY));
  if (crop?.cropSize !== undefined) form.append("crop_size", String(crop.cropSize));
  return apiRequest<MediaUploadResponse>("/profiles/me/avatar", {
    method: "POST",
    body: form,
  });
}

export function removeAvatar(): Promise<MyProfile> {
  return apiRequest<MyProfile>("/profiles/me/avatar", { method: "DELETE" });
}

export function checkUsernameAvailability(username: string): Promise<UsernameAvailability> {
  return apiRequest<UsernameAvailability>(
    `/profiles/username-available?username=${encodeURIComponent(username)}`,
    { method: "GET" },
  );
}

export function searchSkillsCatalog(params?: {
  q?: string;
  category?: string;
}): Promise<SkillCatalogResponse> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.category) qs.set("category", params.category);
  const query = qs.toString();
  return apiRequest<SkillCatalogResponse>(`/skills${query ? `?${query}` : ""}`, {
    method: "GET",
  });
}

export function replaceMySkills(skills: UserSkillAssignment[]): Promise<MyProfile> {
  return apiRequest<MyProfile>("/profiles/me/skills", {
    method: "PUT",
    body: JSON.stringify({ skills }),
  });
}

export function suggestSkill(payload: {
  name: string;
  category: string;
  notes?: string | null;
}): Promise<SkillRequestResponse> {
  return apiRequest<SkillRequestResponse>("/skills/requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchCompletedProjectsForPrefill(): Promise<CompletedProjectPrefill[]> {
  return apiRequest<CompletedProjectPrefill[]>("/profiles/me/completed-projects", {
    method: "GET",
  });
}

export function uploadPortfolioImage(file: File): Promise<MediaUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<MediaUploadResponse>("/portfolio/images", {
    method: "POST",
    body: form,
  });
}

export function createPortfolioItem(payload: PortfolioItemPayload): Promise<PortfolioItem> {
  return apiRequest<PortfolioItem>("/portfolio", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePortfolioItem(
  itemId: string,
  payload: PortfolioItemPayload,
): Promise<PortfolioItem> {
  return apiRequest<PortfolioItem>(`/portfolio/${encodeURIComponent(itemId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deletePortfolioItem(itemId: string): Promise<void> {
  return apiRequest<void>(`/portfolio/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
  });
}

export function reorderPortfolioItems(orderedIds: string[]): Promise<PortfolioItem[]> {
  return apiRequest<PortfolioItem[]>("/portfolio/reorder", {
    method: "PUT",
    body: JSON.stringify({ ordered_ids: orderedIds }),
  });
}

export function fetchPublicProfile(username: string): Promise<PublicProfile> {
  return apiRequest<PublicProfile>(`/profiles/${encodeURIComponent(username)}`, {
    method: "GET",
  });
}

export function searchPeopleDirectory(params?: {
  q?: string;
  skill?: string;
  location?: string;
  experience_level?: string;
  min_hours?: number;
  max_hours?: number;
  sort?: "completeness" | "availability" | "newest";
  page?: number;
  page_size?: number;
}): Promise<PeopleDirectoryResponse> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.skill) qs.set("skill", params.skill);
  if (params?.location) qs.set("location", params.location);
  if (params?.experience_level) qs.set("experience_level", params.experience_level);
  if (params?.min_hours) qs.set("min_hours", String(params.min_hours));
  if (params?.max_hours) qs.set("max_hours", String(params.max_hours));
  if (params?.sort) qs.set("sort", params.sort);
  if (params?.page) qs.set("page", String(params.page));
  if (params?.page_size) qs.set("page_size", String(params.page_size));
  const query = qs.toString();
  return apiRequest<PeopleDirectoryResponse>(`/people${query ? `?${query}` : ""}`, {
    method: "GET",
  });
}
