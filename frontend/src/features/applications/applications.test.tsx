import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore, type AuthUser } from "@/features/auth";
import type { MyProfile, PublicProfile } from "@/features/profile";
import type { ProjectDetail, ProjectOwnerDashboard } from "@/features/projects";
import { InvitationsPage } from "@/pages/InvitationsPage";
import { MyApplicationsPage } from "@/pages/MyApplicationsPage";
import { PeopleDirectoryPage } from "@/pages/PeopleDirectoryPage";
import { ProjectApplicationsManagePage } from "@/pages/ProjectApplicationsManagePage";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { ProjectManagePage } from "@/pages/ProjectManagePage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";

const OWNER_USER: AuthUser = {
  id: "u-owner",
  email: "owner@example.dev",
  role: "member",
  is_verified: true,
  email_verified_at: "2026-12-01T10:00:00Z",
  deletion_scheduled_at: null,
  last_login_at: "2026-12-10T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "maya_owner",
    full_name: "Maya Owner",
    avatar_url: null,
    profile_completeness: 90,
  },
};

const APPLICANT_USER: AuthUser = {
  id: "u-dev",
  email: "dev@example.dev",
  role: "member",
  is_verified: true,
  email_verified_at: "2026-12-01T10:00:00Z",
  deletion_scheduled_at: null,
  last_login_at: "2026-12-10T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "arjun_dev",
    full_name: "Arjun Dev",
    avatar_url: null,
    profile_completeness: 85,
  },
};

const APPLICANT_PROFILE: MyProfile = {
  id: "prof-dev",
  user_id: "u-dev",
  username: "arjun_dev",
  full_name: "Arjun Dev",
  headline: "Full-stack React & Python builder",
  bio: "Built collaborative web apps.",
  location: "Pune, IN",
  avatar_url: null,
  experience_level: "intermediate",
  availability_hours_per_week: 12,
  open_to_collaborate: true,
  interests: ["Developer Tools"],
  links: { github: "https://github.com/arjundev" },
  profile_completeness: 85,
  completeness_next_steps: [],
  can_change_username: true,
  username_changed_at: null,
  username_next_change_at: null,
  collaboration_goal: "find_projects",
  onboarding_step: 5,
  onboarding_completed_at: "2026-12-01T10:00:00Z",
  is_verified: true,
  member_since: "2026-12-01T09:00:00Z",
  skills: [
    {
      id: "us-1",
      skill_id: "sk-react",
      name: "React",
      slug: "react",
      category: "frontend",
      proficiency: 4,
      proficiency_label: "Strong",
      years_experience: 2,
    },
  ],
  portfolio_items: [
    {
      id: "port-1",
      title: "StudySync Frontend",
      description: "React planner dashboard",
      project_url: "https://studysync.example.dev",
      repository_url: null,
      image_urls: [],
      tags: ["react"],
      display_order: 0,
      linked_project_id: null,
      created_at: "2026-12-02T09:00:00Z",
    },
  ],
};

function makeProjectDetail(overrides?: Partial<ProjectDetail>): ProjectDetail {
  return {
    id: "proj-1",
    slug: "signalboard-studio",
    title: "SignalBoard Studio",
    summary: "Open planning board for makers shipping campus tools.",
    description: "Collaborative milestone planner built with FastAPI and React.",
    category: "Web Apps",
    stage: "prototype",
    status: "open",
    is_remote: true,
    location: "Remote",
    expected_duration: "1-2 months",
    weekly_commitment_hours: 10,
    cover_image_url: null,
    repository_url: null,
    website_url: null,
    tags: ["react", "fastapi"],
    published_at: "2026-12-05T10:00:00Z",
    completed_at: null,
    created_at: "2026-12-04T10:00:00Z",
    updated_at: "2026-12-05T10:00:00Z",
    is_owner: false,
    can_edit: false,
    can_publish: true,
    publish_missing_items: [],
    is_bookmarked: false,
    owner: {
      user_id: "u-owner",
      username: "maya_owner",
      full_name: "Maya Owner",
      headline: "Product Builder",
      avatar_url: null,
    },
    roles: [
      {
        id: "role-fe",
        project_id: "proj-1",
        title: "Frontend Partner",
        description: "Build interactive milestone boards.",
        slots: 1,
        filled_count: 0,
        experience_level: "intermediate",
        is_open: true,
        apply_eligible: true,
        apply_disabled_reason: null,
        skills: [
          {
            id: "rs-1",
            skill_id: "sk-react",
            name: "React",
            slug: "react",
            category: "frontend",
            importance: "required",
          },
          {
            id: "rs-2",
            skill_id: "sk-ts",
            name: "TypeScript",
            slug: "typescript",
            category: "frontend",
            importance: "required",
          },
        ],
      },
    ],
    members: [
      {
        user_id: "u-owner",
        username: "maya_owner",
        full_name: "Maya Owner",
        avatar_url: null,
        role_title: "Owner",
        is_owner: true,
        joined_at: "2026-12-04T10:00:00Z",
      },
    ],
    applications_by_status: null,
    more_from_owner: [],
    ...overrides,
  };
}

