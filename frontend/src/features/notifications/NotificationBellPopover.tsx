import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/Button";
import { Spinner } from "@/shared/components/ui/Feedback";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/Overlays";
import { cn } from "@/shared/lib/cn";

import { formatRelativeTime, getNotificationMeta } from "./notificationMeta";
import { markAllNotificationsRead, markNotificationRead } from "./notificationsApi";
import type { NotificationItem } from "./types";
import { useNotificationPolling } from "./useNotifications";

interface NotificationBellPopoverProps {
  fallbackUnreadCount?: number;
}

export function NotificationBellPopover({ fallbackUnreadCount = 0 }: NotificationBellPopoverProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const {
    enabled,
    unreadCount,
    setUnreadCount,
    recentItems,
    setRecentItems,
    loadingRecent,
    refreshRecent,
  } = useNotificationPolling();

  const displayedCount = enabled ? unreadCount : fallbackUnreadCount;

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen && enabled) {
      void refreshRecent();
    }
  };

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.read_at) {
      const nowIso = new Date().toISOString();
      setRecentItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read_at: nowIso } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        await markNotificationRead(item.id);
      } catch {
        toast.error("Could not mark notification as read.");
      }
    }
    setOpen(false);
    if (item.link) {
      navigate(item.link);
    } else {
      navigate("/notifications");
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      const nowIso = new Date().toISOString();
      setRecentItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? nowIso })));
      setUnreadCount(0);
      toast.success("All notifications marked as read.");
    } catch {
      toast.error("Could not mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Notifications (${displayedCount} unread)`}
          title={`Notifications (${displayedCount} unread)`}
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-text-secondary transition-colors hover:border-border-strong hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {displayedCount > 0 ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-1 -top-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-bold leading-4 text-accent-fg"
            >
              {displayedCount > 99 ? "99+" : displayedCount}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[360px] p-0" align="end">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Notifications</h2>
            <p className="text-xs text-text-muted">
              {displayedCount > 0 ? `${displayedCount} unread` : "All caught up"}
            </p>
          </div>
          {enabled && displayedCount > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Mark all read
            </Button>
          ) : null}
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {!enabled ? (
            <p className="px-3 py-6 text-center text-xs text-text-muted">
              Sign in to view your notifications.
            </p>
          ) : loadingRecent && recentItems.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <Spinner label="Loading notifications" />
            </div>
          ) : recentItems.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-text-muted">
              No notifications yet. Activity on your projects and teams will appear here.
            </p>
          ) : (
            <ul className="space-y-1">
              {recentItems.map((item) => {
                const { icon: Icon } = getNotificationMeta(item.type);
                const unread = item.read_at === null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void handleItemClick(item)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-surface-muted",
                        unread ? "bg-surface" : "opacity-80",
                      )}
                    >
                      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-primary">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={cn(
                              "truncate text-xs text-text-primary",
                              unread ? "font-semibold" : "font-medium",
                            )}
                          >
                            {item.title}
                          </p>
                          <span className="shrink-0 font-mono text-[10px] text-text-muted">
                            {formatRelativeTime(item.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-text-secondary">
                          {item.body}
                        </p>
                      </div>
                      {unread ? (
                        <span
                          aria-label="Unread"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {enabled ? (
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="font-medium text-accent-text hover:underline"
            >
              View all notifications
            </Link>
            <Link
              to="/settings/notifications"
              onClick={() => setOpen(false)}
              className="text-text-muted hover:text-text-primary"
            >
              Preferences
            </Link>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
