import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FoundationStatusPage } from "@/pages/FoundationStatusPage";

function renderWithQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={client}>
      <FoundationStatusPage />
    </QueryClientProvider>,
  );
}

describe("FoundationStatusPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders loading skeletons then healthy API and database statuses", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/live")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok" }), {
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

    renderWithQueryClient();

    expect(screen.getByRole("status", { name: /checking system health/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("API Liveness")).toBeInTheDocument();
      expect(screen.getByText("Database Readiness")).toBeInTheDocument();
    });

    expect(screen.getAllByText("ok")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows an error alert and recovers when clicking retry", async () => {
    let shouldFail = true;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (shouldFail && url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                code: "service_unavailable",
                message: "Database connection check failed.",
                request_id: "req-1",
              },
            }),
            {
              status: 503,
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      }
      if (url.endsWith("/health/live")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok" }), {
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

    const user = userEvent.setup();
    renderWithQueryClient();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Health check failed");
    });

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: /retry checks/i }));

    await waitFor(() => {
      expect(screen.getByText("Database Readiness")).toBeInTheDocument();
    });
  });
});
