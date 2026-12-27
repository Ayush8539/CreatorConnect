import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LandingPage } from "@/pages/LandingPage";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { useThemeStore } from "@/shared/lib/themeStore";

function renderLanding(readinessOk = true) {
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/health/ready")) {
      return Promise.resolve(
        new Response(
          JSON.stringify(
            readinessOk
              ? { status: "ok", database: "ok" }
              : { error: { code: "service_unavailable", message: "down", request_id: "1" } },
          ),
          {
            status: readinessOk ? 200 : 503,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );
    }
    return Promise.resolve(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
  });

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe("LandingPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders hero, 3D platform deck, theme toggle, unique feature switcher, and roles tabs", async () => {
    useThemeStore.getState().setPreference("light");
    const user = userEvent.setup();
    renderLanding(true);

    expect(
      screen.getByRole("heading", { level: 1, name: /find the right team/i }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("hero-animated-bg")).toBeInTheDocument();

    // Header theme toggle switches cleanly between light and dark
    await user.click(screen.getAllByRole("button", { name: /switch to dark mode/i })[0]!);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    await user.click(screen.getAllByRole("button", { name: /switch to light mode/i })[0]!);
    expect(document.documentElement.classList.contains("light")).toBe(true);

    // Interactive people-connecting team animation
    const connectionSection = screen.getByLabelText("People connecting into one team");
    const designerBtn = within(connectionSection).getByRole("button", { name: /Designer/i });
    await user.click(designerBtn);
    expect(designerBtn).toHaveAttribute("aria-pressed", "true");

    // Footer status reads /health/ready
    await screen.findByText("All systems normal");

    // Interactive Before vs After workflow comparison
    expect(await screen.findByText(/Why CreatorConnect stands out/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Group chats & sheets/i }));
    expect(await screen.findByText(/Scattered DMs across WhatsApp/i)).toBeInTheDocument();

    // Roles tabs switch
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await screen.findByText("Brand & Motion Designer");
  }, 15_000);

  it("shows degraded footer status when readiness endpoint fails", async () => {
    renderLanding(false);
    await screen.findByText("System degraded");
    await screen.findByText(/Why CreatorConnect stands out/i);
  });

  it("passes axe-core automated accessibility checks without serious or critical violations", async () => {
    const { container } = renderLanding(true);
    await screen.findByText(/Why CreatorConnect stands out/i);
    await screen.findByText("All systems normal");

    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });
    const serious = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(serious).toEqual([]);
  });
});
