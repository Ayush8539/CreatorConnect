import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

export type BadgeTone =
  "neutral" | "lime" | "outline" | "success" | "warning" | "danger" | "info" | "violet";

const BADGE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-border bg-surface-muted text-text-secondary",
  lime: "border-transparent bg-accent text-accent-fg",
  outline: "border-border bg-transparent text-text-primary",
  success: "border-status-success-border bg-status-success-bg text-status-success",
  warning: "border-status-warning-border bg-status-warning-bg text-status-warning",
  danger: "border-status-danger-border bg-status-danger-bg text-status-danger",
  info: "border-status-info-border bg-status-info-bg text-status-info",
  violet: "border-status-violet-border bg-status-violet-bg text-status-violet",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        BADGE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export type SemanticStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "withdrawn"
  | "declined"
  | "cancelled"
  | "expired"
  | "draft"
  | "open"
  | "in_progress"
  | "completed"
  | "archived";

const STATUS_META: Record<SemanticStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "warning" },
  accepted: { label: "Accepted", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  declined: { label: "Declined", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "outline" },
  draft: { label: "Draft", tone: "neutral" },
  open: { label: "Open", tone: "success" },
  in_progress: { label: "In progress", tone: "info" },
  completed: { label: "Completed", tone: "violet" },
  archived: { label: "Archived", tone: "outline" },
};

export function StatusPill({ status, className }: { status: SemanticStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} className={cn("font-mono", className)}>
      {meta.label}
    </Badge>
  );
}

export function SkillChip({
  name,
  proficiency,
  matched = false,
  required = false,
  className,
}: {
  name: string;
  proficiency?: 1 | 2 | 3 | 4 | 5;
  matched?: boolean;
  required?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-label={proficiency ? `${name}, proficiency ${proficiency} of 5` : name}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
        matched
          ? "border-accent-text/40 bg-accent-soft text-accent-text"
          : "border-border bg-surface text-text-primary",
        className,
      )}
    >
      {matched ? <Check className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
      <span>{name}</span>
      {required ? <span className="font-mono text-[10px] text-text-muted">REQ</span> : null}
      {proficiency ? (
        <span className="flex items-center gap-0.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((dot) => (
            <span
              key={dot}
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                dot <= proficiency ? "bg-accent-text" : "bg-border",
              )}
            />
          ))}
        </span>
      ) : null}
    </span>
  );
}
