import { apiRequest } from "@/shared/lib/api";

import type {
  MarkAllReadResponse,
  NotificationFilter,
  NotificationItem,
  NotificationListResponse,
  NotificationPreferencesResponse,
  NotificationPreferenceUpdate,
  UnreadCountResponse,
} from "./types";

export function listNotifications(params?: {
  filter?: NotificationFilter;
  page?: number;
  page_size?: number;
}): Promise<NotificationListResponse> {
  const qs = new URLSearchParams();
  if (params?.filter) qs.set("filter", params.filter);
  if (params?.page) qs.set("page", String(params.page));
  if (params?.page_size) qs.set("page_size", String(params.page_size));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<NotificationListResponse>(`/notifications${suffix}`);
}

export function getUnreadCount(): Promise<UnreadCountResponse> {
  return apiRequest<UnreadCountResponse>("/notifications/unread-count");
}

export function markNotificationRead(notificationId: string): Promise<NotificationItem> {
  return apiRequest<NotificationItem>(`/notifications/${notificationId}/read`, {
    method: "POST",
  });
}

export function markAllNotificationsRead(): Promise<MarkAllReadResponse> {
  return apiRequest<MarkAllReadResponse>("/notifications/read-all", {
    method: "POST",
  });
}

export function getNotificationPreferences(): Promise<NotificationPreferencesResponse> {
  return apiRequest<NotificationPreferencesResponse>("/notifications/preferences");
}

export function updateNotificationPreferences(
  preferences: NotificationPreferenceUpdate[],
): Promise<NotificationPreferencesResponse> {
  return apiRequest<NotificationPreferencesResponse>("/notifications/preferences", {
    method: "PUT",
    body: JSON.stringify({ preferences }),
  });
}