function renderRoutes(node: React.ReactNode, initialEntries: string[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <Toaster />
          {node}
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

function resolveUrl(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

describe("Phase 8 — Applications, Invitations & Team Formation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("opens ApplyRoleModal with skill-match check, submits application, and updates button state", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ status: "authenticated", user: APPLICANT_USER });

    let applied = false;
    let submittedPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = resolveUrl(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/v1/projects/signalboard-studio") && method === "GET") {
        const baseRole = makeProjectDetail().roles[0]!;
        const detail = makeProjectDetail({
          roles: [
            {
              ...baseRole,
              apply_eligible: !applied,
              apply_disabled_reason: applied ? "Already applied" : null,
            },
          ],
        });
        return Promise.resolve(
          new Response(JSON.stringify(detail), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/profiles/me") && method === "GET") {
        return Promise.resolve(
          new Response(JSON.stringify(APPLICANT_PROFILE), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/roles/role-fe/apply") && method === "POST") {
        submittedPayload = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        applied = true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "app-1",
              project_id: "proj-1",
              project_title: "SignalBoard Studio",
              project_slug: "signalboard-studio",
              project_status: "open",
              role_id: "role-fe",
              role_title: "Frontend Partner",
              role_slots: 1,
              role_filled_count: 0,
              role_is_open: true,
              applicant_id: "u-dev",
              applicant: {
                user_id: "u-dev",
                username: "arjun_dev",
                full_name: "Arjun Dev",
                headline: "Full-stack builder",
                avatar_url: null,
                location: "Pune, IN",
                availability_hours_per_week: 12,
                experience_level: "intermediate",
                skills: ["React"],
              },
              message: submittedPayload.message,
              portfolio_item: {
                id: "port-1",
                title: "StudySync Frontend",
                description: "React planner dashboard",
                project_url: "https://studysync.example.dev",
                repository_url: null,
              },
              profile_snapshot_url: "/u/arjun_dev",
              status: "pending",
              decision_note: null,
              decided_at: null,
              skill_match: {
                required_total: 2,
                required_matched: 1,
                nice_to_have_total: 0,
                nice_to_have_matched: 0,
                matched_required_skills: ["React"],
                missing_required_skills: ["TypeScript"],
                matched_nice_skills: [],
                missing_nice_skills: [],
              },
              created_at: "2026-12-10T10:00:00Z",
              updated_at: "2026-12-10T10:00:00Z",
            }),
            { status: 201, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderRoutes(
      <Routes>
        <Route path="/projects/:slug" element={<ProjectDetailPage />} />
      </Routes>,
      ["/projects/signalboard-studio"],
    );

    const applyBtn = await screen.findByRole("button", { name: /Apply for role/i });
    await user.click(applyBtn);

    expect(await screen.findByText(/1\/2 required skills matched/i)).toBeInTheDocument();
    expect(screen.getByText(/TypeScript \(missing\)/i)).toBeInTheDocument();

    const textarea = screen.getByLabelText(/Pitch & availability note/i);
    await user.type(
      textarea,
      "I built StudySync in React with accessible dialogs and have 12 hours weekly available to build SignalBoard.",
    );

    await user.click(screen.getByRole("button", { name: /Submit application/i }));

    await waitFor(() => {
      expect(submittedPayload?.portfolio_item_id).toBeNull();
    });
    expect(await screen.findByRole("button", { name: /Already applied/i })).toBeDisabled();
  });

  it("supports My Applications tabs, withdraw confirmation, and Go to workspace link", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ status: "authenticated", user: APPLICANT_USER });

    let statusState: "pending" | "withdrawn" = "pending";

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = resolveUrl(input);
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/applications/mine") && method === "GET") {
        const isAcceptedTab = url.includes("status=accepted");
        const isPendingTab = url.includes("status=pending");
        const pendingItem = {
          id: "app-pending",
          project_id: "proj-1",
          project_title: "SignalBoard Studio",
          project_slug: "signalboard-studio",
          project_status: "open",
          role_id: "role-fe",
          role_title: "Frontend Partner",
          role_slots: 1,
          role_filled_count: 0,
          role_is_open: true,
          applicant_id: "u-dev",
          applicant: {
            user_id: "u-dev",
            username: "arjun_dev",
            full_name: "Arjun Dev",
            headline: null,
            avatar_url: null,
            location: null,
            availability_hours_per_week: 12,
            experience_level: "intermediate",
            skills: ["React"],
          },
          message: "Ready to help build interactive task columns and cards cleanly.",
          portfolio_item: null,
          profile_snapshot_url: "/u/arjun_dev",
          status: statusState,
          decision_note: null,
          decided_at: null,
          skill_match: {
            required_total: 1,
            required_matched: 1,
            nice_to_have_total: 0,
            nice_to_have_matched: 0,
            matched_required_skills: ["React"],
            missing_required_skills: [],
            matched_nice_skills: [],
            missing_nice_skills: [],
          },
          created_at: "2026-12-10T10:00:00Z",
          updated_at: "2026-12-10T10:00:00Z",
        };
        const acceptedItem = {
          ...pendingItem,
          id: "app-accepted",
          project_id: "proj-2",
          project_title: "Canvas Notes",
          project_slug: "canvas-notes",
          role_title: "API Architect",
          status: "accepted",
          decision_note: "Welcome aboard — thrilled to work with you!",
        };

        const items = isAcceptedTab
          ? [acceptedItem]
          : isPendingTab
            ? statusState === "pending"
              ? [pendingItem]
              : []
            : [pendingItem, acceptedItem];

        return Promise.resolve(
          new Response(
            JSON.stringify({
              items,
              counts: {
                all: 2,
                pending: statusState === "pending" ? 1 : 0,
                accepted: 1,
                rejected: 0,
                withdrawn: statusState === "withdrawn" ? 1 : 0,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/applications/app-pending/withdraw") && method === "POST") {
        statusState = "withdrawn";
        return Promise.resolve(
          new Response(JSON.stringify({ id: "app-pending", status: "withdrawn" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderRoutes(
      <Routes>
        <Route path="/applications" element={<MyApplicationsPage />} />
      </Routes>,
      ["/applications"],
    );

    expect(await screen.findByText("SignalBoard Studio")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Withdraw$/i }));
    await user.click(screen.getByRole("button", { name: /Withdraw application/i }));

    await waitFor(() => {
      expect(statusState).toBe("withdrawn");
    });

    await user.click(screen.getByRole("button", { name: /Accepted/i }));
    expect(await screen.findByText("Canvas Notes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go to workspace/i })).toHaveAttribute(
      "href",
      "/workspace/proj-2",
    );
  });

  it("lets owner open profile Drawer, handle 409 role-full accept contention, and Bulk Reject", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ status: "authenticated", user: OWNER_USER });

    let bulkRejected = false;

    const publicProfile: PublicProfile = {
      user_id: "u-dev",
      username: "arjun_dev",
      full_name: "Arjun Dev",
      headline: "Full-stack React & Python builder",
      bio: "Experienced open-source builder.",
      location: "Pune, IN",
      avatar_url: null,
      experience_level: "intermediate",
      availability_hours_per_week: 12,
      open_to_collaborate: true,
      interests: ["Web Apps"],
      links: {},
      profile_completeness: 85,
      collaboration_goal: "find_projects",
      member_since: "2026-12-01T09:00:00Z",
      is_authenticated_view: true,
      is_limited_preview: false,
      skills: APPLICANT_PROFILE.skills,
      portfolio_items: APPLICANT_PROFILE.portfolio_items,
      projects: [],
      review_count: 0,
      average_rating: null,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = resolveUrl(input);
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/projects/proj-1/applications") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              project_id: "proj-1",
              project_title: "SignalBoard Studio",
              project_slug: "signalboard-studio",
              project_status: "open",
              total_counts: {
                all: 1,
                pending: bulkRejected ? 0 : 1,
                accepted: 0,
                rejected: bulkRejected ? 1 : 0,
                withdrawn: 0,
              },
              roles: [
                {
                  role_id: "role-fe",
                  role_title: "Frontend Partner",
                  slots: 1,
                  filled_count: 0,
                  is_open: true,
                  required_skills: ["React"],
                  nice_to_have_skills: [],
                  counts: {
                    all: 1,
                    pending: bulkRejected ? 0 : 1,
                    accepted: 0,
                    rejected: bulkRejected ? 1 : 0,
                    withdrawn: 0,
                  },
                  applications: bulkRejected
                    ? []
                    : [
                        {
                          id: "app-1",
                          project_id: "proj-1",
                          project_title: "SignalBoard Studio",
                          project_slug: "signalboard-studio",
                          project_status: "open",
                          role_id: "role-fe",
                          role_title: "Frontend Partner",
                          role_slots: 1,
                          role_filled_count: 0,
                          role_is_open: true,
                          applicant_id: "u-dev",
                          applicant: {
                            user_id: "u-dev",
                            username: "arjun_dev",
                            full_name: "Arjun Dev",
                            headline: "Full-stack builder",
                            avatar_url: null,
                            location: "Pune, IN",
                            availability_hours_per_week: 12,
                            experience_level: "intermediate",
                            skills: ["React"],
                          },
                          message:
                            "Excited to lead the React workspace UI and accessibility polish.",
                          portfolio_item: null,
                          profile_snapshot_url: "/u/arjun_dev",
                          status: "pending",
                          decision_note: null,
                          decided_at: null,
                          skill_match: {
                            required_total: 1,
                            required_matched: 1,
                            nice_to_have_total: 0,
                            nice_to_have_matched: 0,
                            matched_required_skills: ["React"],
                            missing_required_skills: [],
                            matched_nice_skills: [],
                            missing_nice_skills: [],
                          },
                          created_at: "2026-12-10T10:00:00Z",
                          updated_at: "2026-12-10T10:00:00Z",
                        },
                      ],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/profiles/arjun_dev") && method === "GET") {
        return Promise.resolve(
          new Response(JSON.stringify(publicProfile), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/applications/app-1/accept") && method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                code: "role_full",
                message: "This role is now full.",
                request_id: "req-409",
              },
            }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/applications/bulk-reject") && method === "POST") {
        bulkRejected = true;
        return Promise.resolve(
          new Response(JSON.stringify({ rejected_count: 1, rejected_ids: ["app-1"] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderRoutes(
      <Routes>
        <Route path="/projects/:id/applications" element={<ProjectApplicationsManagePage />} />
      </Routes>,
      ["/projects/proj-1/applications"],
    );

    expect(await screen.findByText("Arjun Dev")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /View profile/i }));
    expect(await screen.findByText("Experienced open-source builder.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Close drawer/i }));

    await user.click(screen.getByRole("button", { name: /^Accept$/i }));
    await user.click(screen.getByRole("button", { name: /Accept & add to team/i }));
    expect(await screen.findByText(/This role is now full\./i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Bulk reject pending/i }));
    await user.click(screen.getByRole("button", { name: /Reject all pending/i }));

    await waitFor(() => {
      expect(bulkRejected).toBe(true);
    });
  });

  it("sends invitations from PeopleDirectory and lets invitee accept on InvitationsPage", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ status: "authenticated", user: OWNER_USER });

    let inviteSent = false;
    let inviteAccepted = false;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = resolveUrl(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/v1/skills")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], categories: [] }), { status: 200 }),
        );
      }

      if (url.includes("/api/v1/people")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  user_id: "u-dev",
                  username: "arjun_dev",
                  full_name: "Arjun Dev",
                  headline: "Frontend builder",
                  location: "Pune, IN",
                  avatar_url: null,
                  experience_level: "intermediate",
                  availability_hours_per_week: 12,
                  profile_completeness: 85,
                  top_skills: [
                    { id: "sk-react", name: "React", category: "frontend", proficiency: 4 },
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

      if (url.endsWith("/api/v1/invitations/invitable-projects")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                project_id: "proj-1",
                title: "SignalBoard Studio",
                slug: "signalboard-studio",
                roles: [
                  { role_id: "role-fe", title: "Frontend Partner", slots: 1, filled_count: 0 },
                ],
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/invitations") && method === "POST") {
        inviteSent = true;
        return Promise.resolve(
          new Response(JSON.stringify({ id: "inv-1", status: "pending" }), { status: 201 }),
        );
      }

      if (url.includes("/api/v1/invitations/mine") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: inviteAccepted
                ? []
                : [
                    {
                      id: "inv-1",
                      project_id: "proj-1",
                      project_title: "SignalBoard Studio",
                      project_slug: "signalboard-studio",
                      project_status: "open",
                      role_id: "role-fe",
                      role_title: "Frontend Partner",
                      role_slots: 1,
                      role_filled_count: 0,
                      role_is_open: true,
                      inviter_id: "u-owner",
                      inviter_name: "Maya Owner",
                      inviter_username: "maya_owner",
                      inviter_avatar_url: null,
                      invitee_id: "u-dev",
                      invitee_name: "Arjun Dev",
                      invitee_username: "arjun_dev",
                      invitee_headline: null,
                      invitee_avatar_url: null,
                      message: "Join our sprint!",
                      status: "pending",
                      expires_at: "2026-12-28T10:00:00Z",
                      responded_at: null,
                      created_at: "2026-12-14T10:00:00Z",
                    },
                  ],
              counts: { all: 1, pending: inviteAccepted ? 0 : 1, accepted: inviteAccepted ? 1 : 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/invitations/inv-1/accept") && method === "POST") {
        inviteAccepted = true;
        return Promise.resolve(
          new Response(JSON.stringify({ id: "inv-1", status: "accepted" }), { status: 200 }),
        );
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const peopleRender = renderRoutes(
      <Routes>
        <Route path="/people" element={<PeopleDirectoryPage />} />
      </Routes>,
      ["/people"],
    );

    const inviteBtn = await screen.findByRole("button", { name: /^Invite$/i });
    await user.click(inviteBtn);

    expect(await screen.findByText(/Invite Arjun Dev/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Send invitation/i }));
    await waitFor(() => {
      expect(inviteSent).toBe(true);
    });

    peopleRender.unmount();

    useAuthStore.setState({ status: "authenticated", user: APPLICANT_USER });
    renderRoutes(
      <Routes>
        <Route path="/invitations" element={<InvitationsPage />} />
      </Routes>,
      ["/invitations"],
    );

    expect(await screen.findByText("SignalBoard Studio")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Accept & join/i }));
    await waitFor(() => {
      expect(inviteAccepted).toBe(true);
    });
  });

  it("supports team member removal with reason and password-confirmed ownership transfer", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ status: "authenticated", user: OWNER_USER });

    let removedReason = "";
    let transferred = false;

    const dash: ProjectOwnerDashboard = {
      project: makeProjectDetail({ is_owner: true, can_edit: true }),
      applications_by_status: { pending: 0, accepted: 1, rejected: 0, withdrawn: 0 },
      total_slots: 1,
      filled_slots: 1,
      open_roles_count: 0,
      open_tasks_count: 1,
      members: [],
      recent_activity: [],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = resolveUrl(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/v1/projects/proj-1/dashboard")) {
        return Promise.resolve(
          new Response(JSON.stringify(dash), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/members") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              project_id: "proj-1",
              project_title: "SignalBoard Studio",
              project_slug: "signalboard-studio",
              project_status: "open",
              viewer_is_owner: true,
              viewer_is_member: true,
              members: [
                {
                  id: "mem-owner",
                  user_id: "u-owner",
                  username: "maya_owner",
                  full_name: "Maya Owner",
                  headline: null,
                  avatar_url: null,
                  role_id: null,
                  role_title: "Owner",
                  is_owner: true,
                  joined_at: "2026-12-04T10:00:00Z",
                  open_tasks_count: 0,
                },
                {
                  id: "mem-dev",
                  user_id: "u-dev",
                  username: "arjun_dev",
                  full_name: "Arjun Dev",
                  headline: null,
                  avatar_url: null,
                  role_id: "role-fe",
                  role_title: "Frontend Partner",
                  is_owner: false,
                  joined_at: "2026-12-06T10:00:00Z",
                  open_tasks_count: 2,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/invitations") && method === "GET") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [],
              counts: { all: 0, pending: 0, accepted: 0, declined: 0, cancelled: 0, expired: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/api/v1/projects/proj-1/members/u-dev/remove") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { reason: string };
        removedReason = body.reason;
        return Promise.resolve(new Response(JSON.stringify({ members: [] }), { status: 200 }));
      }

      if (url.endsWith("/api/v1/projects/proj-1/transfer-ownership") && method === "POST") {
        transferred = true;
        return Promise.resolve(new Response(JSON.stringify({ members: [] }), { status: 200 }));
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    renderRoutes(
      <Routes>
        <Route path="/projects/:id/manage" element={<ProjectManagePage />} />
        <Route path="/projects/:slug" element={<div>Redirected Project Detail</div>} />
      </Routes>,
      ["/projects/proj-1/manage"],
    );

    expect(await screen.findByText(/2 open task\(s\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Remove$/i }));
    await user.type(
      screen.getByLabelText(/Reason for removal/i),
      "Schedule no longer aligns with sprint pace.",
    );
    await user.click(screen.getByRole("button", { name: /Remove member/i }));

    await waitFor(() => {
      expect(removedReason).toBe("Schedule no longer aligns with sprint pace.");
    });

    await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
    await user.type(screen.getByLabelText(/Confirm your password/i), "StrongPass2026!");
    await user.click(screen.getAllByRole("button", { name: /Transfer ownership/i }).slice(-1)[0]!);

    await waitFor(() => {
      expect(transferred).toBe(true);
    });
  });
});
