import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore, type AuthUser } from "@/features/auth";
import type { SkillCatalogItem } from "@/features/profile";
import type { ProjectDetail, ProjectOwnerDashboard } from "@/features/projects";
import { MyProjectsPage } from "@/pages/MyProjectsPage";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { ProjectManagePage } from "@/pages/ProjectManagePage";
import { ProjectWizardPage } from "@/pages/ProjectWizardPage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { SafeMarkdown } from "@/shared/components/ui/SafeMarkdown";

const VERIFIED_USER: AuthUser = {
  id: "u-owner",
  email: "owner@example.dev",
  role: "creator",
  is_verified: true,
  email_verified_at: "2026-12-01T10:00:00Z",
  deletion_scheduled_at: null,
  last_login_at: "2026-12-09T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "maya_lead",
    full_name: "Maya Lead",
    avatar_url: null,
    profile_completeness: 80,
  },
};

const SKILL_CATALOG: SkillCatalogItem[] = [
  { id: "sk-1", name: "React", slug: "react", category: "frontend", aliases: [] },
  { id: "sk-2", name: "FastAPI", slug: "fastapi", category: "backend", aliases: [] },
  { id: "sk-3", name: "Figma", slug: "figma", category: "design", aliases: [] },
];

const LONG_DESCRIPTION =
  "## Project Vision\n" +
  "We are building an accessible campus collaboration calendar for interdisciplinary engineering and design teams with weekly milestones.\n\n" +
  "- Async weekly standups\n" +
  "- Inclusive design critiques\n\n" +
  "[Read Architecture](https://example.org/arch)";

function makeProject(overrides?: Partial<ProjectDetail>): ProjectDetail {
  return {
    id: "proj-1",
    slug: "campus-sync-planner",
    title: "Campus Sync Planner",
    summary: "Calm weekly coordinator for student makers organizing interdisciplinary sprints.",
    description: LONG_DESCRIPTION,
    category: "Developer Tools",
    stage: "prototype",
    status: "open",
    is_remote: true,
    location: "Bengaluru, IN",
    expected_duration: "1-2 months",
    weekly_commitment_hours: 10,
    cover_image_url: null,
    repository_url: "https://github.com/creatorconnect/campus-sync",
    website_url: "https://campus-sync.example.org",
    tags: ["react", "campus"],
    published_at: "2026-12-05T10:00:00Z",
    completed_at: null,
    created_at: "2026-12-04T10:00:00Z",
    updated_at: "2026-12-05T10:00:00Z",
    is_owner: false,
    can_edit: false,
    can_publish: false,
    is_bookmarked: false,
    publish_missing_items: [],
    owner: {
      user_id: "u-owner",
      username: "maya_lead",
      full_name: "Maya Lead",
      headline: "Staff Frontend Lead",
      avatar_url: null,
    },
    roles: [
      {
        id: "role-1",
        project_id: "proj-1",
        title: "Frontend Engineer",
        description: "Build accessible timeline components.",
        slots: 2,
        filled_count: 1,
        experience_level: "intermediate",
        is_open: true,
        skills: [
          {
            id: "rs-1",
            skill_id: "sk-1",
            name: "React",
            slug: "react",
            category: "frontend",
            importance: "required",
          },
          {
            id: "rs-2",
            skill_id: "sk-3",
            name: "Figma",
            slug: "figma",
            category: "design",
            importance: "nice_to_have",
          },
        ],
        apply_eligible: true,
        apply_disabled_reason: null,
      },
      {
        id: "role-2",
        project_id: "proj-1",
        title: "Backend Architect",
        description: "Manage database performance.",
        slots: 1,
        filled_count: 1,
        experience_level: "advanced",
        is_open: false,
        skills: [
          {
            id: "rs-3",
            skill_id: "sk-2",
            name: "FastAPI",
            slug: "fastapi",
            category: "backend",
            importance: "required",
          },
        ],
        apply_eligible: false,
        apply_disabled_reason: "Role filled",
      },
    ],
    members: [
      {
        user_id: "u-owner",
        username: "maya_lead",
        full_name: "Maya Lead",
        avatar_url: null,
        role_title: "Owner",
        is_owner: true,
        joined_at: "2026-12-04T10:00:00Z",
      },
    ],
    more_from_owner: [
      {
        id: "proj-2",
        title: "Lab Accessibility Kit",
        slug: "lab-accessibility-kit",
        summary: "Contrast auditing toolkit for static docs.",
        category: "Design & Creative",
        stage: "building",
        status: "open",
        cover_image_url: null,
        open_roles_count: 1,
        total_roles_count: 1,
        weekly_commitment_hours: 6,
        is_remote: true,
        created_at: "2026-12-02T10:00:00Z",
        published_at: "2026-12-03T10:00:00Z",
      },
    ],
    applications_by_status: null,
    ...overrides,
  };
}

