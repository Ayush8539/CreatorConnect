import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Compass,
  FileEdit,
  Flame,
  Inbox,
  MailWarning,
  Plus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAuthStore, VerificationBanner } from "@/features/auth";
import {
  bookmarkProject,
  dismissDashboardSuggestion,
  fetchDashboardSummary,
  formatRelativePostedTime,
  logSuggestionClick,
  toggleBookmarkedInList,
  unbookmarkProject,
  type DashboardSummary,
  type ProjectSearchCard,
} from "@/features/projects";
import { Badge, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { ProjectCard } from "@/shared/components/ui/Card";
import { ErrorState } from "@/shared/components/ui/Feedback";
import { Skeleton, SkeletonCard } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";
import { resolveCoverImage } from "@/shared/components/ui/coverImage";

function formatDisplayName(fullName?: string | null): string {
  const cleaned = (fullName ?? "").trim();
  if (!cleaned) return "Creator";
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 2) {
    return cleaned
      .split(/\s+/)
      .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
      .join(" ");
  }
  return cleaned;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDashboardSummary();
      setSummary(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const toggleBookmarkAcrossSections = async (
    card: ProjectSearchCard,
    source: "dashboard" | "trending",
  ) => {
    if (!summary) return;
    const nextState = !card.is_bookmarked;
    const patchCardList = (list: ProjectSearchCard[]) =>
      toggleBookmarkedInList(list, card.id, nextState);

    setSummary((prev) =>
      prev
        ? {
            ...prev,
            suggested_projects:
              nextState && source === "dashboard"
                ? prev.suggested_projects.filter((p) => p.id !== card.id)
                : patchCardList(prev.suggested_projects),
            trending_projects: patchCardList(prev.trending_projects),
            recently_posted: patchCardList(prev.recently_posted),
          }
        : prev,
    );

    try {
      if (nextState) {
        await bookmarkProject(card.id);
        toast.success(`Saved "${card.title}" to bookmarks.`);
      } else {
        await unbookmarkProject(card.id);
        toast.info(`Removed "${card.title}" from bookmarks.`);
      }
    } catch (err) {
      await loadDashboard();
      toast.error(err instanceof Error ? err.message : "Could not update bookmark.");
    }
  };

  const handleOpenCard = (card: ProjectSearchCard, source: "dashboard" | "trending") => {
    void logSuggestionClick(card.id, source).catch(() => undefined);
    navigate(`/projects/${card.slug}`);
  };

  const handleDismissSuggestion = async (card: ProjectSearchCard) => {
    if (!summary) return;
    const prevSuggested = summary.suggested_projects;
    setSummary({
      ...summary,
      suggested_projects: prevSuggested.filter((item) => item.id !== card.id),
    });
    try {
      await dismissDashboardSuggestion(card.id);
      toast.info(`Hidden "${card.title}" from suggestions.`);
    } catch (err) {
      setSummary((cur) => (cur ? { ...cur, suggested_projects: prevSuggested } : cur));
      toast.error(err instanceof Error ? err.message : "Could not dismiss suggestion.");
    }
  };

  const displayName = formatDisplayName(summary?.full_name ?? user?.profile.full_name);
  const completeness = summary?.profile_completeness ?? user?.profile.profile_completeness ?? 0;
  const drafts = summary?.continue_items.drafts ?? [];
  const tasksDue = summary?.continue_items.tasks_due ?? [];
  const pendingApps = summary?.continue_items.pending_applications ?? [];
  const ownerActions = summary?.owner_pending_actions ?? [];
  const totalOwnerWaiting = ownerActions.reduce((acc, item) => acc + item.pending_count, 0);
  const primaryOwnerAction = ownerActions[0] ?? null;

  return (
    <AppLayout
      title={`Welcome, ${displayName}`}
      description="Your drafts, pending replies, and projects matching your skills."
      userLabel={user ? `@${user.profile.username}` : "Account"}
      unreadCount={0}
      banner={<VerificationBanner />}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link to="/projects">
              <Compass className="h-4 w-4" aria-hidden="true" />
              Explore
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/projects/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              New project
            </Link>
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="space-y-6">
          <Skeleton className="h-48 w-full rounded-[24px]" />
          <div className="grid gap-5 md:grid-cols-2">
            <Skeleton className="h-52 w-full rounded-[20px]" />
            <Skeleton className="h-52 w-full rounded-[20px]" />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      ) : error || !summary ? (
        <ErrorState
          title="Could not load dashboard"
          description={error ?? "Unable to load your workspace overview."}
          onRetry={() => void loadDashboard()}
        />
      ) : (
        <div className="space-y-8">
          {/* Primary Focus Action Card */}
          <motion.section
            aria-label="Recommended next action"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="cc-dashboard-focus relative overflow-hidden rounded-[26px] border p-6 sm:p-8"
          >
            {/* Subtle ambient geometric rings */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-accent-text/15"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 right-8 h-56 w-56 rounded-full border border-accent-text/10"
            />

            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-xl space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {completeness < 100
                      ? "Next step for your profile"
                      : primaryOwnerAction
                        ? "Applications waiting for review"
                        : "All caught up"}
                  </span>
                  {!user?.is_verified ? (
                    <Badge tone="warning">
                      <span className="inline-flex items-center gap-1">
                        <MailWarning className="h-3 w-3" aria-hidden="true" />
                        Verify email
                      </span>
                    </Badge>
                  ) : null}
                </div>

                {completeness < 100 ? (
                  <>
                    <h2 className="text-2xl font-semibold tracking-[-0.03em] text-text-primary sm:text-3xl">
                      {summary.completeness_next_steps[0] ?? "Finish your profile"}
                    </h2>
                    <p className="text-sm leading-relaxed text-text-secondary">
                      Adding your skills, weekly hours, and a short bio makes it easier for project
                      owners to review your applications.
                    </p>
                  </>
                ) : primaryOwnerAction ? (
                  <>
                    <h2 className="text-2xl font-semibold tracking-[-0.03em] text-text-primary sm:text-3xl">
                      Review {totalOwnerWaiting} incoming{" "}
                      {totalOwnerWaiting === 1 ? "application" : "applications"}
                    </h2>
                    <p className="text-sm leading-relaxed text-text-secondary">
                      Candidates are waiting for a response on{" "}
                      <span className="font-medium text-text-primary">
                        {primaryOwnerAction.project_title}
                      </span>
                      {ownerActions.length > 1
                        ? ` and ${ownerActions.length - 1} other project${ownerActions.length > 2 ? "s" : ""}.`
                        : "."}
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="text-2xl font-semibold tracking-[-0.03em] text-text-primary sm:text-3xl">
                      Start something new or join an open team
                    </h2>
                    <p className="text-sm leading-relaxed text-text-secondary">
                      Your profile is complete. Post a project scope to recruit teammates, or apply
                      to roles that match your stack.
                    </p>
                  </>
                )}

                {completeness < 100 ? (
                  <div className="max-w-md space-y-1.5 pt-1">
                    <div
                      role="progressbar"
                      aria-label="Profile completeness"
                      aria-valuenow={completeness}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full overflow-hidden rounded-full bg-border/80 dark:bg-white/10"
                    >
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.max(0, completeness))}%` }}
                        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full rounded-full bg-accent-text dark:bg-accent"
                      />
                    </div>
                    <p className="text-xs font-medium text-text-secondary">
                      Profile {completeness}% complete
                    </p>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {completeness < 100 ? (
                  <>
                    <Button asChild size="md">
                      <Link to="/onboarding">
                        Continue setup
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <Button asChild variant="secondary" size="md">
                      <Link to="/settings/profile">Edit skills &amp; bio</Link>
                    </Button>
                  </>
                ) : primaryOwnerAction ? (
                  <Button asChild size="md">
                    <Link to={`/projects/${primaryOwnerAction.project_id}/applications`}>
                      Open applications
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild size="md">
                      <Link to="/projects/new">
                        Start a project
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <Button asChild variant="secondary" size="md">
                      <Link to="/projects">Browse roles</Link>
                    </Button>
                  </>
                )}
              </div>
            </div>
          </motion.section>

          {/* Calm 2-Column SaaS Action Bento */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Needs your response */}
            <section
              aria-label="Needs your response"
              className="cc-saas-card flex flex-col rounded-[22px] p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-text-primary">
                    <Inbox className="h-4 w-4 text-accent-text" aria-hidden="true" />
                    Needs your response
                  </h2>
                  <p className="text-xs text-text-muted">
                    Incoming applications across projects you lead.
                  </p>
                </div>
                {totalOwnerWaiting > 0 ? (
                  <span className="text-xs font-medium text-text-muted">
                    {totalOwnerWaiting} pending
                  </span>
                ) : null}
              </div>

              <div className="mt-5 flex-1">
                {ownerActions.length === 0 ? (
                  <div className="flex h-full flex-col justify-between gap-4 rounded-xl bg-surface-muted/45 p-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-text-primary">
                        No pending owner reviews
                      </p>
                      <p className="text-xs leading-relaxed text-text-secondary">
                        When someone applies to one of your open roles, you can accept or review
                        their profile right from here.
                      </p>
                    </div>
                    <div>
                      <Button asChild variant="secondary" size="sm">
                        <Link to="/projects">Explore projects</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {ownerActions.map((item) => (
                      <li key={item.project_id}>
                        <Link
                          to={`/projects/${item.project_id}/applications`}
                          className="group flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-muted/70"
                        >
                          <span className="truncate text-sm font-medium text-text-primary group-hover:text-accent-text">
                            {item.project_title}
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge tone="warning">{item.pending_count} waiting</Badge>
                            <ArrowUpRight
                              className="h-4 w-4 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-text"
                              aria-hidden="true"
                            />
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Active work: drafts & upcoming tasks */}
            <section
              aria-label="Active work"
              className="cc-saas-card flex flex-col rounded-[22px] p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-text-primary">
                    <FileEdit className="h-4 w-4 text-accent-text" aria-hidden="true" />
                    Active work
                  </h2>
                  <p className="text-xs text-text-muted">
                    Unfinished drafts and tasks due in the next 7 days.
                  </p>
                </div>
                <Link
                  to="/my-projects"
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  All projects
                </Link>
              </div>

              <div className="mt-5 flex-1">
                {drafts.length === 0 && tasksDue.length === 0 ? (
                  <div className="flex h-full flex-col justify-between gap-4 rounded-xl bg-surface-muted/45 p-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-text-primary">
                        Nothing waiting to resume
                      </p>
                      <p className="text-xs leading-relaxed text-text-secondary">
                        Draft a new project idea or pick up a task inside one of your team
                        workspaces.
                      </p>
                    </div>
                    <div>
                      <Button asChild variant="secondary" size="sm">
                        <Link to="/projects/new">Start a project</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {drafts.map((d) => (
                      <li key={d.id}>
                        <Link
                          to={`/projects/${d.id}/edit`}
                          className="group flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-muted/70"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-text-primary group-hover:text-accent-text">
                              {d.title}
                            </p>
                            <p className="text-xs text-text-muted">Draft project</p>
                          </div>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    ))}
                    {tasksDue.map((task) => (
                      <li key={task.id}>
                        <Link
                          to={`/workspace/${task.project_id}/tasks`}
                          className="group flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-muted/70"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-text-primary group-hover:text-accent-text">
                              {task.title}
                            </p>
                            <p className="flex items-center gap-1.5 truncate text-xs text-text-muted">
                              <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {task.project_title}
                              {task.due_date ? ` · Due ${task.due_date}` : ""}
                            </p>
                          </div>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Matches for you */}
            <section
              aria-label="Suggested projects"
              className="cc-saas-card flex flex-col rounded-[22px] p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-text-primary">
                    <Sparkles className="h-4 w-4 text-accent-text" aria-hidden="true" />
                    Matches for you
                  </h2>
                  <p className="text-xs text-text-muted">
                    Open roles ranked by skill overlap with your profile.
                  </p>
                </div>
                <Link
                  to="/projects?sort=best_match"
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  See all
                </Link>
              </div>

              <div className="mt-5 flex-1">
                {summary.suggested_projects.length === 0 ? (
                  <div className="flex h-full flex-col justify-between gap-4 rounded-xl bg-surface-muted/45 p-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-text-primary">
                        No matched suggestions yet
                      </p>
                      <p className="text-xs leading-relaxed text-text-secondary">
                        Add more skills to your profile or browse published projects directly.
                      </p>
                    </div>
                    <div>
                      <Button asChild variant="secondary" size="sm">
                        <Link to="/projects">Browse projects</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {summary.suggested_projects.map((card) => (
                      <li
                        key={card.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <img
                            src={
                              card.cover_image_url ?? resolveCoverImage(card.category, card.title)
                            }
                            alt=""
                            className="h-11 w-14 shrink-0 rounded-lg object-cover ring-1 ring-border"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenCard(card, "dashboard")}
                              className="block truncate text-left text-sm font-medium text-text-primary hover:text-accent-text"
                            >
                              {card.title}
                            </button>
                            <p className="mt-0.5 truncate text-xs text-text-muted">
                              {(card.matched_skills_count ?? 0) > 0
                                ? `Matches ${card.matched_skills_count} of your skills`
                                : card.category}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDismissSuggestion(card)}
                            aria-label={`Dismiss suggestion ${card.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleOpenCard(card, "dashboard")}
                          >
                            View
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* My applications */}
            <section
              aria-label="My applications"
              className="cc-saas-card flex flex-col rounded-[22px] p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-text-primary">
                    <Send className="h-4 w-4 text-accent-text" aria-hidden="true" />
                    My applications
                  </h2>
                  <p className="text-xs text-text-muted">
                    Track roles you have applied to recently.
                  </p>
                </div>
                <Link
                  to="/applications"
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  View all
                </Link>
              </div>

              <div className="mt-5 flex-1">
                {pendingApps.length === 0 ? (
                  <div className="flex h-full flex-col justify-between gap-4 rounded-xl bg-surface-muted/45 p-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-text-primary">
                        No pending applications
                      </p>
                      <p className="text-xs leading-relaxed text-text-secondary">
                        Apply to an open role on any project to track owner feedback right here.
                      </p>
                    </div>
                    <div>
                      <Button asChild variant="secondary" size="sm">
                        <Link to="/projects">Find a role</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {pendingApps.map((app) => (
                      <li key={app.id}>
                        <Link
                          to={`/projects/${app.project_slug}`}
                          className="group flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-muted/70"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-text-primary group-hover:text-accent-text">
                              {app.role_title}
                            </p>
                            <p className="truncate text-xs text-text-muted">{app.project_title}</p>
                          </div>
                          <StatusPill status="pending" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Discovery Shelf: Trending & Recently Posted */}
          <div className="space-y-8 pt-2">
            <section aria-label="Trending projects" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-text-primary">
                  <Flame className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  Trending this week
                </h2>
                <Link
                  to="/projects?sort=most_bookmarked"
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  Explore popular
                </Link>
              </div>

              {summary.trending_projects.length === 0 ? (
                <div className="rounded-[20px] border border-dashed border-border bg-surface/40 px-6 py-8 text-center">
                  <p className="text-sm font-medium text-text-primary">No trending activity yet</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    Check back once teams start collecting bookmarks and applications.
                  </p>
                </div>
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {summary.trending_projects.map((card) => (
                    <ProjectCard
                      key={card.id}
                      title={card.title}
                      summary={card.summary}
                      category={card.category}
                      status={card.status}
                      skills={card.skills}
                      openRolesCount={card.open_roles_count}
                      ownerName={card.owner.full_name}
                      ownerAvatarUrl={card.owner.avatar_url}
                      coverImageUrl={card.cover_image_url}
                      weeklyHours={card.weekly_commitment_hours}
                      isRemote={card.is_remote}
                      postedAt={formatRelativePostedTime(card.published_at ?? card.created_at)}
                      matchedCount={card.matched_skills_count}
                      bookmarked={card.is_bookmarked}
                      onBookmarkToggle={() => void toggleBookmarkAcrossSections(card, "trending")}
                      onOpen={() => handleOpenCard(card, "trending")}
                    />
                  ))}
                </div>
              )}
            </section>

            <section aria-label="Recently posted projects" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                  Recently posted
                </h2>
                <Link
                  to="/projects?sort=newest"
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  All newest
                </Link>
              </div>

              {summary.recently_posted.length === 0 ? (
                <div className="rounded-[20px] border border-dashed border-border bg-surface/40 px-6 py-8 text-center">
                  <p className="text-sm font-medium text-text-primary">
                    No newly published projects
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">
                    Publish a project to recruit collaborators for open roles.
                  </p>
                </div>
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {summary.recently_posted.map((card) => (
                    <ProjectCard
                      key={card.id}
                      title={card.title}
                      summary={card.summary}
                      category={card.category}
                      status={card.status}
                      skills={card.skills}
                      openRolesCount={card.open_roles_count}
                      ownerName={card.owner.full_name}
                      ownerAvatarUrl={card.owner.avatar_url}
                      coverImageUrl={card.cover_image_url}
                      weeklyHours={card.weekly_commitment_hours}
                      isRemote={card.is_remote}
                      postedAt={formatRelativePostedTime(card.published_at ?? card.created_at)}
                      matchedCount={card.matched_skills_count}
                      bookmarked={card.is_bookmarked}
                      onBookmarkToggle={() => void toggleBookmarkAcrossSections(card, "dashboard")}
                      onOpen={() => navigate(`/projects/${card.slug}`)}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default DashboardPage;
