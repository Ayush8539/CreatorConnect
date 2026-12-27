import { Clock, ExternalLink, FolderKanban, Pencil, Plus, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useAuthStore, VerificationBanner } from "@/features/auth";
import {
  fetchMyProjects,
  type MyProjectsResponse,
  type ProjectBriefCard,
} from "@/features/projects";
import { StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { resolveCoverImage } from "@/shared/components/ui/coverImage";
import { EmptyState, ErrorState } from "@/shared/components/ui/Feedback";
import { Tabs } from "@/shared/components/ui/Navigation";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";

function ProjectWorkspaceRow({ item, isOwner }: { item: ProjectBriefCard; isOwner: boolean }) {
  const coverSrc = item.cover_image_url ?? resolveCoverImage(item.category, item.title);

  return (
    <article className="cc-saas-card flex flex-col gap-5 rounded-[22px] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center">
        <Link
          to={`/projects/${item.slug}`}
          className="block h-36 w-full shrink-0 overflow-hidden rounded-xl bg-surface-muted ring-1 ring-border sm:h-24 sm:w-36"
        >
          <img
            src={coverSrc}
            alt={item.title}
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
          />
        </Link>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/projects/${item.slug}`}
              className="truncate text-base font-semibold tracking-tight text-text-primary hover:text-accent-text"
            >
              {item.title}
            </Link>
            <StatusPill status={item.status} />
          </div>

          <p className="line-clamp-2 max-w-2xl text-sm text-text-secondary">{item.summary}</p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-text-muted">
            <span>{item.category}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{item.stage}</span>
            <span aria-hidden="true">·</span>
            <span>
              {item.open_roles_count}/{item.total_roles_count} roles open
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {item.weekly_commitment_hours ? `${item.weekly_commitment_hours} hrs/wk` : "Flexible"}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/projects/${item.slug}`}>
            View
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
        {isOwner ? (
          <>
            {item.status !== "completed" ? (
              <Button asChild variant="secondary" size="sm">
                <Link to={`/projects/${item.id}/edit`}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Link>
              </Button>
            ) : null}
            <Button asChild size="sm">
              <Link to={`/projects/${item.id}/manage`}>Manage</Link>
            </Button>
          </>
        ) : (
          <Button asChild variant="secondary" size="sm">
            <Link to={`/workspace/${item.id}`}>Open workspace</Link>
          </Button>
        )}
      </div>
    </article>
  );
}

export function MyProjectsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<MyProjectsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMyProjects();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  return (
    <AppLayout
      title="My Projects"
      description="Manage drafts, active launches, and teams you collaborate with."
      userLabel={user ? `@${user.profile.username}` : "Account"}
      unreadCount={0}
      banner={<VerificationBanner />}
      primaryAction={
        <Button asChild size="sm">
          <Link to="/projects/new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New project
          </Link>
        </Button>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-[22px]" />
          <Skeleton className="h-32 w-full rounded-[22px]" />
        </div>
      ) : error || !data ? (
        <ErrorState
          title="Could not load projects"
          description={error ?? "Unable to fetch your projects."}
          onRetry={() => void loadProjects()}
        />
      ) : (
        <Tabs
          tabs={[
            {
              id: "owned",
              label: `Owned (${data.owned.length})`,
              content:
                data.owned.length === 0 ? (
                  <EmptyState
                    icon={<FolderKanban className="h-5 w-5" />}
                    title="No projects started yet"
                    description="Create a project draft with open roles to attract teammates."
                    actionLabel="Create project"
                    onAction={() => navigate("/projects/new")}
                  />
                ) : (
                  <div className="space-y-3.5">
                    {data.owned.map((item) => (
                      <ProjectWorkspaceRow key={item.id} item={item} isOwner />
                    ))}
                  </div>
                ),
            },
            {
              id: "joined",
              label: `Joined Teams (${data.joined.length})`,
              content:
                data.joined.length === 0 ? (
                  <EmptyState
                    icon={<Users className="h-5 w-5" />}
                    title="Not part of any external team yet"
                    description="Accepted team collaborations will appear here with direct workspace links."
                  />
                ) : (
                  <div className="space-y-3.5">
                    {data.joined.map((item) => (
                      <ProjectWorkspaceRow key={item.id} item={item} isOwner={false} />
                    ))}
                  </div>
                ),
            },
          ]}
        />
      )}
    </AppLayout>
  );
}

export default MyProjectsPage;
