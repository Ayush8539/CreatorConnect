import { ApiRequestError } from "@/shared/lib/api";

export function validatePasswordPolicy(
  password: string,
  options?: { email?: string; fullName?: string },
): string | undefined {
  if (password.length < 10) {
    return "Password must be at least 10 characters long.";
  }
  if (!/[A-Za-z]/.test(password)) {
    return "Password must include at least one letter.";
  }
  if (!/\d/.test(password)) {
    return "Password must include at least one digit.";
  }
  const lowered = password.toLowerCase();
  if (options?.email) {
    const localPart = options.email.trim().toLowerCase().split("@", 1)[0] ?? "";
    if (localPart.length >= 4 && lowered.includes(localPart)) {
      return "Password must not contain your email address.";
    }
  }
  if (options?.fullName) {
    const tokens = options.fullName
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    if (tokens.some((tok) => lowered.includes(tok))) {
      return "Password must not contain your name.";
    }
  }
  return undefined;
}

export function extractFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiRequestError) || !error.details) {
    return {};
  }
  const map: Record<string, string> = {};
  for (const item of error.details) {
    if (item.field && !map[item.field]) {
      map[item.field] = item.message;
    }
  }
  return map;
}

export function sanitizeReturnPath(candidate: unknown): string {
  if (typeof candidate !== "string") {
    return "/dashboard";
  }
  if (!candidate.startsWith("/") || candidate.startsWith("//")) {
    return "/dashboard";
  }
  return candidate;
}
