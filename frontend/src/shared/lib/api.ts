export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    request_id: string;
  };
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  requestId?: string;
  details?: ApiErrorDetail[];
  retryAfter?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    details?: ApiErrorDetail[],
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

const API_BASE = "/api/v1";

const NO_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/verify-email",
]);

let inFlightRefresh: Promise<boolean> | null = null;
let sessionExpiredListener: (() => void) | null = null;

export function registerSessionExpiredListener(listener: (() => void) | null): void {
  sessionExpiredListener = listener;
}

async function performSingleFlightRefresh(): Promise<boolean> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
      });
      if (!response.ok) {
        sessionExpiredListener?.();
        return false;
      }
      return true;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

function parseRetryAfter(response: Response): number | undefined {
  const raw = response.headers.get("retry-after");
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

const FRIENDLY_ERROR_MESSAGES: Record<string, string> = {
  rate_limited: "Too many requests. Please wait a moment and try again.",
  csrf_origin_mismatch: "Request blocked for security reasons. Refresh the page and try again.",
  csrf_origin_required: "Session check failed. Please refresh the page and sign in again.",
  service_unavailable: "The service is temporarily unavailable. Please try again shortly.",
  internal_error: "Something went wrong on our end. Please try again.",
  unauthorized: "Your session has expired. Please sign in again.",
  forbidden: "You do not have permission to perform this action.",
  not_found: "We could not find what you were looking for.",
};

export function getFriendlyErrorMessage(code: string | undefined, fallback: string): string {
  if (
    fallback &&
    fallback.trim().length > 0 &&
    !fallback.startsWith("Request failed with status")
  ) {
    return fallback;
  }
  if (code && FRIENDLY_ERROR_MESSAGES[code]) {
    return FRIENDLY_ERROR_MESSAGES[code];
  }
  return fallback || "Something went wrong. Please try again.";
}

async function toApiRequestError(response: Response): Promise<ApiRequestError> {
  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const body = isJson ? ((await response.json()) as unknown) : null;
  const retryAfter = parseRetryAfter(response);

  if (
    body &&
    typeof body === "object" &&
    "error" in body &&
    body.error &&
    typeof body.error === "object"
  ) {
    const err = (body as ApiErrorPayload).error;
    const code = err.code ?? "http_error";
    const message = getFriendlyErrorMessage(code, err.message ?? "Request failed.");
    return new ApiRequestError(
      response.status,
      code,
      message,
      err.request_id,
      err.details,
      retryAfter,
    );
  }

  return new ApiRequestError(
    response.status,
    "http_error",
    `Request failed with status ${response.status}.`,
    undefined,
    undefined,
    retryAfter,
  );
}

export interface ApiRequestOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

export async function apiRequest<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  const { skipAuthRefresh = false, ...init } = options ?? {};
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;

  const executeFetch = () =>
    fetch(`${API_BASE}${path}`, {
      credentials: "include",
      headers: {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(init.headers ?? {}),
      },
      ...init,
    });

  let response = await executeFetch();

  if (response.status === 401 && !skipAuthRefresh && !NO_REFRESH_PATHS.has(path)) {
    const refreshed = await performSingleFlightRefresh();
    if (refreshed) {
      response = await executeFetch();
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  if (!response.ok) {
    throw await toApiRequestError(response);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export interface LivenessResponse {
  status: "ok";
}

export interface ReadinessResponse {
  status: "ok";
  database: "ok";
}

export function fetchLiveness(): Promise<LivenessResponse> {
  return apiRequest<LivenessResponse>("/health/live", { skipAuthRefresh: true });
}

export function fetchReadiness(): Promise<ReadinessResponse> {
  return apiRequest<ReadinessResponse>("/health/ready", { skipAuthRefresh: true });
}
