export interface AuthUserProfileSummary {
  username: string;
  full_name: string;
  avatar_url: string | null;
  profile_completeness: number;
}

export interface AuthUser {
  id: string;
  email: string;
  role: "member" | "admin" | string;
  is_verified: boolean;
  email_verified_at: string | null;
  deletion_scheduled_at: string | null;
  last_login_at: string | null;
  created_at: string;
  profile: AuthUserProfileSummary;
}

export interface MessageResponse {
  message: string;
}

export interface SessionInfo {
  id: string;
  device: string;
  ip_address: string | null;
  created_at: string;
  last_active_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface SessionListResponse {
  items: SessionInfo[];
  total: number;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ResetPasswordPayload {
  token: string;
  new_password: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface ChangeEmailPayload {
  password: string;
  new_email: string;
}

export interface DeleteAccountPayload {
  password: string;
  cooling_off: boolean;
}
