import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { useAuthStore } from "@/features/auth";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { AboutPage, ContactPage, PrivacyPage, TermsPage } from "@/pages/StaticPages";
import { CookieNotice } from "@/shared/components/CookieNotice";
import { GlobalCommandPalette } from "@/shared/components/GlobalCommandPalette";
import { NetworkStatusBanner } from "@/shared/components/NetworkStatusBanner";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { queryClient } from "@/shared/lib/queryClient";
import { useUiStore } from "@/shared/lib/uiStore";

function wrap(ui: React.ReactElement, initialEntries = ["/"]) {
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe("Phase 12 global UX & static pages", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState({ commandPaletteOpen: false });
    useAuthStore.setState({ status: "unauthenticated", user: null });
  });

  it("renders Terms, Privacy, About, Contact, and 404 pages with document titles", () => {
    const cases = [
      { path: "/terms", heading: "Terms of Service", el: <TermsPage /> },
      { path: "/privacy", heading: "Privacy Policy", el: <PrivacyPage /> },
      { path: "/about", heading: "About CreatorConnect", el: <AboutPage /> },
      { path: "/contact", heading: "Contact Us", el: <ContactPage /> },
      { path: "/missing", heading: "Page not found", el: <NotFoundPage /> },
    ];

    for (const c of cases) {
      const { unmount } = wrap(c.el, [c.path]);
      expect(screen.getByRole("heading", { name: c.heading })).toBeInTheDocument();
      expect(document.title).toContain("CreatorConnect");
      unmount();
    }
  });

  it("opens GlobalCommandPalette via Ctrl+K and navigates to selected route", () => {
    wrap(
      <>
        <GlobalCommandPalette />
        <Routes>
          <Route path="/" element={<div>Home view</div>} />
          <Route path="/about" element={<div>About destination</div>} />
        </Routes>
      </>,
      ["/"],
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search commands"), {
      target: { value: "About" },
    });
    fireEvent.click(screen.getByRole("option", { name: /About CreatorConnect/i }));
    expect(screen.getByText("About destination")).toBeInTheDocument();
  });

  it("shows NetworkStatusBanner when offline and dismisses CookieNotice persistently", () => {
    wrap(
      <>
        <NetworkStatusBanner />
        <CookieNotice />
      </>,
    );

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText(/appear to be offline/i)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText(/appear to be offline/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(window.localStorage.getItem("cc_cookie_notice_dismissed")).toBe("1");
    expect(screen.queryByRole("complementary", { name: "Cookie notice" })).not.toBeInTheDocument();
  });
});
