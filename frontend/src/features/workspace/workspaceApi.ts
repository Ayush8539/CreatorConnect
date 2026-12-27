import { apiRequest } from "@/shared/lib/api";

import type {
  MilestoneStatus,
  TaskPriority,
  TaskStatus,
  WorkspaceActivityItem,
  WorkspaceDiscussionDetail,
  WorkspaceDiscussionListResponse,
  WorkspaceDiscussionSummary,
  WorkspaceMilestone,
  WorkspaceOverview,
  WorkspaceTask,
  WorkspaceTaskDetail,
  WorkspaceTaskListResponse,
} from "./types";

export function fetchWorkspaceOverview(projectId: string): Promise<WorkspaceOverview> {
  return apiRequest<WorkspaceOverview>(`/workspace/${projectId}/overview`);
}

export function fetchWorkspaceActivity(projectId: string): Promise<WorkspaceActivityItem[]> {
  return apiRequest<WorkspaceActivityItem[]>(`/workspace/${projectId}/activity`);
}

export function fetchWorkspaceTasks(
  projectId: string,
  params?: {
    assignee_id?: string;
    priority?: TaskPriority;
    milestone_id?: string;
    overdue?: boolean;
    my_tasks?: boolean;
    q?: string;
  },
): Promise<WorkspaceTaskListResponse> {
  const qs = new URLSearchParams();
  if (params?.assignee_id) qs.set("assignee_id", params.assignee_id);
  if (params?.priority) qs.set("priority", params.priority);
  if (params?.milestone_id) qs.set("milestone_id", params.milestone_id);
  if (params?.overdue) qs.set("overdue", "true");
  if (params?.my_tasks) qs.set("my_tasks", "true");
  if (params?.q) qs.set("q", params.q);
  const query = qs.toString();
  return apiRequest<WorkspaceTaskListResponse>(
    `/workspace/${projectId}/tasks${query ? `?${query}` : ""}`,
  );
}

export function createWorkspaceTask(
  projectId: string,
  payload: {
    title: string;
    description?: string | null;
    status?: TaskStatus;
    priority?: TaskPriority;
    assignee_id?: string | null;
    milestone_id?: string | null;
    due_date?: string | null;
  },
): Promise<WorkspaceTaskDetail> {
  return apiRequest<WorkspaceTaskDetail>(`/workspace/${projectId}/tasks`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchTaskDetail(taskId: string): Promise<WorkspaceTaskDetail> {
  return apiRequest<WorkspaceTaskDetail>(`/tasks/${taskId}`);
}

export function updateWorkspaceTask(
  taskId: string,
  payload: {
    title?: string;
    description?: string | null;
    priority?: TaskPriority;
    assignee_id?: string | null;
    milestone_id?: string | null;
    due_date?: string | null;
    clear_assignee?: boolean;
    clear_milestone?: boolean;
    clear_due_date?: boolean;
  },
): Promise<WorkspaceTaskDetail> {
  return apiRequest<WorkspaceTaskDetail>(`/tasks/${taskId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function moveWorkspaceTask(
  taskId: string,
  payload: { status: TaskStatus; target_index?: number; position?: number },
): Promise<WorkspaceTask> {
  return apiRequest<WorkspaceTask>(`/tasks/${taskId}/move`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteWorkspaceTask(taskId: string): Promise<void> {
  return apiRequest<void>(`/tasks/${taskId}`, {
    method: "DELETE",
  });
}

export function postTaskComment(taskId: string, body: string): Promise<WorkspaceTaskDetail> {
  return apiRequest<WorkspaceTaskDetail>(`/tasks/${taskId}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function fetchWorkspaceMilestones(projectId: string): Promise<WorkspaceMilestone[]> {
  return apiRequest<WorkspaceMilestone[]>(`/workspace/${projectId}/milestones`);
}

export function createWorkspaceMilestone(
  projectId: string,
  payload: { title: string; description?: string | null; due_date?: string | null },
): Promise<WorkspaceMilestone> {
  return apiRequest<WorkspaceMilestone>(`/workspace/${projectId}/milestones`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateWorkspaceMilestone(
  milestoneId: string,
  payload: {
    title?: string;
    description?: string | null;
    due_date?: string | null;
    status?: MilestoneStatus;
  },
): Promise<WorkspaceMilestone> {
  return apiRequest<WorkspaceMilestone>(`/milestones/${milestoneId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function reorderWorkspaceMilestones(
  projectId: string,
  milestoneIds: string[],
): Promise<WorkspaceMilestone[]> {
  return apiRequest<WorkspaceMilestone[]>(`/workspace/${projectId}/milestones/reorder`, {
    method: "PUT",
    body: JSON.stringify({ milestone_ids: milestoneIds }),
  });
}

export function deleteWorkspaceMilestone(milestoneId: string): Promise<void> {
  return apiRequest<void>(`/milestones/${milestoneId}`, {
    method: "DELETE",
  });
}

export function fetchWorkspaceDiscussions(
  projectId: string,
): Promise<WorkspaceDiscussionListResponse> {
  return apiRequest<WorkspaceDiscussionListResponse>(`/workspace/${projectId}/discussions`);
}

export function createWorkspaceDiscussion(
  projectId: string,
  payload: {
    title: string;
    body: string;
    is_announcement?: boolean;
    is_pinned?: boolean;
  },
): Promise<WorkspaceDiscussionDetail> {
  return apiRequest<WorkspaceDiscussionDetail>(`/workspace/${projectId}/discussions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchDiscussionDetail(discussionId: string): Promise<WorkspaceDiscussionDetail> {
  return apiRequest<WorkspaceDiscussionDetail>(`/discussions/${discussionId}`);
}

export function updateWorkspaceDiscussion(
  discussionId: string,
  payload: { title?: string; body?: string },
): Promise<WorkspaceDiscussionDetail> {
  return apiRequest<WorkspaceDiscussionDetail>(`/discussions/${discussionId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteWorkspaceDiscussion(discussionId: string): Promise<void> {
  return apiRequest<void>(`/discussions/${discussionId}`, {
    method: "DELETE",
  });
}

export function toggleDiscussionPin(
  discussionId: string,
  isPinned: boolean,
): Promise<WorkspaceDiscussionDetail> {
  return apiRequest<WorkspaceDiscussionDetail>(`/discussions/${discussionId}/pin`, {
    method: "POST",
    body: JSON.stringify({ is_pinned: isPinned }),
  });
}

export function markDiscussionRead(discussionId: string): Promise<WorkspaceDiscussionSummary> {
  return apiRequest<WorkspaceDiscussionSummary>(`/discussions/${discussionId}/read`, {
    method: "POST",
  });
}

export function postDiscussionComment(
  discussionId: string,
  body: string,
): Promise<WorkspaceDiscussionDetail> {
  return apiRequest<WorkspaceDiscussionDetail>(`/discussions/${discussionId}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function deleteDiscussionComment(commentId: string): Promise<WorkspaceDiscussionDetail> {
  return apiRequest<WorkspaceDiscussionDetail>(`/discussion-comments/${commentId}`, {
    method: "DELETE",
  });
}
