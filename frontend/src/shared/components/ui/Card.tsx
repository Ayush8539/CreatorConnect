import { ArrowUpRight, Bookmark, Clock, MapPin, MessageSquare } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router-dom";

import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip, StatusPill, type SemanticStatus } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { resolveCoverImage } from "@/shared/components/ui/coverImage";
import { cn } from "@/shared/lib/cn";

export function Card({
  className,
  interactive = false,
  spotlight = false,
  onClick,
  onMouseMove,
  children,
}: {
  className?: string;
  interactive?: boolean;
  spotlight?: boolean;
  onClick?: () => void;
  onMouseMove?: (e: MouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  return (
    <div
      onClick={onClick}
      onMouseMove={onMouseMove}
      className={cn(
        "rounded-2xl border border-border bg-surface p-4 shadow-card transition-[transform,border-color,box-shadow] duration-200 ease-out",
        spotlight
          ? "cc-spotlight-card"
          : interactive && "hover:-translate-y-0.5 hover:border-border-strong hover:shadow-popover",
        onClick && "cursor-pointer",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ProjectCover({
  title,
  category,
  className,
}: {
  title: string;
  category?: string;
  className?: string;
}) {
  const imageSrc = resolveCoverImage(category, title);
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-border bg-surface-muted",
        className,
      )}
    >
      <img
        src={imageSrc}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent"
      />
    </div>
  );
}

export interface ProjectCardProps {
  title: string;
  summary: string;
  category: string;
  status: SemanticStatus;
  skills: string[];
  openRolesCount: number;
  ownerName: string;
  ownerAvatarUrl?: string | null;
  coverImageUrl?: string | null;
  weeklyHours?: number | null;
  isRemote?: boolean;
  layout?: "grid" | "list";
  postedAt: string;
  matchedCount?: number | null;
  bookmarked?: boolean;
  onBookmarkToggle?: () => void;
  onOpen?: () => void;
  footerAction?: ReactNode;
}

export function ProjectCard({
  title,
  summary,
  category,
  status,
  skills,
  openRolesCount,
  ownerName,
  ownerAvatarUrl,
  coverImageUrl,
  weeklyHours,
  isRemote,
  layout = "grid",
  postedAt,
  matchedCount,
  bookmarked = false,
  onBookmarkToggle,
  onOpen,
  footerAction,
}: ProjectCardProps) {
  const visibleSkills = skills.slice(0, 4);
  const extraCount = Math.max(0, skills.length - visibleSkills.length);

  const handleSpotlightMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
  };

  return (
    <Card
      interactive
      spotlight
      onClick={onOpen}
      onMouseMove={handleSpotlightMove}
      className={cn(
        "group flex justify-between gap-3",
        layout === "list" ? "flex-col md:flex-row md:items-center" : "flex-col overflow-hidden p-0",
      )}
    >
      {layout === "grid" ? (
        <div className="px-3 pt-3">
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-muted">
            <img
              src={coverImageUrl || resolveCoverImage(category, title)}
              alt={coverImageUrl ? `${title} cover` : ""}
              aria-hidden={!coverImageUrl || undefined}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.07]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/5 to-transparent opacity-55 transition-opacity duration-300 group-hover:opacity-90"
            />
            <div aria-hidden="true" className="cc-card-sheen" />
            <div className="absolute left-2.5 top-2.5 z-10 transition-transform duration-300 group-hover:-translate-y-0.5">
              <StatusPill status={status} />
            </div>
            {onBookmarkToggle ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onBookmarkToggle();
                }}
                aria-label={bookmarked ? `Remove bookmark for ${title}` : `Bookmark ${title}`}
                aria-pressed={bookmarked}
                className={cn(
                  "absolute right-2.5 top-2.5 z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,color,border-color] duration-200 hover:scale-110 active:scale-95",
                  bookmarked
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-border-strong bg-surface text-text-secondary hover:text-text-primary",
                )}
              >
                <Bookmark
                  className={cn("h-3.5 w-3.5", bookmarked && "fill-current")}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            {onOpen ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2.5 right-2.5 z-10 inline-flex translate-y-2 items-center gap-1 rounded-full border border-border-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-primary opacity-0 shadow-popover transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0 group-hover:opacity-100"
              >
                View
                <ArrowUpRight className="h-3 w-3 text-accent-text transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={cn("relative z-10 space-y-2.5", layout === "list" ? "flex-1" : "px-4 pt-1")}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-text-muted">
            {layout === "list" ? <StatusPill status={status} /> : null}
            <span className="truncate">{category}</span>
            {typeof isRemote === "boolean" ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{isRemote ? "Remote" : "On-site"}</span>
              </>
            ) : null}
          </div>
          {layout === "list" && onBookmarkToggle ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBookmarkToggle();
              }}
              aria-label={bookmarked ? `Remove bookmark for ${title}` : `Bookmark ${title}`}
              aria-pressed={bookmarked}
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors",
                bookmarked
                  ? "border-accent-text/40 bg-accent-soft text-accent-text"
                  : "border-border bg-surface text-text-muted hover:text-text-primary",
              )}
            >
              <Bookmark
                className={cn("h-3.5 w-3.5", bookmarked && "fill-current")}
                aria-hidden="true"
              />
            </button>
          ) : null}
        </div>

        <div>
          <h3 className="line-clamp-1 text-[15px] font-semibold tracking-tight text-text-primary group-hover:text-accent-text">
            {onOpen ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen();
                }}
                className="text-left focus-visible:outline-none"
              >
                {title}
              </button>
            ) : (
              title
            )}
          </h3>
          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-text-secondary">
            {summary}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {visibleSkills.map((s) => (
            <SkillChip key={s} name={s} />
          ))}
          {extraCount > 0 ? <Badge tone="outline">+{extraCount}</Badge> : null}
        </div>
      </div>

      <div
        className={cn(
          "relative z-10 space-y-2",
          layout === "list"
            ? "shrink-0 border-t border-border pt-3 md:w-64 md:border-l md:border-t-0 md:pl-5 md:pt-0"
            : "border-t border-border px-4 py-3",
        )}
      >
        {typeof matchedCount === "number" && matchedCount > 0 ? (
          <p className="font-mono text-[11px] font-medium text-accent-text">
            {matchedCount === 1
              ? "Matches 1 of your skills"
              : `Matches ${matchedCount} of your skills`}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
          <span className="flex items-center gap-2 truncate">
            <Avatar name={ownerName} src={ownerAvatarUrl} size="xs" />
            <span className="truncate font-medium text-text-secondary">{ownerName}</span>
          </span>
          <span className="shrink-0 font-mono">
            {openRolesCount} open · {postedAt}
          </span>
        </div>
        {typeof weeklyHours === "number" || footerAction ? (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-text-muted">
            {typeof weeklyHours === "number" ? (
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {weeklyHours} hrs/wk
              </span>
            ) : (
              <span />
            )}
            {footerAction ? <div onClick={(e) => e.stopPropagation()}>{footerAction}</div> : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function PersonCard({
  name,
  headline,
  location,
  availabilityHours,
  skills,
  avatarUrl,
  profileTo,
  onInvite,
}: {
  name: string;
  headline: string;
  location: string;
  availabilityHours: number;
  skills: string[];
  avatarUrl?: string | null;
  profileTo?: string;
  onInvite?: () => void;
}) {
  const headerContent = (
    <div className="flex items-start gap-3">
      <Avatar name={name} src={avatarUrl} size="md" />
      <div className="min-w-0">
        <h3 className="truncate text-base font-semibold text-text-primary">{name}</h3>
        <p className="line-clamp-2 text-sm text-text-secondary">{headline}</p>
      </div>
    </div>
  );

  const handlePersonMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
  };

  return (
    <Card
      interactive
      spotlight
      onMouseMove={handlePersonMove}
      className="flex flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        {profileTo ? (
          <Link
            to={profileTo}
            className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text hover:opacity-90"
          >
            {headerContent}
          </Link>
        ) : (
          headerContent
        )}
        <div className="flex flex-wrap gap-1.5">
          {skills.slice(0, 4).map((skill) => (
            <SkillChip key={skill} name={skill} />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-text-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" aria-hidden="true" />
            {location}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {availabilityHours}h/wk
          </span>
        </div>
        <div className="flex items-center gap-2">
          {profileTo && !onInvite ? (
            <Link to={profileTo} className="text-xs font-medium text-accent-text hover:underline">
              Profile
            </Link>
          ) : null}
          {onInvite ? (
            <Button type="button" size="sm" variant="secondary" onClick={onInvite}>
              Invite
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function ApplicationCard({
  applicantName,
  headline,
  roleTitle,
  status,
  matchedSkills,
  appliedAt,
  message,
  onAccept,
  onReject,
}: {
  applicantName: string;
  headline: string;
  roleTitle: string;
  status: SemanticStatus;
  matchedSkills: string[];
  appliedAt: string;
  message: string;
  onAccept?: () => void;
  onReject?: () => void;
}) {
  return (
    <Card
      spotlight
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
        e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
      }}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar name={applicantName} size="md" />
          <div>
            <h3 className="text-sm font-semibold text-text-primary">{applicantName}</h3>
            <p className="text-xs text-text-secondary">{headline}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="outline">{roleTitle}</Badge>
          <StatusPill status={status} />
        </div>
      </div>

      <p className="text-sm leading-relaxed text-text-secondary">{message}</p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {matchedSkills.map((s) => (
            <SkillChip key={s} name={s} matched />
          ))}
          <span className="ml-1 font-mono text-xs text-text-muted">{appliedAt}</span>
        </div>
        {status === "pending" && (onAccept || onReject) ? (
          <div className="flex items-center gap-2">
            {onReject ? (
              <Button type="button" size="sm" variant="outline" onClick={onReject}>
                Reject
              </Button>
            ) : null}
            {onAccept ? (
              <Button type="button" size="sm" variant="primary" onClick={onAccept}>
                Accept
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function TaskCard({
  title,
  priority,
  assigneeName,
  assigneeAvatarUrl,
  dueDate,
  overdue = false,
  milestone,
  commentCount = 0,
  actions,
  onOpen,
  draggable = false,
  onDragStart,
}: {
  title: string;
  priority: "low" | "medium" | "high" | "urgent";
  assigneeName?: string;
  assigneeAvatarUrl?: string | null;
  dueDate?: string;
  overdue?: boolean;
  milestone?: string;
  commentCount?: number;
  actions?: ReactNode;
  onOpen?: () => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
}) {
  const priorityTone =
    priority === "urgent"
      ? "danger"
      : priority === "high"
        ? "warning"
        : priority === "medium"
          ? "info"
          : "neutral";

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      className={cn(
        "rounded-lg border border-border bg-surface p-3.5 shadow-card transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-border-strong",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Badge tone={priorityTone} className="font-mono uppercase">
          {priority}
        </Badge>
        {actions}
      </div>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="mt-2.5 block w-full text-left text-sm font-medium text-text-primary hover:text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
        >
          {title}
        </button>
      ) : (
        <p className="mt-2.5 text-sm font-medium text-text-primary">{title}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          {milestone ? <Badge tone="outline">{milestone}</Badge> : null}
          {dueDate ? (
            <span
              className={cn(
                "font-mono",
                overdue ? "font-medium text-status-danger" : "text-text-muted",
              )}
            >
              {dueDate}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-text-muted">
          {commentCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono">
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              {commentCount}
            </span>
          ) : null}
          {assigneeName ? <Avatar name={assigneeName} src={assigneeAvatarUrl} size="xs" /> : null}
        </div>
      </div>
    </div>
  );
}
