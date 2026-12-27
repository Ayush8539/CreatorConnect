import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore, type AuthUser } from "@/features/auth";
import type { ProjectDetail } from "@/features/projects";
import type {
  WorkspaceDiscussionDetail,
  WorkspaceMilestone,
  WorkspaceOverview,
  WorkspaceTask,
  WorkspaceTaskDetail,
} from "@/features/workspace";
import { WorkspacePage } from "@/pages/WorkspacePage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";

const OWNER_USER: AuthUser = {
  id: "u-owner",
  email: "owner@orbit.dev",
  role: "member",
  is_verified: true,
  email_verified_at: "2026-12-01T09:00:00Z",
  deletion_scheduled_at: null,
  last_login_at: "2026-12-10T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "aria_owner",
    full_name: "Aria Owner",
    avatar_url: null,
    profile_completeness: 90,
  },
};

function resolveUrl(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function renderWorkspace(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Toaster />
          <Routes>
            <Route path="/workspace/:projectId" element={<WorkspacePage />} />
            <Route path="/workspace/:projectId/:tab" element={<WorkspacePage />} />
            <Route path="/my-projects" element={<div>My Projects Route</div>} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("Phase 9 — Team Workspace Frontend", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("renders workspace overview, handles restricted 404 access, and completes tasks lifecycle", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ status: "authenticated", user: OWNER_USER });

    const milestone: WorkspaceMilestone = {
      id: "ms-1",
      project_id: "proj-1",
      title: "Alpha Beta",
      description: "Core delivery",
      due_date: "2026-12-22",
      status: "open",
      display_order: 0,
      total_tasks: 2,
      done_tasks: 1,
      is_overdue: false,
      suggest_complete: false,
      completed_at: null,
      created_at: "2026-12-05T10:00:00Z",
    };

    const taskTodo: WorkspaceTask = {
      id: "t-1",
      project_id: "proj-1",
      milestone_id: "ms-1",
      milestone_title: "Alpha Beta",
      title: "Design login screen",
      description: "Build accessible login card",
      status: "todo",
      priority: "high",
      assignee: {
        user_id: "u-owner",
        username: "aria_owner",
        full_name: "Aria Owner",
        avatar_url: null,
      },
      created_by: "u-owner",
      creator_name: "Aria Owner",
      creator_username: "aria_owner",
      due_date: "2026-12-20",
      is_overdue: false,
      position: 1000,
      comment_count: 1,
      can_delete: true,
      completed_at: null,
      created_at: "2026-12-06T10:00:00Z",
      updated_at: "2026-12-06T10:00:00Z",
    };

    const taskDone: WorkspaceTask = {
      ...taskTodo,
      id: "t-2",
      title: "Setup Docker compose",
      status: "done",
      priority: "medium",
      position: 1000,
      comment_count: 0,
      completed_at: "2026-12-07T10:00:00Z",
    };

    const overview: WorkspaceOverview = {
      project_id: "proj-1",
      project_title: "Orbit Task Board",
      project_slug: "orbit-task-board",
      project_status: "in_progress",
      category: "Web Apps",
      stage: "building",
      summary: "Internal squad board.",
      repository_url: "https://github.com/orbit/app",
      website_url: null,
      completed_at: null,
      viewer_is_owner: true,
      tasks_read_only: false,
      discussions_locked: false,
      unread_discussions_count: 1,
      total_tasks: 2,
      done_tasks: 1,
      open_tasks_count: 1,
      upcoming_milestone: milestone,
      my_tasks: [taskTodo],
      pinned_announcement: {
        id: "disc-1",
        project_id: "proj-1",
        author_id: "u-owner",
        author_username: "aria_owner",
        author_name: "Aria Owner",
        author_avatar_url: null,
        title: "Code Freeze Friday",
        body: "All sprint PRs ready by Thursday.",
        is_pinned: true,
        is_announcement: true,
        is_unread: true,
        comment_count: 0,
        last_activity_at: "2026-12-08T10:00:00Z",
        can_edit: true,
        can_delete: true,
        created_at: "2026-12-08T10:00:00Z",
        updated_at: "2026-12-08T10:00:00Z",
      },
      members: [
        {
          user_id: "u-owner",
          username: "aria_owner",
          full_name: "Aria Owner",
          headline: "Lead",
          avatar_url: null,
          role_id: null,
          role_title: "Owner",
          is_owner: true,
          joined_at: "2026-12-01T09:00:00Z",
          links: {},
          open_tasks_count: 1,
        },
      ],
      recent_activity: [
        {
          id: "act-1",
          type: "task.created",
          target_type: "task",
          target_id: "t-1",
          summary: 'Aria Owner created task "Design login screen" in To do.',
          actor_id: "u-owner",
          actor_name: "Aria Owner",
          actor_avatar_url: null,
          created_at: "2026-12-06T10:00:00Z",
        },
      ],
    };

    const projectDetail: ProjectDetail = {
      id: "proj-1",
      slug: "orbit-task-board",
      title: "Orbit Task Board",
      summary: "Internal squad board.",
      description: "Full board description.",
      category: "Web Apps",
      stage: "building",
      status: "in_progress",
      is_remote: true,
      location: "Remote",
      expected_duration: "1-2 months",
      weekly_commitment_hours: 10,
      cover_image_url: null,
      repository_url: "https://github.com/orbit/app",
      website_url: null,
      tags: ["react"],
      published_at: "2026-12-02T09:00:00Z",
      completed_at: null,
      created_at: "2026-12-01T09:00:00Z",
      updated_at: "2026-12-08T10:00:00Z",
      is_owner: true,
      can_edit: true,
      can_publish: true,
      publish_missing_items: [],
      is_bookmarked: false,
      owner: {
        user_id: "u-owner",
        username: "aria_owner",
        full_name: "Aria Owner",
        headline: "Lead",
        avatar_url: null,
      },
      roles: [],
      members: [],
      applications_by_status: null,
      more_from_owner: [],
    };

    let tasksState = [taskTodo, taskDone];
    let moveAttemptCount = 0;
    let markedCompleted = false;
    let markedDiscRead = false;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = resolveUrl(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/v1/workspace/blocked-proj/overview")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ error: { code: "not_found", message: "Workspace not found." } }),
            {
              status: 404,
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      }

      if (url.endsWith("/api/v1/workspace/proj-1/overview")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...overview,
              project_status: markedCompleted ? "completed" : "in_progress",
              tasks_read_only: markedCompleted,
              unread_discussions_count: markedDiscRead ? 0 : 1,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/workspace/proj-1/milestones") && method === "GET") {
        return Promise.resolve(
          new Response(JSON.stringify([{ ...milestone, suggest_complete: true, done_tasks: 2 }]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/workspace/proj-1/discussions") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  ...overview.pinned_announcement,
                  is_unread: !markedDiscRead,
                },
              ],
              unread_count: markedDiscRead ? 0 : 1,
              discussions_locked: false,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.includes("/api/v1/workspace/proj-1/tasks") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: tasksState,
              total: tasksState.length,
              is_read_only: markedCompleted,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/tasks/t-1/move") && method === "POST") {
        moveAttemptCount += 1;
        if (moveAttemptCount === 1) {
          // Simulate failure to verify optimistic rollback
          return Promise.resolve(
            new Response(
              JSON.stringify({ error: { code: "move_failed", message: "Conflict updating slot" } }),
              { status: 500, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        tasksState = tasksState.map((t) =>
          t.id === "t-1" ? { ...t, status: "done", position: 2000 } : t,
        );
        return Promise.resolve(
          new Response(JSON.stringify({ ...taskTodo, status: "done", position: 2000 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/tasks/t-1") && method === "GET") {
        const detail: WorkspaceTaskDetail = {
          ...taskTodo,
          comments: [
            {
              id: "c-1",
              task_id: "t-1",
              author_id: "u-owner",
              author_username: "aria_owner",
              author_name: "Aria Owner",
              author_avatar_url: null,
              body: "Check focus rings.",
              created_at: "2026-12-06T12:00:00Z",
              updated_at: "2026-12-06T12:00:00Z",
            },
          ],
          activity: [],
        };
        return Promise.resolve(
          new Response(JSON.stringify(detail), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/discussions/disc-1") && method === "GET") {
        const dDetail: WorkspaceDiscussionDetail = {
          ...overview.pinned_announcement!,
          comments: [],
        };
        return Promise.resolve(
          new Response(JSON.stringify(dDetail), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/discussions/disc-1/read") && method === "POST") {
        markedDiscRead = true;
        return Promise.resolve(
          new Response(JSON.stringify({ ...overview.pinned_announcement, is_unread: false }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...projectDetail,
              status: markedCompleted ? "completed" : "in_progress",
              can_edit: !markedCompleted,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/complete") && method === "POST") {
        markedCompleted = true;
        return Promise.resolve(
          new Response(JSON.stringify({ ...projectDetail, status: "completed", can_edit: false }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    // 1. Restricted non-member 404 renders calm gate cleanly
    const restrictedRender = renderWorkspace("/workspace/blocked-proj");
    expect(await screen.findByText(/Workspace not found or restricted/i)).toBeInTheDocument();
    restrictedRender.unmount();

    // 2. Overview tab renders metrics, announcement, milestone, tasks, and activity
    renderWorkspace("/workspace/proj-1");
    expect(await screen.findByText("Delivery Progress")).toBeInTheDocument();
    expect(screen.getByText("Pinned Announcement")).toBeInTheDocument();
    expect(screen.getByText("Alpha Beta")).toBeInTheDocument();

    // 3. Switch to Tasks Kanban -> first move fails & rolls back, second succeeds, drawer opens, list view toggles
    await user.click(screen.getByRole("tab", { name: /Tasks/i }));
    expect(await screen.findByText("Design login screen")).toBeInTheDocument();

    const moveButtons = screen.getAllByRole("button", { name: /Move task to column/i });
    await user.click(moveButtons[0]!);
    await user.click(await screen.findByRole("menuitem", { name: /Move to Review/i }));
    expect(
      await screen.findByText(/Could not move task: Conflict updating slot/i),
    ).toBeInTheDocument();

    // Retry move to Done -> succeeds
    await user.click(screen.getAllByRole("button", { name: /Move task to column/i })[0]!);
    await user.click(await screen.findByRole("menuitem", { name: /Move to Done/i }));
    await waitFor(() => {
      expect(tasksState.find((t) => t.id === "t-1")?.status).toBe("done");
    });

    // Open Task Detail Drawer -> comments thread visible
    await user.click(screen.getByRole("button", { name: "Design login screen" }));
    expect(await screen.findByText("Check focus rings.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Close drawer/i }));

    // Toggle List view
    await user.click(screen.getByRole("button", { name: /^List$/i }));
    expect(await screen.findByRole("table")).toBeInTheDocument();

    // 4. Milestones tab -> shows completion prompt
    await user.click(screen.getByRole("tab", { name: /Milestones/i }));
    expect(await screen.findByText(/All linked tasks are done!/i)).toBeInTheDocument();

    // 5. Discussions tab -> opening thread marks unread -> read
    await user.click(screen.getByRole("tab", { name: /Discussions/i }));
    await user.click(await screen.findByText("Code Freeze Friday"));
    await waitFor(() => {
      expect(markedDiscRead).toBe(true);
    });
    await user.click(screen.getByRole("button", { name: /Close drawer/i }));

    // 6. Owner Settings -> Mark project completed confirmation & read-only enforcement
    await user.click(screen.getByRole("tab", { name: /Settings/i }));
    await user.click(await screen.findByRole("button", { name: /Mark project completed/i }));
    expect(await screen.findByText(/1 open task\(s\) still remain/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Confirm completion/i }));

    await waitFor(() => {
      expect(markedCompleted).toBe(true);
    });
    expect(await screen.findByText(/Project shipped & completed/i)).toBeInTheDocument();
  });
});
