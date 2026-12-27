import type {
  PostedWithinWindow,
  ProjectSearchCard,
  ProjectSearchParams,
  ProjectSort,
  ProjectStage,
  SkillMatchMode,
} from "./types";
import type { ExperienceLevel } from "@/features/profile/types";

export function formatRelativePostedTime(isoDate: string | null): string {
  if (!isoDate) return "Recently";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Recently";
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.max(0, Math.floor(diffMs / 60_000));
  if (diffMins < 60) return diffMins <= 1 ? "Just now" : `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function parseDiscoverySearchParams(searchParams: URLSearchParams): ProjectSearchParams {
  const skillsRaw = searchParams.get("skills");
  const skills = skillsRaw
    ? skillsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const skillModeRaw = searchParams.get("skill_mode");
  const skill_mode: SkillMatchMode = skillModeRaw === "all" ? "all" : "any";

  const remoteRaw = searchParams.get("remote");
  const remote = remoteRaw === "true" ? true : remoteRaw === "false" ? false : undefined;

  const minHoursRaw = searchParams.get("min_hours");
  const maxHoursRaw = searchParams.get("max_hours");
  const minParsed = minHoursRaw ? Number.parseInt(minHoursRaw, 10) : NaN;
  const maxParsed = maxHoursRaw ? Number.parseInt(maxHoursRaw, 10) : NaN;

  const openRolesRaw = searchParams.get("has_open_roles");
  const has_open_roles = openRolesRaw !== "false";

  const pageParsed = Number.parseInt(searchParams.get("page") ?? "1", 10);

  return {
    q: searchParams.get("q") ?? "",
    skills,
    skill_mode,
    category: searchParams.get("category") ?? "",
    stage: (searchParams.get("stage") ?? "") as ProjectStage | "",
    experience_level: (searchParams.get("experience_level") ?? "") as ExperienceLevel | "",
    remote,
    min_hours: Number.isFinite(minParsed) && minParsed >= 1 ? minParsed : undefined,
    max_hours: Number.isFinite(maxParsed) && maxParsed >= 1 ? maxParsed : undefined,
    has_open_roles,
    posted_within: (searchParams.get("posted_within") ?? "") as PostedWithinWindow | "",
    sort: (searchParams.get("sort") as ProjectSort | null) ?? undefined,
    page: Number.isFinite(pageParsed) && pageParsed >= 1 ? pageParsed : 1,
  };
}

export function buildDiscoveryUrlParams(params: ProjectSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  if (params.q && params.q.trim()) next.set("q", params.q.trim());
  if (params.skills && params.skills.length > 0) next.set("skills", params.skills.join(","));
  if (params.skill_mode && params.skill_mode !== "any") next.set("skill_mode", params.skill_mode);
  if (params.category) next.set("category", params.category);
  if (params.stage) next.set("stage", params.stage);
  if (params.experience_level) next.set("experience_level", params.experience_level);
  if (typeof params.remote === "boolean") next.set("remote", String(params.remote));
  if (typeof params.min_hours === "number") next.set("min_hours", String(params.min_hours));
  if (typeof params.max_hours === "number") next.set("max_hours", String(params.max_hours));
  if (params.has_open_roles === false) next.set("has_open_roles", "false");
  if (params.posted_within) next.set("posted_within", params.posted_within);
  if (params.sort) next.set("sort", params.sort);
  if (params.page && params.page > 1) next.set("page", String(params.page));
  return next;
}

export function toggleBookmarkedInList(
  items: ProjectSearchCard[],
  projectId: string,
  nextState: boolean,
): ProjectSearchCard[] {
  return items.map((item) =>
    item.id === projectId ? { ...item, is_bookmarked: nextState } : item,
  );
}
