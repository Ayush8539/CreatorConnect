import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  GuestOnly,
  RequireAuth,
  useAuthStore,
  VerificationBanner,
  type AuthUser,
} from "@/features/auth";
import { ForgotPasswordPage } from "@/pages/auth/ForgotPasswordPage";
import { LoginPage } from "@/pages/auth/LoginPage";
import { RegisterPage } from "@/pages/auth/RegisterPage";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";
import { VerifyEmailPage } from "@/pages/auth/VerifyEmailPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { SecuritySettingsPage } from "@/pages/SecuritySettingsPage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";

const SAMPLE_USER: AuthUser = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "maya@example.dev",
  role: "member",
  is_verified: false,
  email_verified_at: null,
  deletion_scheduled_at: null,
  last_login_at: "2026-12-09T09:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  profile: {
    username: "maya_chen",
    full_name: "Maya Chen",
    avatar_url: null,
    profile_completeness: 25,
  },
};

function renderAuthRouter(initialEntries: string[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route element={<GuestOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Route>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route element={<RequireAuth />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/onboarding" element={<div>Onboarding Wizard Destination</div>} />
              <Route path="/settings/security" element={<SecuritySettingsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe("Phase 4 Auth & Security Frontend", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("shows session skeleton while auth status is loading, then guards routes properly", () => {
    useAuthStore.setState({ status: "loading", user: null });
    const { rerender } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/login" element={<div>Login View</div>} />
            <Route element={<RequireAuth />}>
              <Route path="/dashboard" element={<div>Protected Dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole("status", { name: /restoring your session/i })).toBeInTheDocument();

    useAuthStore.setState({ status: "unauthenticated", user: null });
    rerender(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/login" element={<div>Login View</div>} />
            <Route element={<RequireAuth />}>
              <Route path="/dashboard" element={<div>Protected Dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByText("Login View")).toBeInTheDocument();
  });

  it("redirects authenticated users away from guest-only auth routes", () => {
    useAuthStore.setState({ status: "authenticated", user: SAMPLE_USER });
    renderAuthRouter(["/login"]);
    expect(screen.getByRole("heading", { name: /welcome, maya chen/i })).toBeInTheDocument();
  });

  it("handles sign-in password visibility toggle and rate-limit countdown", async () => {
    useAuthStore.setState({ status: "unauthenticated", user: null });
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "rate_limited",
            message: "Locked temporarily",
            request_id: "r-limit",
          },
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "12" },
        },
      ),
    );

    renderAuthRouter(["/login"]);

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: /show password/i }));
    expect(passwordInput).toHaveAttribute("type", "text");

    await user.type(screen.getByLabelText("Email address"), "maya@example.dev");
    await user.type(passwordInput, "BrightOrbit!2026");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText(/please wait 12s before trying again/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /wait 12s/i })).toBeDisabled();
  });

  it("redirects back to originally requested protected route after sign-in", async () => {
    useAuthStore.setState({ status: "unauthenticated", user: null });
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/sessions")) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], total: 0 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(SAMPLE_USER), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    renderAuthRouter(["/settings/security"]);
    expect(await screen.findByRole("heading", { name: /welcome back/i })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email address"), "maya@example.dev");
    await user.type(screen.getByLabelText("Password"), "BrightOrbit!2026");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByRole("heading", { name: /account & security/i })).toBeInTheDocument();
  });

  it("validates password strength and creates account on RegisterPage", async () => {
    useAuthStore.setState({ status: "unauthenticated", user: null });
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_USER), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderAuthRouter(["/register"]);

    await user.type(screen.getByLabelText("Full name"), "Maya Chen");
    await user.type(screen.getByLabelText("Email address"), "maya@example.dev");
    await user.type(screen.getByLabelText("Password"), "short");

    expect(screen.getByText(/strength: weak/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText(/at least 10 characters/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "CalmOrbitVector#2026");
    expect(screen.getByText(/strength: very strong/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText("Onboarding Wizard Destination")).toBeInTheDocument();
  });

  it("handles verify-email, forgot-password, and reset-password flows", async () => {
    useAuthStore.setState({ status: "unauthenticated", user: null });
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/verify-email")) {
        return Promise.resolve(
          new Response(JSON.stringify({ message: "Your email address has been verified." }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/auth/forgot-password")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              message: "If an account matches that email, we sent password reset instructions.",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: "Password updated." }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    renderAuthRouter(["/verify-email?token=verifytok1234567890"]);
    expect(await screen.findByText(/your email address has been verified/i)).toBeInTheDocument();

    renderAuthRouter(["/forgot-password"]);
    await user.type(screen.getByLabelText("Email address"), "maya@example.dev");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByText(/if an account matches that email/i)).toBeInTheDocument();

    renderAuthRouter(["/reset-password?token=resettok1234567890"]);
    await user.type(screen.getByLabelText("New password"), "StrongReset!2026");
    await user.type(screen.getByLabelText("Confirm new password"), "StrongReset!2026");
    await user.click(screen.getByRole("button", { name: /update password/i }));
    expect(await screen.findByText(/password updated\./i)).toBeInTheDocument();
  });

  it("manages sessions, change password, resend banner, and delete account cooling-off", async () => {
    useAuthStore.setState({ status: "authenticated", user: SAMPLE_USER });
    const user = userEvent.setup();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/sessions") && (!init?.method || init.method === "GET")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id: "s-current",
                  device: "Chrome on Windows",
                  ip_address: "127.0.0.1",
                  created_at: "2026-12-09T09:00:00Z",
                  last_active_at: "2026-12-09T09:30:00Z",
                  expires_at: "2026-12-23T09:00:00Z",
                  is_current: true,
                },
                {
                  id: "s-other",
                  device: "Firefox on macOS",
                  ip_address: "198.51.100.4",
                  created_at: "2026-12-08T09:00:00Z",
                  last_active_at: "2026-12-08T09:30:00Z",
                  expires_at: "2026-12-22T09:00:00Z",
                  is_current: false,
                },
              ],
              total: 2,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/auth/sessions/") && init?.method === "DELETE") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.endsWith("/auth/resend-verification")) {
        return Promise.resolve(
          new Response(JSON.stringify({ message: "Verification email sent." }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.endsWith("/auth/delete-account")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              message:
                "Your account is deactivated and scheduled for permanent anonymization in 14 days.",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: "Done" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    render(
      <ThemeProvider>
        <VerificationBanner />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole("button", { name: /resend verification/i }));
    expect(await screen.findByRole("button", { name: /resend in/i })).toBeDisabled();

    renderAuthRouter(["/settings/security"]);
    expect(await screen.findByText("Firefox on macOS")).toBeInTheDocument();

    const revokeButtons = screen.getAllByRole("button", { name: /^revoke$/i });
    await user.click(revokeButtons[1]!);
    await waitFor(() => {
      expect(screen.queryByText("Firefox on macOS")).not.toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/confirm password to delete account/i),
      "BrightOrbit!2026",
    );
    await user.click(screen.getByRole("button", { name: /delete my account/i }));

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /deactivate account/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/v1/auth/delete-account",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });
});