function renderWithRoutes(ui: JSX.Element, initialEntries = ["/"]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe("Phase 6 Projects, Roles, Wizard, Detail & Owner Manage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("renders SafeMarkdown safely while neutralizing script and javascript link XSS payloads", () => {
    const malicious =
      "## Architecture\n" +
      "Clean **TypeScript** team notes.\n\n" +
      "- Safe [Repo](https://github.com/org/repo)\n" +
      "- Unsafe [Exploit](javascript:alert(1))\n" +
      "- Inline <script>window.__xss = 1;</script> snippet";

    const { container } = renderWithRoutes(<SafeMarkdown content={malicious} />);

    expect(screen.getByRole("heading", { name: "Architecture" })).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();

    const safeAnchor = screen.getByRole("link", { name: "Repo" });
    expect(safeAnchor).toHaveAttribute("href", "https://github.com/org/repo");
    expect(safeAnchor).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.queryByRole("link", { name: "Exploit" })).not.toBeInTheDocument();
    expect(screen.getByText("Exploit")).toBeInTheDocument();
  });

  it("walks through the 5-step project wizard, saves draft, adds required role skill, and publishes", async () => {
    useAuthStore.setState({ status: "authenticated", user: VERIFIED_USER });
    const user = userEvent.setup();

    let projectState = makeProject({
      status: "draft",
      is_owner: true,
      can_edit: true,
      can_publish: false,
      description: "",
      roles: [],
      publish_missing_items: [
        "Project description must be at least 100 characters.",
        "Add at least 1 collaborator role before publishing.",
      ],
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.startsWith("/api/v1/skills")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ items: SKILL_CATALOG, categories: ["frontend", "backend", "design"] }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url === "/api/v1/projects" && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        projectState = makeProject({
          ...projectState,
          title: String(body.title ?? projectState.title),
          summary: String(body.summary ?? projectState.summary),
          category: String(body.category ?? projectState.category),
        });
        return Promise.resolve(
          new Response(JSON.stringify(projectState), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url === "/api/v1/projects/proj-1" && method === "PUT") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        const desc =
          typeof body.description === "string" ? body.description : projectState.description;
        projectState = makeProject({
          ...projectState,
          description: desc,
          tags: Array.isArray(body.tags) ? (body.tags as string[]) : projectState.tags,
          can_publish: desc.trim().length >= 100 && projectState.roles.length >= 1,
          publish_missing_items:
            desc.trim().length >= 100 && projectState.roles.length >= 1
              ? []
              : projectState.publish_missing_items,
        });
        return Promise.resolve(
          new Response(JSON.stringify(projectState), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url === "/api/v1/projects/proj-1/roles" && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          title: string;
          description: string;
          slots: number;
          experience_level: string;
        };
        projectState = makeProject({
          ...projectState,
          roles: [
            {
              id: "role-new",
              project_id: "proj-1",
              title: body.title,
              description: body.description,
              slots: body.slots,
              filled_count: 0,
              experience_level: body.experience_level,
              is_open: true,
              skills: [
                {
                  id: "rs-new",
                  skill_id: "sk-1",
                  name: "React",
                  slug: "react",
                  category: "frontend",
                  importance: "required",
                },
              ],
              apply_eligible: false,
              apply_disabled_reason: "Your own project",
            },
          ],
          can_publish: projectState.description.trim().length >= 100,
          publish_missing_items: [],
        });
        return Promise.resolve(
          new Response(JSON.stringify(projectState), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url === "/api/v1/projects/proj-1/publish" && method === "POST") {
        projectState = makeProject({
          ...projectState,
          status: "open",
          can_publish: false,
        });
        return Promise.resolve(
          new Response(JSON.stringify(projectState), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (
        (url === "/api/v1/projects/proj-1" || url === "/api/v1/projects/campus-sync-planner") &&
        method === "GET"
      ) {
        return Promise.resolve(
          new Response(JSON.stringify(projectState), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(projectState), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    renderWithRoutes(
      <Routes>
        <Route path="/projects/new" element={<ProjectWizardPage />} />
        <Route path="/projects/:id/edit" element={<ProjectWizardPage />} />
        <Route path="/projects/:slug" element={<ProjectDetailPage />} />
      </Routes>,
      ["/projects/new"],
    );

    await user.type(screen.getByLabelText(/Project title/i), "Campus Sync Planner");
    await user.type(
      screen.getByLabelText(/One-line pitch summary/i),
      "Calm weekly coordinator for student makers organizing interdisciplinary sprints.",
    );
    await user.click(screen.getByRole("button", { name: /Continue/i }));

    // Step 2: Details
    const descBox = await screen.findByPlaceholderText(/Describe project goals/i);
    await user.click(descBox);
    await user.paste(LONG_DESCRIPTION);
    await user.click(screen.getByRole("button", { name: /Continue/i }));

    // Step 3: Roles
    await user.type(await screen.findByLabelText(/Role title/i), "Frontend Engineer");
    const reqSkillsInput = screen.getByLabelText(/Required skills/i);
    await user.type(reqSkillsInput, "React{Enter}");
    await user.click(screen.getByRole("button", { name: /Add role/i }));
    await waitFor(() => {
      expect(screen.getByText("Frontend Engineer")).toBeInTheDocument();
    });

    // Step 4: Logistics -> Step 5: Review
    await user.click(screen.getByRole("button", { name: /Continue/i }));
    await user.click(await screen.findByRole("button", { name: /Continue/i }));

    const publishBtn = await screen.findByRole("button", { name: /Publish project/i });
    expect(publishBtn).toBeEnabled();
    await user.click(publishBtn);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Campus Sync Planner" }),
    ).toBeInTheDocument();
  });

  it("renders ProjectDetailPage with roles, apply disabled reasons, markdown, and owner sidebar", async () => {
    const project = makeProject({
      is_owner: true,
      can_edit: true,
      applications_by_status: { pending: 3, accepted: 1, rejected: 0, withdrawn: 0 },
      roles: [
        ...makeProject().roles.map((r, i) =>
          i === 0 ? { ...r, apply_eligible: false, apply_disabled_reason: "Your own project" } : r,
        ),
      ],
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/projects/campus-sync-planner")) {
        return Promise.resolve(
          new Response(JSON.stringify(project), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ status: "ok", database: "ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    renderWithRoutes(
      <Routes>
        <Route path="/projects/:slug" element={<ProjectDetailPage />} />
      </Routes>,
      ["/projects/campus-sync-planner"],
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Campus Sync Planner" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Owner Snapshot")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Your own project" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Role filled" })).toBeDisabled();
    expect(screen.getByText("Lab Accessibility Kit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Architecture/i })).toBeInTheDocument();
  });

  it("manages lifecycle transitions and confirmation modal on ProjectManagePage & lists MyProjectsPage", async () => {
    useAuthStore.setState({ status: "authenticated", user: VERIFIED_USER });
    const user = userEvent.setup();

    let project = makeProject({ is_owner: true, can_edit: true, status: "in_progress" });
    let completeConfirmed = false;

    const makeDashboard = (): ProjectOwnerDashboard => ({
      project,
      applications_by_status: { pending: 2, accepted: 1, rejected: 1, withdrawn: 0 },
      open_roles_count: 1,
      total_slots: 3,
      filled_slots: 2,
      open_tasks_count: 2,
      members: project.members,
      recent_activity: [
        {
          id: "act-1",
          type: "project.started",
          summary: 'Moved "Campus Sync Planner" to In Progress.',
          actor_name: "Maya Lead",
          created_at: "2026-12-06T12:00:00Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();

      if (url === "/api/v1/projects/proj-1/dashboard" && method === "GET") {
        return Promise.resolve(
          new Response(JSON.stringify(makeDashboard()), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url === "/api/v1/projects/proj-1/complete" && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { confirm?: boolean };
        completeConfirmed = Boolean(body.confirm);
        project = makeProject({
          ...project,
          status: "completed",
          can_edit: false,
          completed_at: "2026-12-09T10:00:00Z",
        });
        return Promise.resolve(
          new Response(JSON.stringify(project), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url === "/api/v1/projects/mine" && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              owned: [
                {
                  id: "proj-1",
                  title: "Campus Sync Planner",
                  slug: "campus-sync-planner",
                  summary: project.summary,
                  category: project.category,
                  stage: project.stage,
                  status: "open",
                  cover_image_url: null,
                  open_roles_count: 1,
                  total_roles_count: 2,
                  weekly_commitment_hours: 10,
                  is_remote: true,
                  created_at: project.created_at,
                  published_at: project.published_at,
                },
              ],
              joined: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const firstRender = renderWithRoutes(
      <Routes>
        <Route path="/projects/:id/manage" element={<ProjectManagePage />} />
      </Routes>,
      ["/projects/proj-1/manage"],
    );

    expect(await screen.findByText(/Lifecycle Controls/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Mark completed/i }));
    expect(await screen.findByText(/2 open task\(s\) remain/i)).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole("button", { name: /Mark completed/i });
    const confirmButton = confirmButtons[confirmButtons.length - 1];
    if (!confirmButton) throw new Error("Missing confirm button");
    await user.click(confirmButton);
    await waitFor(() => {
      expect(completeConfirmed).toBe(true);
    });
    expect(await screen.findByText(/Shipped project locked cleanly/i)).toBeInTheDocument();

    firstRender.unmount();

    renderWithRoutes(
      <Routes>
        <Route path="/my-projects" element={<MyProjectsPage />} />
      </Routes>,
      ["/my-projects"],
    );

    expect(await screen.findByText("Campus Sync Planner")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Manage/i })).toBeInTheDocument();
  });
});
