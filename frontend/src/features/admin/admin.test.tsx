import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuthStore } from "@/features/auth";
import { AdminPage } from "@/pages/AdminPage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { queryClient } from "@/shared/lib/queryClient";

import { ReportModal } from "./components/ReportModal";
import { UserReviewsSection } from "./components/UserReviewsSection";
import * as api from "./moderationApi";

vi.mock("./moderationApi", () => ({
  getProjectReviews: vi.fn(),
  createProjectReview: vi.fn(),
  getPublicUserReviews: vi.fn(),
  submitReport: vi.fn(),
  getAdminOverview: vi.fn(),
  listAdminReports: vi.fn(),
  performModerationAction: vi.fn(),
  listAdminUsers: vi.fn(),
  updateAdminUserStatus: vi.fn(),
  listAdminProjects: vi.fn(),
  updateAdminProjectStatus: vi.fn(),
  getAdminSkillsCatalog: vi.fn(),
  createAdminSkill: vi.fn(),
  updateAdminSkill: vi.fn(),
  mergeAdminSkills: vi.fn(),
  reviewAdminSkillRequest: vi.fn(),
  listAdminAuditLogs: vi.fn(),
}));

function wrap(ui: React.ReactElement, initialEntries = ["/"]) {
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe("Phase 11 Reviews, Reporting & Admin UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      status: "authenticated",
      user: {
        id: "u-admin",
        email: "admin@example.com",
        role: "admin",
        is_verified: true,
        email_verified_at: "2026-01-01T00:00:00Z",
        deletion_scheduled_at: null,
        last_login_at: "2026-06-01T00:00:00Z",
        created_at: "2026-01-01T00:00:00Z",
        profile: {
          username: "admin_dev",
          full_name: "Admin User",
          avatar_url: null,
          profile_completeness: 100,
        },
      },
    });
  });

  it("blocks non-admins from AdminPage", () => {
    useAuthStore.setState({
      status: "authenticated",
      user: {
        ...useAuthStore.getState().user!,
        role: "member",
      },
    });
    wrap(
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
      </Routes>,
      ["/admin"],
    );
    expect(screen.getByText(/Administrator access required/i)).toBeInTheDocument();
  });

  it("renders Admin overview stats and weekly charts for admins", async () => {
    vi.mocked(api.getAdminOverview).mockResolvedValue({
      total_users: 302,
      active_users: 298,
      projects_by_status: { draft: 5, open: 30, in_progress: 25, completed: 15, archived: 5 },
      total_applications: 257,
      accepted_teams: 40,
      open_reports: 4,
      pending_skill_requests: 2,
      weekly_signups: [{ week_start: "2026-06-01", count: 12 }],
      weekly_projects: [{ week_start: "2026-06-01", count: 5 }],
      weekly_applications: [{ week_start: "2026-06-01", count: 22 }],
    });

    wrap(
      <Routes>
        <Route path="/admin/:tab" element={<AdminPage />} />
      </Routes>,
      ["/admin/overview"],
    );

    expect(await screen.findByText("302")).toBeInTheDocument();
    expect(screen.getByText("Signups per week")).toBeInTheDocument();
    expect(screen.getByText("Projects per week")).toBeInTheDocument();
    expect(screen.getByText("Applications per week")).toBeInTheDocument();
  });

  it("submits a report through ReportModal", async () => {
    vi.mocked(api.submitReport).mockResolvedValue({
      id: "rep-1",
      target_type: "project",
      target_id: "proj-1",
      reason: "spam",
      status: "open",
      message: "Thank you. Your report has been submitted.",
      created_at: new Date().toISOString(),
    });
    const onOpenChange = vi.fn();

    wrap(
      <ReportModal
        open={true}
        onOpenChange={onOpenChange}
        targetType="project"
        targetId="proj-1"
        targetLabel="Spam Project"
      />,
    );

    fireEvent.change(screen.getByPlaceholderText(/Share any context/i), {
      target: { value: "Repeated spam links." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit report/i }));

    await waitFor(() => {
      expect(api.submitReport).toHaveBeenCalledWith({
        target_type: "project",
        target_id: "proj-1",
        reason: "spam",
        details: "Repeated spam links.",
      });
    });
  });

  it("shows average rating only after 3+ reviews on UserReviewsSection", async () => {
    vi.mocked(api.getPublicUserReviews).mockResolvedValue({
      username: "alice",
      review_count: 2,
      average_rating: null,
      average_rating_min_threshold: 3,
      items: [
        {
          id: "rev-1",
          project_id: "p-1",
          project_title: "Campus Map",
          project_slug: "campus-map",
          reviewer: { user_id: "u-2", username: "bob", full_name: "Bob", avatar_url: null },
          reviewee: { user_id: "u-1", username: "alice", full_name: "Alice", avatar_url: null },
          rating: 5,
          comment: "Super reliable teammate!",
          is_hidden: false,
          created_at: "2026-06-01T00:00:00Z",
        },
      ],
    });

    wrap(<UserReviewsSection username="alice" />);

    expect(await screen.findByText("Super reliable teammate!")).toBeInTheDocument();
    expect(screen.getByText(/Average shown after 3\+ reviews/i)).toBeInTheDocument();
  });
});
