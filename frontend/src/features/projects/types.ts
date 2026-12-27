import type { ExperienceLevel } from "@/features/profile/types";

export const PROJECT_CATEGORIES = [
  "Web Apps",
  "AI & Data",
  "Developer Tools",
  "Design & Creative",
  "Mobile",
  "Games",
  "Civic & Campus",
  "EdTech",
  "Other",
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];
export type ProjectStage = "idea" | "prototype" | "building" | "launched";
export type ProjectStatus = "draft" | "open" | "in_progress" | "completed" | "archived";
export type RoleSkillImportance = "required" | "nice_to_have";

export const PROJECT_STAGE_OPTIONS: ReadonlyArray<{ value: ProjectStage; label: string }> = [
  { value: "idea", label: "Idea" },
  { value: "prototype", label: "Prototype" },
  { value: "building", label: "Building" },
  { value: "launched", label: "Launched" },
];

export const PROJECT_DURATION_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "2-4 weeks", label: "2-4 weeks" },
  { value: "1-2 months", label: "1-2 months" },
  { value: "3-6 months", label: "3-6 months" },
  { value: "Ongoing", label: "Ongoing" },
];

export interface RoleSkillInput {
  skill_id: string;
  importance: RoleSkillImportance;
}

export interface RoleCreatePayload {
  title: string;
  description: string;
  slots: number;
  experience_level: ExperienceLevel;
  skills: RoleSkillInput[];
}

export interface RoleUpdatePayload {
  title: string;
  description: string;
  slots: number;
  experience_level: ExperienceLevel;
  is_open?: boolean | null;
  skills?: RoleSkillInput[] | null;
}

export interface ProjectCreatePayload {
  title: string;
  summary: string;
  category: string;
  stage: ProjectStage;
  description?: string;
  tags?: string[];
  cover_image_url?: string | null;
  is_remote?: boolean;
  location?: string | null;
  expected_duration?: string | null;
  weekly_commitment_hours?: number | null;
  repository_url?: string | null;
  website_url?: string | null;
  roles?: RoleCreatePayload[];
}

export interface ProjectUpdatePayload {
  title?: string;
  summary?: string;
  category?: string;
  stage?: ProjectStage;
  description?: string;
  tags?: string[];
  cover_image_url?: string | null;
  is_remote?: boolean;
  location?: string | null;
  expected_duration?: string | null;
  weekly_commitment_hours?: number | null;
  repository_url?: string | null;
  website_url?: string | null;
}

export interface RoleSkillItem {
  id: string;
  skill_id: string;
  name: string;
  slug: string;
  category: string;
  importance: RoleSkillImportance | string;
}

export interface ProjectRoleItem {
  id: string;
  project_id: string;
  title: string;
  description: string;
  slots: number;
  filled_count: number;
  experience_level: ExperienceLevel | string;
  is_open: boolean;
  skills: RoleSkillItem[];
  apply_eligible: boolean;
  apply_disabled_reason: string | null;
}

export interface ProjectOwnerCard {
  user_id: string;
  username: string;
  full_name: string;
  headline: string | null;
  avatar_url: string | null;
}

export interface ProjectMemberSummary {
  user_id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  role_title: string | null;
  is_owner: boolean;
  joined_at: string;
}

export interface ProjectBriefCard {
  id: string;
  title: string;
  slug: string;
  summary: string;
  category: string;
  stage: ProjectStage | string;
  status: ProjectStatus;
  cover_image_url: string | null;
  open_roles_count: number;
  total_roles_count: number;
  weekly_commitment_hours: number | null;
  is_remote: boolean;
  created_at: string;
  published_at: string | null;
}

export interface ActivityEventSummary {
  id: string;
  type: string;
  summary: string;
  actor_name: string | null;
  created_at: string;
}

export interface ProjectDetail {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  stage: ProjectStage | string;
  status: ProjectStatus;
  is_remote: boolean;
  location: string | null;
  expected_duration: string | null;
  weekly_commitment_hours: number | null;
  cover_image_url: string | null;
  repository_url: string | null;
  website_url: string | null;
  tags: string[];
  published_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
  can_edit: boolean;
  can_publish: boolean;
  is_bookmarked: boolean;
  publish_missing_items: string[];
  owner: ProjectOwnerCard;
  roles: ProjectRoleItem[];
  members: ProjectMemberSummary[];
  more_from_owner: ProjectBriefCard[];
  applications_by_status: Record<string, number> | null;
}

export interface ProjectOwnerDashboard {
  project: ProjectDetail;
  applications_by_status: Record<string, number>;
  open_roles_count: number;
  total_slots: number;
  filled_slots: number;
  open_tasks_count: number;
  members: ProjectMemberSummary[];
  recent_activity: ActivityEventSummary[];
}

export interface MyProjectsResponse {
  owned: ProjectBriefCard[];
  joined: ProjectBriefCard[];
}

export type ProjectSort = "newest" | "relevant" | "most_bookmarked" | "best_match" | "closing_soon";
export type SkillMatchMode = "any" | "all";
export type PostedWithinWindow = "24h" | "7d" | "30d";

export interface ProjectSearchParams {
  q?: string;
  skills?: string[];
  skill_mode?: SkillMatchMode;
  category?: string;
  stage?: ProjectStage | "";
  experience_level?: ExperienceLevel | "";
  remote?: boolean;
  min_hours?: number;
  max_hours?: number;
  has_open_roles?: boolean;
  posted_within?: PostedWithinWindow | "";
  sort?: ProjectSort;
  page?: number;
  page_size?: number;
}

export interface ProjectSearchCard {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  stage: ProjectStage | string;
  status: ProjectStatus;
  cover_image_url: string | null;
  is_remote: boolean;
  location: string | null;
  weekly_commitment_hours: number | null;
  skills: string[];
  open_roles_count: number;
  total_roles_count: number;
  owner: ProjectOwnerCard;
  published_at: string | null;
  created_at: string;
  is_bookmarked: boolean;
  matched_skills_count: number | null;
}

export interface ProjectSearchResponse {
  items: ProjectSearchCard[];
  total: number;
  page: number;
  page_size: number;
  applied_sort: ProjectSort | string;
}

export interface FacetBucket {
  value: string;
  count: number;
}

export interface ProjectFacetsResponse {
  categories: FacetBucket[];
  stages: FacetBucket[];
  experience_levels: FacetBucket[];
  remote_count: number;
  onsite_count: number;
}

export interface BookmarkToggleResponse {
  project_id: string;
  is_bookmarked: boolean;
}

export interface BookmarkedProjectsResponse {
  items: ProjectSearchCard[];
  total: number;
  page: number;
  page_size: number;
}

export interface ContinueTaskItem {
  id: string;
  project_id: string;
  project_title: string;
  project_slug: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
}

export interface ContinueApplicationItem {
  id: string;
  project_id: string;
  project_title: string;
  project_slug: string;
  role_title: string;
  status: string;
  created_at: string;
}

export interface OwnerPendingActionItem {
  project_id: string;
  project_title: string;
  project_slug: string;
  pending_count: number;
}

export interface DashboardContinueSection {
  drafts: ProjectBriefCard[];
  tasks_due: ContinueTaskItem[];
  pending_applications: ContinueApplicationItem[];
}

export interface DashboardSummary {
  full_name: string;
  username: string;
  profile_completeness: number;
  completeness_next_steps: string[];
  continue_items: DashboardContinueSection;
  suggested_projects: ProjectSearchCard[];
  trending_projects: ProjectSearchCard[];
  recently_posted: ProjectSearchCard[];
  owner_pending_actions: OwnerPendingActionItem[];
}
