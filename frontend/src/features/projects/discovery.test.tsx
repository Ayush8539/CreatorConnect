import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore, type AuthUser } from "@/features/auth";
import type { SkillCatalogItem } from "@/features/profile";
import type { DashboardSummary, ProjectDetail, ProjectSearchCard } from "@/features/projects";
import { DashboardPage } from "@/pages/DashboardPage";
import { ExploreProjectsPage } from "@/pages/ExploreProjectsPage";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { SavedProjectsPage } from "@/pages/SavedProjectsPage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";

const AUTH_USER: AuthUser = {
  id: "u-me",
  email: "me@example.dev",
  role: "member",
  is_verified: true,
  email_verified_at: "2026-12-01T10:00:00Z",
  deletion_scheduled_at: null,
  last_login_at: "2026-12-17T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "maya_maker",
    full_name: "Maya Maker",
    avatar_url: null,
    profile_completeness: 80,
  },
};

const CATALOG: SkillCatalogItem[] = [
  { id: "sk-1", name: "React", slug: "react", category: "frontend", aliases: [] },
  { id: "sk-2", name: "FastAPI", slug: "fastapi", category: "backend", aliases: [] },
  { id: "sk-3", name: "Figma", slug: "figma", category: "design", aliases: [] },
];

function makeCard(overrides?: Partial<ProjectSearchCard>): ProjectSearchCard {
  return {
    id: "proj-1",
    slug: "campus-study-planner",
    title: "Campus Study Planner",
    summary: "Collaborative study groups and shared course calendars.",
    category: "EdTech",
    stage: "prototype",
    status: "open",
    cover_image_url: null,
    is_remote: true,
    location: null,
    weekly_commitment_hours: 10,
    skills: ["React", "TypeScript", "FastAPI", "PostgreSQL", "Figma"],
    open_roles_count: 2,
    total_roles_count: 2,
    owner: {
      user_id: "u-owner",
      username: "alice_lead",
      full_name: "Alice Lead",
      headline: "Full-stack Lead",
      avatar_url: null,
    },
    published_at: "2026-12-17T10:00:00Z",
    created_at: "2026-12-17T09:00:00Z",
    is_bookmarked: false,
    matched_skills_count: 2,
    ...overrides,
  };
}

function makeDetail(overrides?: Partial<ProjectDetail>): ProjectDetail {
  return {
    id: "proj-1",
    slug: "campus-study-planner",
    title: "Campus Study Planner",
    summary: "Collaborative study groups and shared course calendars.",
    description: "## Vision\nCollaborative weekly sprints with accessible interfaces.",
    category: "EdTech",
    stage: "prototype",
    status: "open",
    is_remote: true,
    location: null,
    expected_duration: "1-2 months",
    weekly_commitment_hours: 10,
    cover_image_url: null,
    repository_url: null,
    website_url: null,
    tags: ["react", "campus"],
    published_at: "2026-12-17T10:00:00Z",
    completed_at: null,
    created_at: "2026-12-17T09:00:00Z",
    updated_at: "2026-12-17T09:00:00Z",
    is_owner: false,
    can_edit: false,
    can_publish: false,
    is_bookmarked: false,
    publish_missing_items: [],
    owner: {
      user_id: "u-owner",
      username: "alice_lead",
      full_name: "Alice Lead",
      headline: "Full-stack Lead",
      avatar_url: null,
    },
    roles: [],
    members: [],
    more_from_owner: [],
    applications_by_status: null,
    ...overrides,
  };
}

