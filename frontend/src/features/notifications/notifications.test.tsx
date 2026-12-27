import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuthStore } from "@/features/auth";
import { NotificationPreferencesPage } from "@/pages/NotificationPreferencesPage";
import { NotificationsPage } from "@/pages/NotificationsPage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { queryClient } from "@/shared/lib/queryClient";

import { NotificationBellPopover } from "./NotificationBellPopover";
import * as api from "./notificationsApi";
import type { NotificationItem, NotificationPreferenceItem } from "./types";

vi.mock("./notificationsApi", () => ({
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}));

const SAMPLE_NOTIFS: NotificationItem[] = [
  {
    id: "n-1",
    type: "mention.created",
    category: "Workspace",
    title: "Maya mentioned you",
    body: "Can you review the GTFS parser?",
    link: "/workspace/p-1/discussions",
    data: {},
    read_at: null,
    created_at: new Date(Date.now() - 120_000).toISOString(),
  },
  {
    id: "n-2",
    type: "application.accepted",
    category: "Applications",
    title: "Application accepted",
    body: "Welcome to Campus Transit!",
    link: "/workspace/p-1",
    data: {},
    read_at: new Date(Date.now() - 600_000).toISOString(),
    created_at: new Date(Date.now() - 900_000).toISOString(),
  },
];

const SAMPLE_PREFS: NotificationPreferenceItem[] = [
  {
    type: "application.submitted",
    label: "Application received",
    description: "When someone applies to one of your open project roles.",
    category: "Applications",
    default_in_app: true,
    default_email: true,
    email_mode: "immediate",
    in_app: true,
    email: true,
    email_locked: false,
  },
  {
    type: "task.assigned",
    label: "Task assigned",
    description: "When a workspace task is assigned to you.",
    category: "Workspace",
    default_in_app: true,
    default_email: true,
    email_mode: "digest",
    in_app: true,
    email: true,
    email_locked: false,
  },
  {
    type: "security.alert",
    label: "Security alerts",
    description: "New logins, password changes, and account safety alerts.",
    category: "Security",
    default_in_app: true,
    default_email: true,
    email_mode: "immediate",
    in_app: true,
    email: true,
    email_locked: true,
  },
];

function renderWithProviders(ui: React.ReactElement, initialEntries = ["/"]) {
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe("Phase 10 notifications UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      status: "authenticated",
      user: {
        id: "u-1",
        email: "alice@example.com",
        role: "member",
        is_verified: true,
        email_verified_at: "2026-01-01T00:00:00Z",
        deletion_scheduled_at: null,
        last_login_at: "2026-06-01T00:00:00Z",
        created_at: "2026-01-01T00:00:00Z",
        profile: {
          username: "alice_dev",
          full_name: "Alice Creator",
          avatar_url: null,
          profile_completeness: 85,
        },
      },
    });
  });

  it("renders unread badge, opens popover, marks single read, and navigates", async () => {
    vi.mocked(api.getUnreadCount).mockResolvedValue({ unread_count: 1 });
    vi.mocked(api.listNotifications).mockResolvedValue({
      items: SAMPLE_NOTIFS,
      total: 2,
      unread_count: 1,
      page: 1,
      page_size: 6,
    });
    vi.mocked(api.markNotificationRead).mockResolvedValue({
      ...SAMPLE_NOTIFS[0]!,
      read_at: new Date().toISOString(),
    });

    renderWithProviders(
      <Routes>
        <Route path="/" element={<NotificationBellPopover />} />
        <Route path="/workspace/p-1/discussions" element={<div>Discussions destination</div>} />
      </Routes>,
    );

    const bellButton = await screen.findByRole("button", {
      name: /Notifications \(1 unread\)/i,
    });
    fireEvent.click(bellButton);

    const itemBtn = await screen.findByText("Maya mentioned you");
    fireEvent.click(itemBtn);

    await waitFor(() => {
      expect(api.markNotificationRead).toHaveBeenCalledWith("n-1");
    });
    expect(await screen.findByText("Discussions destination")).toBeInTheDocument();
  });

  it("supports All/Unread filtering and Mark all read on /notifications", async () => {
    vi.mocked(api.getUnreadCount).mockResolvedValue({ unread_count: 1 });
    vi.mocked(api.listNotifications).mockImplementation(async (params) => {
      const filtered =
        params?.filter === "unread" ? SAMPLE_NOTIFS.filter((n) => !n.read_at) : SAMPLE_NOTIFS;
      return {
        items: filtered,
        total: filtered.length,
        unread_count: 1,
        page: params?.page ?? 1,
        page_size: params?.page_size ?? 20,
      };
    });
    vi.mocked(api.markAllNotificationsRead).mockResolvedValue({ updated_count: 1 });

    renderWithProviders(<NotificationsPage />, ["/notifications"]);

    expect(await screen.findByText("Maya mentioned you")).toBeInTheDocument();
    expect(screen.getByText("Application accepted")).toBeInTheDocument();

    const unreadTab = screen.getByRole("tab", { name: /Unread \(1\)/i });
    fireEvent.mouseDown(unreadTab);
    fireEvent.click(unreadTab);
    await waitFor(() => {
      expect(api.listNotifications).toHaveBeenCalledWith({
        filter: "unread",
        page: 1,
        page_size: 20,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));
    await waitFor(() => {
      expect(api.markAllNotificationsRead).toHaveBeenCalledTimes(1);
    });
  });

  it("displays preferences grouped by category with locked security email and saves updates", async () => {
    vi.mocked(api.getUnreadCount).mockResolvedValue({ unread_count: 0 });
    vi.mocked(api.getNotificationPreferences).mockResolvedValue({ items: SAMPLE_PREFS });
    vi.mocked(api.updateNotificationPreferences).mockResolvedValue({
      items: SAMPLE_PREFS.map((p) =>
        p.type === "application.submitted" ? { ...p, email: false } : p,
      ),
    });

    renderWithProviders(<NotificationPreferencesPage />, ["/settings/notifications"]);

    expect(await screen.findByText("Application received")).toBeInTheDocument();
    expect(screen.getByText("Daily digest")).toBeInTheDocument();
    expect(screen.getByText("Always on (security)")).toBeInTheDocument();

    const lockedSwitch = screen.getByRole("switch", { name: /Email \(locked\)/i });
    expect(lockedSwitch).toBeDisabled();

    const emailSwitches = screen.getAllByRole("switch", { name: /^Email$/i });
    fireEvent.click(emailSwitches[0]!);

    const saveButtons = screen.getAllByRole("button", { name: /Save preferences/i });
    fireEvent.click(saveButtons[0]!);

    await waitFor(() => {
      expect(api.updateNotificationPreferences).toHaveBeenCalledTimes(1);
    });
    expect(api.updateNotificationPreferences).toHaveBeenCalledWith([
      { type: "application.submitted", in_app: true, email: false },
      { type: "task.assigned", in_app: true, email: true },
      { type: "security.alert", in_app: true, email: true },
    ]);
  });
});
