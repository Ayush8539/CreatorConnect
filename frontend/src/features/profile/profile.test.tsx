import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore, type AuthUser } from "@/features/auth";
import type { MyProfile, PublicProfile, SkillCatalogItem } from "@/features/profile";
import { OnboardingPage } from "@/pages/OnboardingPage";
import { PeopleDirectoryPage } from "@/pages/PeopleDirectoryPage";
import { ProfileSettingsPage } from "@/pages/ProfileSettingsPage";
import { PublicProfilePage } from "@/pages/PublicProfilePage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";

const AUTH_USER: AuthUser = {
  id: "u-1",
  email: "maya@example.dev",
  role: "member",
  is_verified: true,
  email_verified_at: "2026-12-02T10:00:00Z",
  deletion_scheduled_at: null,
  last_login_at: "2026-12-09T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "maya_chen",
    full_name: "Maya Chen",
    avatar_url: null,
    profile_completeness: 30,
  },
};

const CATALOG: SkillCatalogItem[] = [
  { id: "sk-1", name: "React", slug: "react", category: "frontend", aliases: ["reactjs"] },
  { id: "sk-2", name: "TypeScript", slug: "typescript", category: "frontend", aliases: ["ts"] },
  { id: "sk-3", name: "FastAPI", slug: "fastapi", category: "backend", aliases: [] },
];

function makeMyProfile(overrides?: Partial<MyProfile>): MyProfile {
  return {
    id: "p-1",
    user_id: "u-1",
    username: "maya_chen",
    full_name: "Maya Chen",
    headline: "Full-stack developer",
    bio: "Building developer tools.\nOpen for weekend builds.",
    location: "Bengaluru, IN",
    avatar_url: null,
    experience_level: "intermediate",
    availability_hours_per_week: 12,
    open_to_collaborate: true,
    interests: ["Developer Tools"],
    links: { github: "https://github.com/maya-chen" },
    profile_completeness: 45,
    completeness_next_steps: [
      "Upload a square profile photo or avatar.",
      "Add at least 3 more curated skill(s) (minimum 3).",
      "Add at least 1 portfolio project to show real work.",
    ],
    can_change_username: true,
    username_changed_at: null,
    username_next_change_at: null,
    collaboration_goal: "both",
    onboarding_step: 1,
    onboarding_completed_at: null,
    is_verified: true,
    member_since: "2026-12-01T09:00:00Z",
    skills: [],
    portfolio_items: [],
    ...overrides,
  };
}

