import type { RoleSkillItem } from "@/features/projects/types";

export type ApplicationStatus = "pending" | "accepted" | "rejected" | "withdrawn";
export type InvitationStatus = "pending" | "accepted" | "declined" | "cancelled" | "expired";

export interface SkillMatchSummary {
  required_total: number;
  required_matched: number;
  nice_to_have_total: number;
  nice_to_have_matched: number;
  matched_required_skills: string[];
  missing_required_skills: string[];
  matched_nice_skills: string[];
  missing_nice_skills: string[];
}

export interface ApplicantProfilePreview {
  user_id: string;
  username: string;
  full_name: string;
  headline: string | null;
  avatar_url: string | null;
  location: string | null;
  availability_hours_per_week: number;
  experience_level: string;
  skills: string[];
}

export interface PortfolioHighlight {
  id: string;
  title: string;
  description: string | null;
  project_url: string | null;
  repository_url: string | null;
}

export interface ApplicationItem {
  id: string;
  project_id: string;
  project_title: string;
  project_slug: string;
  project_status: string;
  role_id: string;
  role_title: string;
  role_slots: number;
  role_filled_count: number;
  role_is_open: boolean;
  applicant_id: string;
  applicant: ApplicantProfilePreview;
  message: string;
  portfolio_item: PortfolioHighlight | null;
  profile_snapshot_url: string;
  status: ApplicationStatus;
  decision_note: string | null;
  decided_at: string | null;
  skill_match: SkillMatchSummary;
  created_at: string;
  updated_at: string;
}

export interface MyApplicationsResponse {
  items: ApplicationItem[];
  counts: Record<string, number>;
}

export interface ProjectApplicationsRoleGroup {
  role_id: string;
  role_title: string;
  slots: number;
  filled_count: number;
  is_open: boolean;
  required_skills: string[];
  nice_to_have_skills: string[];
  counts: Record<string, number>;
  applications: ApplicationItem[];
}

export interface ProjectApplicationsManagerResponse {
  project_id: string;
  project_title: string;
  project_slug: string;
  project_status: string;
  total_counts: Record<string, number>;
  roles: ProjectApplicationsRoleGroup[];
}

export interface BulkRejectResponse {
  rejected_count: number;
  rejected_ids: string[];
}

export interface InvitationItem {
  id: string;
  project_id: string;
  project_title: string;
  project_slug: string;
  project_status: string;
  role_id: string;
  role_title: string;
  role_slots: number;
  role_filled_count: number;
  role_is_open: boolean;
  inviter_id: string;
  inviter_name: string;
  inviter_username: string;
  inviter_avatar_url: string | null;
  invitee_id: string;
  invitee_name: string;
  invitee_username: string;
  invitee_headline: string | null;
  invitee_avatar_url: string | null;
  message: string | null;
  status: InvitationStatus;
  expires_at: string;
  responded_at: string | null;
  created_at: string;
}

export interface InvitationListResponse {
  items: InvitationItem[];
  counts: Record<string, number>;
}

export interface InvitableRoleOption {
  role_id: string;
  title: string;
  slots: number;
  filled_count: number;
}

export interface InvitableProjectOption {
  project_id: string;
  title: string;
  slug: string;
  roles: InvitableRoleOption[];
}

export interface ProjectMemberDetail {
  id: string;
  user_id: string;
  username: string;
  full_name: string;
  headline: string | null;
  avatar_url: string | null;
  role_id: string | null;
  role_title: string | null;
  is_owner: boolean;
  joined_at: string;
  open_tasks_count: number;
}

export interface ProjectMembersListResponse {
  project_id: string;
  project_title: string;
  project_slug: string;
  project_status: string;
  viewer_is_owner: boolean;
  viewer_is_member: boolean;
  members: ProjectMemberDetail[];
}

export interface ClientSkillMatchPreview {
  matchedRequired: RoleSkillItem[];
  missingRequired: RoleSkillItem[];
  matchedNice: RoleSkillItem[];
  missingNice: RoleSkillItem[];
}
