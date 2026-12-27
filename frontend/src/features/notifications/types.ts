export type NotificationFilter = "all" | "unread";

export type EmailDeliveryMode = "immediate" | "digest" | "none";

export interface NotificationItem {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  total: number;
  unread_count: number;
  page: number;
  page_size: number;
}

export interface UnreadCountResponse {
  unread_count: number;
}

export interface MarkAllReadResponse {
  updated_count: number;
}

export interface NotificationPreferenceItem {
  type: string;
  label: string;
  description: string;
  category: string;
  default_in_app: boolean;
  default_email: boolean;
  email_mode: EmailDeliveryMode;
  in_app: boolean;
  email: boolean;
  email_locked: boolean;
}

export interface NotificationPreferencesResponse {
  items: NotificationPreferenceItem[];
}

export interface NotificationPreferenceUpdate {
  type: string;
  in_app: boolean;
  email: boolean;
}
