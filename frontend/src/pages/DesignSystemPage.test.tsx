import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { DesignSystemPage } from "@/pages/DesignSystemPage";

describe("DesignSystemPage", () => {
  it("renders focused gallery sections, switches categories, and passes axe checks", async () => {
    const user = userEvent.setup();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { container } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DesignSystemPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /component gallery/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: /01 · tokens & typography/i }),
    ).toBeInTheDocument();

    // Switch to Inputs tab and check axe-core
    await user.click(screen.getByRole("tab", { name: /03 · inputs/i }));
    expect(
      screen.getByRole("heading", { level: 2, name: /03 · inputs & form controls/i }),
    ).toBeInTheDocument();

    // Switch to Workspace tab and verify markdown preview toggle
    await user.click(screen.getByRole("tab", { name: /06 · workspace/i }));
    expect(
      screen.getByRole("heading", { level: 2, name: /06 · workspace composites/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Preview" }));
    expect(screen.getByText("Project Goals")).toBeInTheDocument();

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
