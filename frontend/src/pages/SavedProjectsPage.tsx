import { Bookmark, Compass, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAuthStore, VerificationBanner } from "@/features/auth";
import {
  bookmarkProject,
  fetchSavedProjects,
  formatRelativePostedTime,
  toggleBookmarkedInList,
  unbookmarkProject,
  type ProjectSearchCard,
} from "@/features/projects";
import { Button } from "@/shared/components/ui/Button";
import { ProjectCard } from "@/shared/components/ui/Card";
import { Pagination } from "@/shared/components/ui/DataDisplay";
import { EmptyState, ErrorState } from "@/shared/components/ui/Feedback";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";

const PAGE_SIZE = 12;

export function SavedProjectsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [items, setItems] = useState<ProjectSearchCard[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSaved = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSavedProjects(page, PAGE_SIZE);
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved projects.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const handleToggleBookmark = async (card: ProjectSearchCard) => {
    const previous = items;
    if (card.is_bookmarked) {
      setItems((prev) => prev.filter((item) => item.id !== card.id));
      setTotal((prev) => Math.max(0, prev - 1));
      try {
        await unbookmarkProject(card.id);
        toast.info(`Removed "${card.title}" from saved projects.`);
      } catch (err) {
        setItems(previous);
        setTotal((prev) => prev + 1);
        toast.error(err instanceof Error ? err.message : "Could not remove bookmark.");
      }
    } else {
      setItems((prev) => toggleBookmarkedInList(prev, card.id, true));
      try {
        await bookmarkProject(card.id);
      } catch (err) {
        setItems(previous);
        toast.error(err instanceof Error ? err.message : "Could not save bookmark.");
      }
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <AppLayout
      title="Saved Projects"
      description={
        total > 0
          ? `${total} bookmarked ${total === 1 ? "project" : "projects"} in your private shortlist.`
          : "Keep a private shortlist of projects you want to revisit."
      }
      userLabel={user ? `@${user.profile.username}` : "Account"}
      unreadCount={0}
      banner={<VerificationBanner />}
      primaryAction={
        <div className="flex flex-wrap gap-2">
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
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : error ? (
        <ErrorState
          title="Could not load bookmarks"
          description={error}
          onRetry={() => void loadSaved()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-5 w-5" />}
          title="No saved projects yet"
          description="Bookmark projects while exploring to keep them handy here."
          actionLabel="Explore marketplace"
          onAction={() => navigate("/projects")}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((card) => (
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
                onBookmarkToggle={() => void handleToggleBookmark(card)}
                onOpen={() => navigate(`/projects/${card.slug}`)}
              />
            ))}
          </div>

          {totalPages > 1 ? (
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}
    </AppLayout>
  );
}

export default SavedProjectsPage;
