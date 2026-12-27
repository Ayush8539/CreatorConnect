import { AlertCircle, CheckCircle2, Info, Loader2, RefreshCw, X } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/shared/components/ui/Button";
import { cn } from "@/shared/lib/cn";

type AlertTone = "info" | "success" | "warning" | "danger";

interface InlineAlertProps {
  tone?: AlertTone;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

const ALERT_STYLES: Record<AlertTone, string> = {
  info: "border-status-info-border bg-status-info-bg text-status-info",
  success: "border-status-success-border bg-status-success-bg text-status-success",
  warning: "border-status-warning-border bg-status-warning-bg text-status-warning",
  danger: "border-status-danger-border bg-status-danger-bg text-status-danger",
};

export function InlineAlert({
  tone = "info",
  title,
  description,
  action,
  className,
}: InlineAlertProps) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertCircle;
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cn(
        "flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm",
        ALERT_STYLES[tone],
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">{title}</p>
          {description ? <p className="mt-0.5 text-xs opacity-90">{description}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

interface BannerProps {
  tone?: AlertTone;
  message: string;
  action?: ReactNode;
  onDismiss?: () => void;
}

export function Banner({ tone = "warning", message, action, onDismiss }: BannerProps) {
  return (
    <div
      role="region"
      aria-label="Announcement banner"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 text-xs font-medium sm:px-6",
        ALERT_STYLES[tone],
      )}
    >
      <span>{message}</span>
      <div className="flex items-center gap-2">
        {action}
        {onDismiss ? (
          <button
            type="button"
            aria-label="Dismiss banner"
            onClick={onDismiss}
            className="rounded p-1 hover:bg-black/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

interface ProgressBarProps {
  value: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = false,
  className,
}: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  return (
    <div className={cn("space-y-1.5", className)}>
      {label || showValue ? (
        <div className="flex items-center justify-between text-xs">
          {label ? <span className="font-medium text-text-secondary">{label}</span> : <span />}
          {showValue ? (
            <span className="font-mono tabular-nums text-text-muted">{pct}%</span>
          ) : null}
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-label={label ?? "Progress"}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className="h-full rounded-full bg-accent transition-[transform] duration-300 ease-out"
          style={{ width: "100%", transform: `translateX(-${100 - pct}%)` }}
        />
      </div>
    </div>
  );
}

export function Spinner({
  size = "md",
  label = "Loading",
}: {
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const dim = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-7 w-7" : "h-5 w-5";
  return (
    <span
      role="status"
      aria-label={label}
      className="inline-flex items-center gap-2 text-text-muted"
    >
      <Loader2 className={cn("animate-spin", dim)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-window border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
      {icon ? (
        <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface text-text-secondary">
          {icon}
        </span>
      ) : null}
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-text-secondary">{description}</p>
      {actionLabel && onAction ? (
        <Button type="button" size="sm" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Something couldn't be loaded",
  description,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-window border border-status-danger-border bg-status-danger-bg/40 px-6 py-10 text-center"
    >
      <AlertCircle className="mb-2.5 h-6 w-6 text-status-danger" aria-hidden="true" />
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p>
      {onRetry ? (
        <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}
