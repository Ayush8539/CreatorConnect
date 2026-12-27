export type TaskStatus = "todo" | "in_progress" | "review" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type MilestoneStatus = "open" | "done";
export type WorkspaceTabId =
  "overview" | "tasks" | "milestones" | "discussions" | "team" | "settings";

export interface WorkspaceMemberSummary {
  user_id: string;
  username: string;
  full_name: string;
  headline: string | null;
  avatar_url: string | null;
  role_id: string | null;
  role_title: string | null;
  is_owner: boolean;
  joined_at: string;
  links: Record<string, string>;
  open_tasks_count: number;
}

export interface WorkspaceMilestone {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  status: MilestoneStatus;
  display_order: number;
  total_tasks: number;
  done_tasks: number;
  is_overdue: boolean;
  suggest_complete: boolean;
  completed_at: string | null;
  created_at: string;
}

export interface TaskAssigneeSummary {
  user_id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
}

export interface TaskCommentItem {
  id: string;
  task_id: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar_url: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceActivityItem {
  id: string;
  type: string;
  target_type: string | null;
  target_id: string | null;
  summary: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar_url: string | null;
  created_at: string;
}

export interface WorkspaceTask {
  id: string;
  project_id: string;
  milestone_id: string | null;
  milestone_title: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignee: TaskAssigneeSummary | null;
  created_by: string;
  creator_name: string;
  creator_username: string;
  due_date: string | null;
  is_overdue: boolean;
  position: number;
  comment_count: number;
  can_delete: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceTaskDetail extends WorkspaceTask {
  comments: TaskCommentItem[];
  activity: WorkspaceActivityItem[];
}

export interface WorkspaceTaskListResponse {
  items: WorkspaceTask[];
  total: number;
  is_read_only: boolean;
}

export interface DiscussionCommentItem {
  id: string;
  discussion_id: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar_url: string | null;
  body: string;
  can_edit: boolean;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceDiscussionSummary {
  id: string;
  project_id: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar_url: string | null;
  title: string;
  body: string;
  is_pinned: boolean;
  is_announcement: boolean;
  is_unread: boolean;
  comment_count: number;
  last_activity_at: string;
  can_edit: boolean;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceDiscussionDetail extends WorkspaceDiscussionSummary {
  comments: DiscussionCommentItem[];
}

export interface WorkspaceDiscussionListResponse {
  items: WorkspaceDiscussionSummary[];
  unread_count: number;
  discussions_locked: boolean;
}

export interface WorkspaceOverview {
  project_id: string;
  project_title: string;
  project_slug: string;
  project_status: "open" | "in_progress" | "completed" | "archived";
  category: string;
  stage: string;
  summary: string;
  repository_url: string | null;
  website_url: string | null;
  completed_at: string | null;
  viewer_is_owner: boolean;
  tasks_read_only: boolean;
  discussions_locked: boolean;
  unread_discussions_count: number;
  total_tasks: number;
  done_tasks: number;
  open_tasks_count: number;
  upcoming_milestone: WorkspaceMilestone | null;
  my_tasks: WorkspaceTask[];
  pinned_announcement: WorkspaceDiscussionSummary | null;
  members: WorkspaceMemberSummary[];
  recent_activity: WorkspaceActivityItem[];
}
