import { Bell, CheckCheck, ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  formatRelativeTime,
  getNotificationMeta,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationFilter,
  type NotificationItem,
} from "@/features/notifications";
import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { EmptyState, InlineAlert, Spinner } from "@/shared/components/ui/Feedback";
import { Tabs } from "@/shared/components/ui/Navigation";
import { AppLayout } from "@/shared/layouts/AppLayout";
import { cn } from "@/shared/lib/cn";

const PAGE_SIZE = 20;

export function NotificationsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listNotifications({ filter, page, page_size: PAGE_SIZE });
      setItems(res.items);
      setTotal(res.total);
      setUnreadCount(res.unread_count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleFilterChange = (next: string) => {
    setFilter(next === "unread" ? "unread" : "all");
    setPage(1);
  };

  const handleOpenItem = async (item: NotificationItem) => {
    if (!item.read_at) {
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        filter === "unread"
          ? prev.filter((n) => n.id !== item.id)
          : prev.map((n) => (n.id === item.id ? { ...n, read_at: nowIso } : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        await markNotificationRead(item.id);
      } catch {
        toast.error("Could not mark notification as read.");
      }
    }
    if (item.link) {
      navigate(item.link);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      toast.success("All notifications marked as read.");
      await loadNotifications();
    } catch {
      toast.error("Could not mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const renderList = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-14">
          <Spinner size="lg" label="Loading notifications" />
        </div>
      );
    }
    if (error) {
      return <InlineAlert tone="danger" title="Could not load notifications" description={error} />;
    }
    if (items.length === 0) {
      return (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title={filter === "unread" ? "No unread notifications" : "No notifications yet"}
          description={
            filter === "unread"
              ? "You are all caught up on applications, mentions, and reminders."
              : "Updates from your applications, invitations, and project workspaces will appear here."
          }
        />
      );
    }

    return (
      <div className="space-y-4">
        <div className="overflow-hidden rounded-[22px] border border-border bg-surface divide-y divide-border/70">
          {items.map((item) => {
            const { icon: Icon, badgeTone } = getNotificationMeta(item.type);
            const unread = item.read_at === null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void handleOpenItem(item)}
                className={cn(
                  "flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted/70",
                  unread ? "bg-surface" : "bg-surface/40 opacity-85",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                    unread
                      ? "bg-accent-soft text-accent-text"
                      : "bg-surface-muted text-text-secondary",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <p
                        className={cn(
                          "truncate text-sm text-text-primary",
                          unread ? "font-semibold" : "font-medium",
                        )}
                      >
                        {item.title}
                      </p>
                      <Badge tone={badgeTone}>{item.category}</Badge>
                    </div>
                    <span className="shrink-0 text-xs text-text-muted">
                      {formatRelativeTime(item.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.body}</p>
                </div>
                {unread ? (
                  <span
                    aria-label="Unread"
                    className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent-text dark:bg-accent"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        {totalPages > 1 ? (
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-text-muted">
              Page {page} of {totalPages} ({total} total)
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <AppLayout
      title="Notifications"
      description="Stay on top of applications, invitations, mentions, and reminders."
      unreadCount={unreadCount}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={markingAll || unreadCount === 0}
            onClick={() => void handleMarkAllRead()}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark all read
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link to="/settings/notifications">
              <Settings className="h-4 w-4" aria-hidden="true" />
              Preferences
            </Link>
          </Button>
        </div>
      }
    >
      <Tabs
        value={filter}
        onValueChange={handleFilterChange}
        tabs={[
          {
            id: "all",
            label: "All",
            content: renderList(),
          },
          {
            id: "unread",
            label: `Unread (${unreadCount})`,
            content: renderList(),
          },
        ]}
      />
    </AppLayout>
  );
}

export default NotificationsPage;
