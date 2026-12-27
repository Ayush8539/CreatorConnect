import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiRequestError,
  apiRequest,
  getFriendlyErrorMessage,
  registerSessionExpiredListener,
} from "@/shared/lib/api";

describe("apiRequest", () => {
  afterEach(() => {
    registerSessionExpiredListener(null);
    vi.restoreAllMocks();
  });

  it("parses standardized backend error envelope", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "validation_error",
            message: "Invalid input",
            request_id: "req-99",
            details: [{ field: "email", message: "Required" }],
          },
        }),
        {
          status: 422,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await expect(apiRequest("/example")).rejects.toMatchObject({
      name: "ApiRequestError",
      status: 422,
      code: "validation_error",
      message: "Invalid input",
      requestId: "req-99",
      details: [{ field: "email", message: "Required" }],
    });
  });

  it("handles 204 No Content cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await apiRequest<void>("/empty");
    expect(result).toBeUndefined();
  });

  it("falls back cleanly on non-JSON error responses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Bad Gateway", { status: 502 }),
    );

    try {
      await apiRequest("/bad-gateway");
      expect.unreachable("Should have thrown ApiRequestError");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiRequestError);
      expect((error as ApiRequestError).status).toBe(502);
      expect((error as ApiRequestError).code).toBe("http_error");
    }
  });

  it("parses Retry-After header on 429 rate-limit errors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "rate_limited",
            message: "Slow down",
            request_id: "req-429",
          },
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "45",
          },
        },
      ),
    );

    await expect(apiRequest("/auth/login")).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfter: 45,
    });
  });

  it("shares a single in-flight refresh across parallel 401 requests", async () => {
    let refreshed = false;
    let refreshCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/refresh")) {
        refreshCalls += 1;
        return new Promise((resolve) => {
          setTimeout(() => {
            refreshed = true;
            resolve(
              new Response(JSON.stringify({ id: "u1" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              }),
            );
          }, 10);
        });
      }

      if (!refreshed) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: "unauthorized", message: "Expired", request_id: "r1" },
            }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      return Promise.resolve(
        new Response(JSON.stringify({ ok: url }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    const results = await Promise.all([
      apiRequest<{ ok: string }>("/protected/one"),
      apiRequest<{ ok: string }>("/protected/two"),
      apiRequest<{ ok: string }>("/protected/three"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(results).toHaveLength(3);
  });

  it("notifies listener when silent refresh fails", async () => {
    const expiredSpy = vi.fn();
    registerSessionExpiredListener(expiredSpy);

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "unauthorized", message: "Invalid", request_id: "r2" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(expiredSpy).toHaveBeenCalledTimes(1);
  });

  it("maps generic HTTP error codes to friendly messages while preserving specific backend copy", () => {
    expect(getFriendlyErrorMessage("rate_limited", "Request failed with status 429.")).toBe(
      "Too many requests. Please wait a moment and try again.",
    );
    expect(getFriendlyErrorMessage("service_unavailable", "")).toBe(
      "The service is temporarily unavailable. Please try again shortly.",
    );
    expect(getFriendlyErrorMessage("csrf_origin_mismatch", "Request failed with status 403.")).toBe(
      "Request blocked for security reasons. Refresh the page and try again.",
    );
    expect(getFriendlyErrorMessage("validation_error", "Email is already registered.")).toBe(
      "Email is already registered.",
    );
    expect(getFriendlyErrorMessage("unknown_code", "")).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
