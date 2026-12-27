import { Bell, MoreHorizontal, Search, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/DropdownMenu";
import { ProgressBar } from "@/shared/components/ui/Feedback";
import { Textarea } from "@/shared/components/ui/Inputs";
import { SafeMarkdown } from "@/shared/components/ui/SafeMarkdown";
import { cn } from "@/shared/lib/cn";

export function NotificationListItem({
  title,
  body,
  timeAgo,
  unread = false,
  onClick,
}: {
  title: string;
  body: string;
  timeAgo: string;
  unread?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg border border-border p-3.5 text-left transition-colors hover:bg-surface-muted",
        unread ? "bg-surface" : "bg-surface/60",
      )}
    >
      <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-primary">
        <Bell className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium text-text-primary">{title}</p>
          <span className="shrink-0 font-mono text-[11px] text-text-muted">{timeAgo}</span>
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-text-secondary">{body}</p>
      </div>
      {unread ? (
        <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" />
      ) : null}
    </button>
  );
}

export interface CommentItem {
  id: string;
  author: string;
  timestamp: string;
  body: string;
}

export function CommentThread({
  comments,
  onSubmit,
}: {
  comments: CommentItem[];
  onSubmit?: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {comments.map((comment) => (
          <div
            key={comment.id}
            className="flex gap-3 rounded-lg border border-border bg-surface p-3.5"
          >
            <Avatar name={comment.author} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-text-primary">{comment.author}</span>
                <time className="font-mono text-[11px] text-text-muted">{comment.timestamp}</time>
              </div>
              <p className="mt-1 text-sm text-text-secondary">{comment.body}</p>
            </div>
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          onSubmit?.(draft.trim());
          setDraft("");
        }}
        className="space-y-2"
      >
        <Textarea
          label="Add a comment"
          placeholder="Share an update or @mention a teammate..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
        />
        <Button type="submit" size="sm" disabled={!draft.trim()}>
          Post comment
        </Button>
      </form>
    </div>
  );
}

export function KanbanColumn({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface-muted/40 p-3.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-sm font-semibold text-text-primary">{title}</span>
        <span className="rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-xs tabular-nums text-text-muted">
          {count}
        </span>
      </div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

export function KanbanMoveMenu({
  columns,
  currentColumn,
  onMove,
}: {
  columns: { id: string; label: string }[];
  currentColumn: string;
  onMove: (columnId: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Move task to column"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text-primary"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {columns
          .filter((c) => c.id !== currentColumn)
          .map((c) => (
            <DropdownMenuItem key={c.id} onSelect={() => onMove(c.id)}>
              Move to {c.label}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function RoleCard({
  title,
  description,
  filled,
  slots,
  requiredSkills,
  niceToHaveSkills = [],
  onApply,
}: {
  title: string;
  description: string;
  filled: number;
  slots: number;
  requiredSkills: string[];
  niceToHaveSkills?: string[];
  onApply?: () => void;
}) {
  const isFull = filled >= slots;
  return (
    <div className="space-y-4 rounded-[20px] border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-text-primary">{title}</h3>
          <p className="mt-1 text-sm text-text-secondary">{description}</p>
        </div>
        <Badge tone={isFull ? "neutral" : "lime"} className="font-mono">
          {filled} of {slots} filled
        </Badge>
      </div>
      <ProgressBar value={filled} max={slots} />
      <div className="flex flex-wrap gap-1.5">
        {requiredSkills.map((s) => (
          <SkillChip key={s} name={s} required />
        ))}
        {niceToHaveSkills.map((s) => (
          <SkillChip key={s} name={s} />
        ))}
      </div>
      {onApply ? (
        <Button type="button" size="sm" disabled={isFull} onClick={onApply}>
          {isFull ? "Role filled" : "Apply for role"}
        </Button>
      ) : null}
    </div>
  );
}

export interface ActiveFilterChip {
  id: string;
  label: string;
}

export function FilterBar({
  search,
  onSearchChange,
  activeFilters,
  onRemoveFilter,
  onClearAll,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  activeFilters: ActiveFilterChip[];
  onRemoveFilter: (id: string) => void;
  onClearAll: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search projects, roles, or skills..."
          aria-label="Search projects"
          className="flex h-11 w-full rounded-full border border-border bg-surface pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-text"
        />
      </div>
      {activeFilters.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilters.map((chip) => (
            <span
              key={chip.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-text-primary"
            >
              {chip.label}
              <button
                type="button"
                aria-label={`Remove ${chip.label} filter`}
                onClick={() => onRemoveFilter(chip.id)}
                className="rounded-full p-0.5 text-text-muted hover:text-text-primary"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={onClearAll}
            className="font-mono text-xs text-accent-text hover:underline"
          >
            Clear all
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function MarkdownEditor({
  label = "Description",
  value,
  onChange,
  maxLength = 8000,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
}) {
  const [mode, setMode] = useState<"write" | "preview">("write");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-text-primary">{label}</span>
        <div
          role="tablist"
          aria-label="Editor mode"
          className="inline-flex rounded-full border border-border bg-surface p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            onClick={() => setMode("write")}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              mode === "write" ? "bg-surface-muted text-text-primary" : "text-text-muted",
            )}
          >
            Write
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "preview"}
            onClick={() => setMode("preview")}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              mode === "preview" ? "bg-surface-muted text-text-primary" : "text-text-muted",
            )}
          >
            Preview
          </button>
        </div>
      </div>

      {mode === "write" ? (
        <Textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          placeholder="Describe project goals, milestones, and expectations..."
        />
      ) : (
        <div className="min-h-[104px] rounded-md border border-border bg-surface p-3.5 text-sm text-text-secondary">
          {value.trim() ? (
            <SafeMarkdown content={value} />
          ) : (
            <p className="text-text-muted">Nothing to preview yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
