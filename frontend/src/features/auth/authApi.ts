import { apiRequest } from "@/shared/lib/api";

import type {
  AuthUser,
  ChangeEmailPayload,
  ChangePasswordPayload,
  DeleteAccountPayload,
  LoginPayload,
  MessageResponse,
  RegisterPayload,
  ResetPasswordPayload,
  SessionListResponse,
} from "./types";

export function fetchCurrentUser(): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/me", { method: "GET" });
}

export function registerAccount(payload: RegisterPayload): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuthRefresh: true,
  });
}

export function loginAccount(payload: LoginPayload): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuthRefresh: true,
  });
}

export function logoutAccount(): Promise<void> {
  return apiRequest<void>("/auth/logout", {
    method: "POST",
    skipAuthRefresh: true,
  });
}

export function logoutAllSessions(): Promise<void> {
  return apiRequest<void>("/auth/logout-all", {
    method: "POST",
  });
}

export function refreshSession(): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/refresh", {
    method: "POST",
    skipAuthRefresh: true,
  });
}

export function verifyEmail(token: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
    skipAuthRefresh: true,
  });
}

export function resendVerification(): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/resend-verification", {
    method: "POST",
  });
}

export function forgotPassword(email: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
    skipAuthRefresh: true,
  });
}

export function resetPassword(payload: ResetPasswordPayload): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuthRefresh: true,
  });
}

export function changePassword(payload: ChangePasswordPayload): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function changeEmail(payload: ChangeEmailPayload): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/change-email", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listSessions(): Promise<SessionListResponse> {
  return apiRequest<SessionListResponse>("/auth/sessions", {
    method: "GET",
  });
}

export function revokeSession(sessionId: string): Promise<void> {
  return apiRequest<void>(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

export function deleteAccount(payload: DeleteAccountPayload): Promise<MessageResponse> {
  return apiRequest<MessageResponse>("/auth/delete-account", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