function LocationSpy() {
  const loc = useLocation();
  return <div data-testid="location-url">{`${loc.pathname}${loc.search}`}</div>;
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

describe("Phase 7 Discovery, URL Filters, Optimistic Bookmarks & Rule-Based Dashboard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("syncs keyword search, category/sort filters in URL, shows skill overflow (+N), and rolls back failed optimistic bookmarks", async () => {
    useAuthStore.setState({ status: "authenticated", user: AUTH_USER });
    const user = userEvent.setup();
    const calls: string[] = [];

    const firstCard = makeCard({ is_bookmarked: false });
    const secondCard = makeCard({
      id: "proj-2",
      slug: "civic-bus-map",
      title: "Civic Bus Map",
      summary: "Live local bus arrival times.",
      category: "Civic & Campus",
      skills: ["React", "Figma"],
      matched_skills_count: 1,
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push(`${method} ${url}`);

      if (url.startsWith("/api/v1/skills")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: CATALOG, categories: ["frontend", "backend"] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.startsWith("/api/v1/projects/facets")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              categories: [
                { value: "EdTech", count: 1 },
                { value: "Civic & Campus", count: 1 },
              ],
              stages: [],
              experience_levels: [],
              remote_count: 2,
              onsite_count: 0,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.startsWith("/api/v1/projects/") && url.endsWith("/bookmark") && method === "POST") {
        // Simulate server failure on bookmark toggle to verify optimistic rollback
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: "internal_error", message: "Bookmark failed", request_id: "r1" },
            }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.startsWith("/api/v1/projects")) {
        const parsed = new URL(`http://localhost${url}`);
        const q = parsed.searchParams.get("q") ?? "";
        const category = parsed.searchParams.get("category") ?? "";
        const items = [firstCard, secondCard].filter((card) => {
          if (q && !card.title.toLowerCase().includes(q.toLowerCase())) return false;
          if (category && card.category !== category) return false;
          return true;
        });
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items,
              total: items.length,
              page: 1,
              page_size: 12,
              applied_sort: parsed.searchParams.get("sort") ?? "newest",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderWithRoutes(
      <>
        <Routes>
          <Route path="/projects" element={<ExploreProjectsPage />} />
        </Routes>
        <LocationSpy />
      </>,
      ["/projects"],
    );

    expect(await screen.findByText("Campus Study Planner")).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.getByText("Matches 2 of your skills")).toBeInTheDocument();

    // Debounced search updates URL cleanly
    await user.type(screen.getByLabelText("Search projects"), "civic");
    await waitFor(
      () => {
        expect(screen.getByTestId("location-url").textContent).toContain("q=civic");
      },
      { timeout: 1500 },
    );
    expect(await screen.findByRole("button", { name: "Civic Bus Map" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Campus Study Planner" })).not.toBeInTheDocument();

    // Remove active chip via Clear all
    await user.click(screen.getByRole("button", { name: /clear all/i }));
    await waitFor(() => {
      expect(screen.getByTestId("location-url").textContent).toBe("/projects");
    });

    // Category pill & Sort sync into URL
    await user.click(screen.getByRole("button", { name: /^EdTech/i }));
    await user.selectOptions(screen.getByLabelText("Sort projects"), "best_match");
    await waitFor(() => {
      const currentUrl = screen.getByTestId("location-url").textContent ?? "";
      expect(currentUrl).toContain("category=EdTech");
      expect(currentUrl).toContain("sort=best_match");
    });

    // Switch grid/list layout
    await user.click(screen.getByRole("button", { name: "List view" }));
    expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Optimistic bookmark toggle rolls back to unbookmarked on 500 error
    const bmBtn = await screen.findByRole("button", {
      name: "Bookmark Campus Study Planner",
    });
    await user.click(bmBtn);
    await waitFor(() => {
      expect(bmBtn).toHaveAttribute("aria-pressed", "false");
    });
    expect(calls.some((c) => c.includes("/bookmark"))).toBe(true);
  });

  it("renders SavedProjectsPage & ProjectDetailPage bookmark toggle with optimistic update", async () => {
    useAuthStore.setState({ status: "authenticated", user: AUTH_USER });
    const user = userEvent.setup();

    let savedList = [makeCard({ is_bookmarked: true })];
    let detailObj = makeDetail({ is_bookmarked: false });

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.startsWith("/api/v1/bookmarks")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: savedList,
              total: savedList.length,
              page: 1,
              page_size: 12,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/bookmark") && method === "DELETE") {
        savedList = [];
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.includes("/bookmark") && method === "POST") {
        detailObj = makeDetail({ is_bookmarked: true });
        return Promise.resolve(
          new Response(JSON.stringify({ project_id: "proj-1", is_bookmarked: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url === "/api/v1/projects/campus-study-planner") {
        return Promise.resolve(
          new Response(JSON.stringify(detailObj), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const first = renderWithRoutes(
      <Routes>
        <Route path="/saved" element={<SavedProjectsPage />} />
      </Routes>,
      ["/saved"],
    );

    expect(await screen.findByText("Campus Study Planner")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Remove bookmark for Campus Study Planner" }),
    );
    expect(await screen.findByText(/No saved projects yet/i)).toBeInTheDocument();
    first.unmount();

    renderWithRoutes(
      <Routes>
        <Route path="/projects/:slug" element={<ProjectDetailPage />} />
      </Routes>,
      ["/projects/campus-study-planner"],
    );

    const saveBtn = await screen.findByRole("button", { name: /^Save$/i });
    await user.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Saved$/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
  });

  it("renders all Dashboard rule-based sections, dismisses suggestions, and shows per-section empty states", async () => {
    useAuthStore.setState({ status: "authenticated", user: AUTH_USER });
    const user = userEvent.setup();

    let emptyMode = false;
    const populatedDashboard: DashboardSummary = {
      full_name: "Maya Maker",
      username: "maya_maker",
      profile_completeness: 75,
      completeness_next_steps: ["Add portfolio items."],
      continue_items: {
        drafts: [
          {
            id: "d-1",
            title: "My Draft Idea",
            slug: "my-draft-idea",
            summary: "Draft summary",
            category: "EdTech",
            stage: "idea",
            status: "draft",
            cover_image_url: null,
            open_roles_count: 1,
            total_roles_count: 1,
            weekly_commitment_hours: 6,
            is_remote: true,
            created_at: "2026-12-16T10:00:00Z",
            published_at: null,
          },
        ],
        tasks_due: [
          {
            id: "t-1",
            project_id: "p-joined",
            project_title: "Study Sync",
            project_slug: "study-sync",
            title: "Audit form contrast",
            status: "in_progress",
            priority: "high",
            due_date: "2026-12-20",
          },
        ],
        pending_applications: [
          {
            id: "a-1",
            project_id: "p-app",
            project_title: "Climate Viz",
            project_slug: "climate-viz",
            role_title: "Frontend Dev",
            status: "pending",
            created_at: "2026-12-16T12:00:00Z",
          },
        ],
      },
      suggested_projects: [
        makeCard({
          id: "sug-1",
          slug: "design-kit",
          title: "Design Token Kit",
          matched_skills_count: 3,
        }),
      ],
      trending_projects: [
        makeCard({
          id: "tr-1",
          slug: "hot-build",
          title: "Open Lab Notes",
          matched_skills_count: 1,
        }),
      ],
      recently_posted: [
        makeCard({
          id: "rec-1",
          slug: "fresh-app",
          title: "Fresh Study App",
          matched_skills_count: 1,
        }),
      ],
      owner_pending_actions: [
        {
          project_id: "own-1",
          project_title: "My Open Project",
          project_slug: "my-open-project",
          pending_count: 2,
        },
      ],
    };

    const emptyDashboard: DashboardSummary = {
      full_name: "Maya Maker",
      username: "maya_maker",
      profile_completeness: 100,
      completeness_next_steps: [],
      continue_items: { drafts: [], tasks_due: [], pending_applications: [] },
      suggested_projects: [],
      trending_projects: [],
      recently_posted: [],
      owner_pending_actions: [],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === "/api/v1/dashboard" && method === "GET") {
        return Promise.resolve(
          new Response(JSON.stringify(emptyMode ? emptyDashboard : populatedDashboard), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/dismiss") && method === "POST") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const rendered = renderWithRoutes(
      <Routes>
        <Route path="/dashboard" element={<DashboardPage />} />
      </Routes>,
      ["/dashboard"],
    );

    expect(await screen.findByText("My Draft Idea")).toBeInTheDocument();
    expect(screen.getByText("Audit form contrast")).toBeInTheDocument();
    expect(screen.getByText("Frontend Dev")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Design Token Kit" })).toBeInTheDocument();
    expect(screen.getByText("Matches 3 of your skills")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Lab Notes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fresh Study App" })).toBeInTheDocument();
    expect(screen.getByText("2 waiting")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss suggestion Design Token Kit" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Design Token Kit" })).not.toBeInTheDocument();
    });
    expect(await screen.findByText(/No matched suggestions yet/i)).toBeInTheDocument();
    rendered.unmount();

    // Empty states for every dashboard section cleanly rendered
    emptyMode = true;
    renderWithRoutes(
      <Routes>
        <Route path="/dashboard" element={<DashboardPage />} />
      </Routes>,
      ["/dashboard"],
    );

    expect(await screen.findByText(/Nothing waiting to resume/i)).toBeInTheDocument();
    expect(screen.getByText(/No matched suggestions yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No trending activity yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No newly published projects/i)).toBeInTheDocument();
    expect(screen.getByText(/No pending owner reviews/i)).toBeInTheDocument();
  });
});
