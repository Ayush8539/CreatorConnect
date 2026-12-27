export type ReportTargetType = "user" | "project" | "discussion" | "comment" | "review";
export type ReportReason = "spam" | "harassment" | "inappropriate" | "impersonation" | "other";
export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";
export type ModerationActionType =
  "dismiss" | "warn_user" | "hide_content" | "deactivate_project" | "deactivate_user";

export interface ReviewAuthorSummary {
  user_id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
}

export interface ReviewItem {
  id: string;
  project_id: string;
  project_title: string;
  project_slug: string;
  reviewer: ReviewAuthorSummary;
  reviewee: ReviewAuthorSummary;
  rating: number;
  comment: string | null;
  is_hidden: boolean;
  created_at: string;
}

export interface UserReviewsResponse {
  username: string;
  review_count: number;
  average_rating: number | null;
  average_rating_min_threshold: number;
  items: ReviewItem[];
}

export interface ReviewableTeammate {
  user_id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  role_title: string | null;
  already_reviewed: boolean;
}

export interface ProjectReviewStatusResponse {
  project_id: string;
  project_status: string;
  completed_at: string | null;
  window_ends_at: string | null;
  can_review_now: boolean;
  teammates: ReviewableTeammate[];
  submitted_reviews: ReviewItem[];
}

export interface ReportConfirmationResponse {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  status: ReportStatus;
  message: string;
  created_at: string;
}

export interface AdminReportItem {
  id: string;
  reporter_id: string;
  reporter_username: string;
  reporter_name: string;
  target_type: ReportTargetType;
  target_id: string;
  target_summary: string;
  target_link: string | null;
  target_owner_id: string | null;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
}

export interface AdminReportListResponse {
  items: AdminReportItem[];
  total: number;
  open_count: number;
}

export interface WeeklyMetricPoint {
  week_start: string;
  count: number;
}

export interface AdminOverviewStats {
  total_users: number;
  active_users: number;
  projects_by_status: Record<string, number>;
  total_applications: number;
  accepted_teams: number;
  open_reports: number;
  pending_skill_requests: number;
  weekly_signups: WeeklyMetricPoint[];
  weekly_projects: WeeklyMetricPoint[];
  weekly_applications: WeeklyMetricPoint[];
}

export interface AdminUserItem {
  id: string;
  email: string;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  email_verified: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface AdminUserListResponse {
  items: AdminUserItem[];
  total: number;
}

export interface AdminProjectItem {
  id: string;
  title: string;
  slug: string;
  owner_username: string;
  owner_name: string;
  category: string;
  status: string;
  is_deleted: boolean;
  created_at: string;
  published_at: string | null;
}

export interface AdminProjectListResponse {
  items: AdminProjectItem[];
  total: number;
}

export interface AdminSkillItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  is_active: boolean;
  usage_count: number;
  aliases: string[];
}

export interface AdminSkillRequestItem {
  id: string;
  requester_id: string;
  requester_username: string;
  name: string;
  category: string;
  notes: string | null;
  status: string;
  created_at: string;
  reviewed_at: string | null;
}

export interface AdminSkillCatalogResponse {
  skills: AdminSkillItem[];
  skill_requests: AdminSkillRequestItem[];
}

export interface AdminAuditLogItem {
  id: string;
  actor_id: string | null;
  actor_username: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AdminAuditLogListResponse {
  items: AdminAuditLogItem[];
  total: number;
}
