import {
  AtSign,
  Bell,
  CheckCircle2,
  Flag,
  Mail,
  Megaphone,
  Send,
  ShieldAlert,
  UserMinus,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";

export interface NotificationVisualMeta {
  icon: LucideIcon;
  badgeTone: "neutral" | "lime" | "success" | "warning" | "danger" | "info";
}

export function getNotificationMeta(type: string): NotificationVisualMeta {
  if (type.startsWith("security.")) {
    return { icon: ShieldAlert, badgeTone: "danger" };
  }
  if (type === "application.accepted" || type === "project.completed") {
    return { icon: CheckCircle2, badgeTone: "success" };
  }
  if (type === "application.rejected" || type === "application.auto_rejected") {
    return { icon: XCircle, badgeTone: "danger" };
  }
  if (type.startsWith("application.")) {
    return { icon: Send, badgeTone: "info" };
  }
  if (type.startsWith("invitation.")) {
    return { icon: Mail, badgeTone: "lime" };
  }
  if (type === "membership.removed") {
    return { icon: UserMinus, badgeTone: "warning" };
  }
  if (type.startsWith("membership.") || type.startsWith("team.")) {
    return { icon: Users, badgeTone: "info" };
  }
  if (type === "discussion.announcement") {
    return { icon: Megaphone, badgeTone: "lime" };
  }
  if (type === "mention.created" || type === "task.commented" || type === "discussion.replied") {
    return { icon: AtSign, badgeTone: "info" };
  }
  if (type === "milestone.due_soon" || type === "task.due_soon") {
    return { icon: Flag, badgeTone: "warning" };
  }
  return { icon: Bell, badgeTone: "neutral" };
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return "";
  const diffSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSeconds < 60) return "just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(parsed).toLocaleDateString();
}
