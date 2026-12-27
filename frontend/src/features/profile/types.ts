export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type CollaborationGoal = "find_projects" | "find_teammates" | "both";

export type SkillCategory =
  "frontend" | "backend" | "mobile" | "data" | "design" | "devops" | "game" | "product" | "other";

export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  frontend: "Frontend",
  backend: "Backend",
  mobile: "Mobile",
  data: "AI & Data",
  design: "Design",
  devops: "DevOps",
  game: "Game Dev",
  product: "Product & Docs",
  other: "Other",
};

export const PROFICIENCY_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Learning",
  2: "Basic",
  3: "Comfortable",
  4: "Strong",
  5: "Expert",
};

export const SUGGESTED_INTERESTS = [
  "Open Source",
  "Developer Tools",
  "EdTech",
  "Civic Tech",
  "Climate Tech",
  "Design Systems",
  "AI Workflows",
  "Indie Games",
  "Campus Apps",
  "Accessibility",
  "Mobile Apps",
  "Productivity",
] as const;

export interface ProfileLinks {
  website?: string | null;
  github?: string | null;
  linkedin?: string | null;
  dribbble?: string | null;
  behance?: string | null;
}

export interface UserSkill {
  id: string;
  skill_id: string;
  name: string;
  slug: string;
  category: SkillCategory | string;
  proficiency: 1 | 2 | 3 | 4 | 5;
  proficiency_label: string;
  years_experience: number | string;
}

export interface PortfolioItem {
  id: string;
  title: string;
  description: string | null;
  project_url: string | null;
  repository_url: string | null;
  image_urls: string[];
  tags: string[];
  display_order: number;
  linked_project_id: string | null;
  created_at: string;
}

export interface PublicProjectSummary {
  id: string;
  title: string;
  slug: string;
  summary: string;
  status: string;
  category: string;
  is_owner: boolean;
}

export interface MyProfile {
  id: string;
  user_id: string;
  username: string;
  full_name: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  experience_level: ExperienceLevel;
  availability_hours_per_week: number;
  open_to_collaborate: boolean;
  interests: string[];
  links: Record<string, string>;
  profile_completeness: number;
  completeness_next_steps: string[];
  can_change_username: boolean;
  username_changed_at: string | null;
  username_next_change_at: string | null;
  collaboration_goal: CollaborationGoal | null;
  onboarding_step: number;
  onboarding_completed_at: string | null;
  is_verified: boolean;
  member_since: string;
  skills: UserSkill[];
  portfolio_items: PortfolioItem[];
}

export interface PublicProfile {
  user_id?: string | null;
  username: string;
  full_name: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  experience_level: ExperienceLevel;
  availability_hours_per_week: number;
  open_to_collaborate: boolean;
  interests: string[];
  links: Record<string, string>;
  profile_completeness: number;
  collaboration_goal: CollaborationGoal | null;
  member_since: string;
  is_authenticated_view: boolean;
  is_limited_preview: boolean;
  skills: UserSkill[];
  portfolio_items: PortfolioItem[];
  projects: PublicProjectSummary[];
  review_count: number;
  average_rating: number | null;
}

export interface SkillCatalogItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  aliases: string[];
}

export interface SkillCatalogResponse {
  items: SkillCatalogItem[];
  categories: string[];
}

export interface UsernameAvailability {
  username: string;
  available: boolean;
  reason: string | null;
}

export interface ProfileUpdatePayload {
  full_name: string;
  username: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  experience_level: ExperienceLevel;
  availability_hours_per_week: number;
  open_to_collaborate: boolean;
  interests: string[];
  links: ProfileLinks;
  collaboration_goal?: CollaborationGoal | null;
}

export interface OnboardingUpdatePayload {
  full_name?: string;
  headline?: string | null;
  location?: string | null;
  experience_level?: ExperienceLevel;
  availability_hours_per_week?: number;
  open_to_collaborate?: boolean;
  interests?: string[];
  collaboration_goal?: CollaborationGoal;
  onboarding_step?: number;
  completed?: boolean;
}

export interface UserSkillAssignment {
  skill_id: string;
  proficiency: 1 | 2 | 3 | 4 | 5;
  years_experience: number;
}

export interface SkillRequestResponse {
  id: string;
  name: string;
  category: string;
  notes: string | null;
  status: string;
  created_at: string;
}

export interface PortfolioItemPayload {
  title: string;
  description?: string | null;
  project_url?: string | null;
  repository_url?: string | null;
  image_urls?: string[];
  tags?: string[];
  linked_project_id?: string | null;
}

export interface MediaUploadResponse {
  url: string;
  width: number;
  height: number;
  profile_completeness?: number | null;
}

export interface CompletedProjectPrefill {
  id: string;
  title: string;
  slug: string;
  summary: string;
  repository_url: string | null;
  website_url: string | null;
  tags: string[];
  completed_at: string | null;
}

export interface PersonTopSkill {
  id: string;
  name: string;
  category: string;
  proficiency: 1 | 2 | 3 | 4 | 5;
}

export interface PersonSummary {
  user_id: string;
  username: string;
  full_name: string;
  headline: string | null;
  location: string | null;
  avatar_url: string | null;
  experience_level: ExperienceLevel;
  availability_hours_per_week: number;
  profile_completeness: number;
  top_skills: PersonTopSkill[];
}

export interface PeopleDirectoryResponse {
  items: PersonSummary[];
  total: number;
  page: number;
  page_size: number;
}