function renderWithRouter(ui: JSX.Element, initialEntries = ["/"]) {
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

describe("Phase 5 Profiles, Skills, Portfolio, Onboarding & People Directory", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("completes onboarding wizard across steps 1 to Done quickly", async () => {
    useAuthStore.setState({ status: "authenticated", user: AUTH_USER });
    const user = userEvent.setup();
    let profileState = makeMyProfile({
      headline: null,
      bio: null,
      links: {},
      profile_completeness: 0,
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify(AUTH_USER), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/profiles/me") && (!init?.method || init.method === "GET")) {
        return Promise.resolve(
          new Response(JSON.stringify(profileState), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.startsWith("/api/v1/skills")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: CATALOG, categories: ["frontend", "backend"] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/profiles/me/onboarding")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        profileState = makeMyProfile({
          ...profileState,
          headline: (body.headline as string | null) ?? profileState.headline,
          collaboration_goal:
            (body.collaboration_goal as MyProfile["collaboration_goal"]) ??
            profileState.collaboration_goal,
          onboarding_step: (body.onboarding_step as number) ?? profileState.onboarding_step,
          profile_completeness: body.completed ? 65 : profileState.profile_completeness,
        });
        return Promise.resolve(
          new Response(JSON.stringify(profileState), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/profiles/me/skills")) {
        profileState = makeMyProfile({ ...profileState, profile_completeness: 40 });
        return Promise.resolve(
          new Response(JSON.stringify(profileState), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderWithRouter(
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/dashboard" element={<div>Dashboard Screen</div>} />
      </Routes>,
      ["/onboarding"],
    );

    expect(
      await screen.findByRole("heading", { name: /tell creators who you are/i }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Headline"), "Frontend engineer shipping React UIs");
    await user.click(screen.getByRole("button", { name: /save & continue/i }));

    expect(await screen.findByRole("heading", { name: /pick your skills/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "TypeScript" }));
    await user.click(screen.getByRole("button", { name: /save & continue/i }));

    expect(
      await screen.findByRole("heading", { name: /interests & availability/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open Source" }));
    await user.click(screen.getByRole("button", { name: /save & continue/i }));

    expect(
      await screen.findByRole("heading", { name: /what brings you here first/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /finish setup/i }));

    expect(
      await screen.findByRole("heading", { name: /you're ready to build/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("65%")).toBeInTheDocument();
  });

  it("supports live preview, completeness updates, skill suggestions, and portfolio prefill & reorder", async () => {
    useAuthStore.setState({ status: "authenticated", user: AUTH_USER });
    const user = userEvent.setup();

    let currentProfile = makeMyProfile({
      portfolio_items: [
        {
          id: "port-1",
          title: "Portfolio Alpha",
          description: "First build",
          project_url: "https://a.example.dev",
          repository_url: null,
          image_urls: [],
          tags: ["React"],
          display_order: 0,
          linked_project_id: null,
          created_at: "2026-12-03T10:00:00Z",
        },
        {
          id: "port-2",
          title: "Portfolio Beta",
          description: "Second build",
          project_url: "https://b.example.dev",
          repository_url: null,
          image_urls: [],
          tags: ["FastAPI"],
          display_order: 1,
          linked_project_id: null,
          created_at: "2026-12-04T10:00:00Z",
        },
      ],
      profile_completeness: 60,
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify(AUTH_USER), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/profiles/me") && (!init?.method || init.method === "GET")) {
        return Promise.resolve(
          new Response(JSON.stringify(currentProfile), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/profiles/me") && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        currentProfile = makeMyProfile({
          ...currentProfile,
          headline: body.headline as string | null,
          profile_completeness: 85,
        });
        return Promise.resolve(
          new Response(JSON.stringify(currentProfile), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/skills")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: CATALOG, categories: ["frontend", "backend"] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/skills/requests")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "sr-1",
              name: "Rust",
              category: "backend",
              notes: null,
              status: "pending",
              created_at: "2026-12-09T10:00:00Z",
            }),
            { status: 201, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/profiles/me/completed-projects")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "proj-done-1",
                title: "Campus Pantry Build",
                slug: "campus-pantry-build",
                summary: "Zero-waste dining connector.",
                repository_url: "https://github.com/maya/pantry",
                website_url: "https://pantry.example.dev",
                tags: ["React", "FastAPI"],
                completed_at: "2026-12-05T10:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/portfolio/reorder")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { ordered_ids: string[] };
        const reordered = body.ordered_ids
          .map((id) => currentProfile.portfolio_items.find((p) => p.id === id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));
        currentProfile = makeMyProfile({ ...currentProfile, portfolio_items: reordered });
        return Promise.resolve(
          new Response(JSON.stringify(reordered), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/portfolio") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        const added = {
          id: "port-3",
          title: String(body.title),
          description: (body.description as string | null) ?? null,
          project_url: (body.project_url as string | null) ?? null,
          repository_url: (body.repository_url as string | null) ?? null,
          image_urls: [],
          tags: (body.tags as string[]) ?? [],
          display_order: 2,
          linked_project_id: (body.linked_project_id as string | null) ?? null,
          created_at: "2026-12-09T10:00:00Z",
        };
        currentProfile = makeMyProfile({
          ...currentProfile,
          portfolio_items: [...currentProfile.portfolio_items, added],
        });
        return Promise.resolve(
          new Response(JSON.stringify(added), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderWithRouter(
      <Routes>
        <Route path="/settings/profile" element={<ProfileSettingsPage />} />
      </Routes>,
      ["/settings/profile"],
    );

    expect(await screen.findByText("60%")).toBeInTheDocument();

    const headlineInput = screen.getByLabelText("Headline");
    await user.clear(headlineInput);
    await user.type(headlineInput, "Staff Design Engineer");
    expect(screen.getAllByText("Staff Design Engineer").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /save profile details/i }));
    expect(await screen.findByText("85%")).toBeInTheDocument();

    // Open Skills tab & suggest missing skill
    await user.click(screen.getByRole("tab", { name: /skills/i }));
    await user.click(screen.getByRole("button", { name: /suggest a skill/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Skill name"), "Rust");
    await user.click(within(dialog).getByRole("button", { name: /submit suggestion/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Open Portfolio tab -> Pre-fill completed project & Reorder item down
    await user.click(screen.getByRole("tab", { name: /portfolio/i }));
    await user.click(screen.getByRole("button", { name: /pre-fill campus pantry build/i }));
    expect(screen.getByLabelText("Project title")).toHaveValue("Campus Pantry Build");

    await user.click(screen.getByRole("button", { name: /move portfolio alpha down/i }));
    await waitFor(() => {
      expect(currentProfile.portfolio_items[0]?.id).toBe("port-2");
    });
  });

  it("renders limited public profile preview without exposing email, and full people directory", async () => {
    const publicPreview: PublicProfile = {
      username: "aarav_m",
      full_name: "Aarav Mehta",
      headline: "Distributed systems & PostgreSQL engineer",
      bio: "Focused on reliability.",
      location: "Pune, IN",
      avatar_url: null,
      experience_level: "advanced",
      availability_hours_per_week: 20,
      open_to_collaborate: true,
      interests: ["Developer Tools"],
      links: {},
      profile_completeness: 85,
      collaboration_goal: "find_teammates",
      member_since: "2026-12-01T10:00:00Z",
      is_authenticated_view: false,
      is_limited_preview: true,
      skills: [
        {
          id: "us-1",
          skill_id: "sk-3",
          name: "FastAPI",
          slug: "fastapi",
          category: "backend",
          proficiency: 5,
          proficiency_label: "Expert",
          years_experience: 4,
        },
      ],
      portfolio_items: [
        {
          id: "p-1",
          title: "Query Profiler",
          description: "Explain plan analyzer",
          project_url: null,
          repository_url: null,
          image_urls: [],
          tags: ["PostgreSQL"],
          display_order: 0,
          linked_project_id: null,
          created_at: "2026-12-04T10:00:00Z",
        },
      ],
      projects: [],
      review_count: 0,
      average_rating: null,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/profiles/aarav_m")) {
        return Promise.resolve(
          new Response(JSON.stringify(publicPreview), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/skills")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: CATALOG, categories: ["frontend", "backend"] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.startsWith("/api/v1/people")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  user_id: "u-9",
                  username: "aarav_m",
                  full_name: "Aarav Mehta",
                  headline: "Distributed systems & PostgreSQL engineer",
                  location: "Pune, IN",
                  avatar_url: null,
                  experience_level: "advanced",
                  availability_hours_per_week: 20,
                  profile_completeness: 85,
                  top_skills: [
                    { id: "sk-3", name: "FastAPI", category: "backend", proficiency: 5 },
                  ],
                },
              ],
              total: 1,
              page: 1,
              page_size: 12,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ status: "ok", database: "ok" }), { status: 200 }),
      );
    });

    const user = userEvent.setup();
    renderWithRouter(
      <Routes>
        <Route path="/people" element={<PeopleDirectoryPage />} />
        <Route path="/u/:username" element={<PublicProfilePage />} />
      </Routes>,
      ["/people"],
    );

    expect(await screen.findByText("Aarav Mehta")).toBeInTheDocument();
    expect(screen.getByText("1 creator available")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /aarav mehta/i }));

    expect(await screen.findByText("Limited visitor preview")).toBeInTheDocument();
    expect(document.title).toContain("Aarav Mehta (@aarav_m)");
    expect(screen.queryByText(/@example\.dev/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /portfolio/i }));
    expect(screen.getByText("Query Profiler")).toBeInTheDocument();
    expect(screen.getByText(/sign in to open portfolio urls/i)).toBeInTheDocument();
  });
});
