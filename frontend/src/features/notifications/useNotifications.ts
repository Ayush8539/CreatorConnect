import { useCallback, useEffect, useState } from "react";

import { useAuthStore } from "@/features/auth";

import { getUnreadCount, listNotifications } from "./notificationsApi";
import type { NotificationItem } from "./types";

const POLL_INTERVAL_MS = 45_000;

export function useNotificationPolling() {
  const status = useAuthStore((s) => s.status);
  const enabled = status === "authenticated";

  const [unreadCount, setUnreadCount] = useState(0);
  const [recentItems, setRecentItems] = useState<NotificationItem[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);

  const refreshUnread = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await getUnreadCount();
      setUnreadCount(res.unread_count);
    } catch {
      // Ignore transient network or 401 responses during background polling.
    }
  }, [enabled]);

  const refreshRecent = useCallback(async () => {
    if (!enabled) return;
    setLoadingRecent(true);
    try {
      const res = await listNotifications({ filter: "all", page: 1, page_size: 6 });
      setRecentItems(res.items);
      setUnreadCount(res.unread_count);
    } catch {
      // Ignore errors cleanly in popover; full inbox surfaces them.
    } finally {
      setLoadingRecent(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setUnreadCount(0);
      setRecentItems([]);
      return;
    }

    void refreshUnread();

    const intervalId = window.setInterval(() => {
      void refreshUnread();
    }, POLL_INTERVAL_MS);

    const handleFocus = () => {
      void refreshUnread();
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
    };
  }, [enabled, refreshUnread]);

  return {
    enabled,
    unreadCount,
    setUnreadCount,
    recentItems,
    setRecentItems,
    loadingRecent,
    refreshUnread,
    refreshRecent,
  };
}
