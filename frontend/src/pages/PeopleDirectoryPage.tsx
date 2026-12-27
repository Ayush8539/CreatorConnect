import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import { InviteContributorModal, type InviteCandidate } from "@/features/applications";
import { useAuthStore } from "@/features/auth";
import {
  searchPeopleDirectory,
  searchSkillsCatalog,
  type ExperienceLevel,
  type PersonSummary,
  type SkillCatalogItem,
} from "@/features/profile";
import { PersonCard } from "@/shared/components/ui/Card";
import { Pagination } from "@/shared/components/ui/DataDisplay";
import { EmptyState, InlineAlert } from "@/shared/components/ui/Feedback";
import { Input } from "@/shared/components/ui/Inputs";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";

export function PeopleDirectoryPage() {
  const currentUser = useAuthStore((s) => s.user);
  const [query, setQuery] = useState("");
  const [skillFilter, setSkillFilter] = useState("");
  const [experienceFilter, setExperienceFilter] = useState<ExperienceLevel | "">("");
  const [locationFilter, setLocationFilter] = useState("");
  const [minHours, setMinHours] = useState<number>(1);
  const [sort, setSort] = useState<"completeness" | "availability" | "newest">("completeness");
  const [page, setPage] = useState(1);

  const [catalog, setCatalog] = useState<SkillCatalogItem[]>([]);
  const [items, setItems] = useState<PersonSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteTarget, setInviteTarget] = useState<InviteCandidate | null>(null);
  const pageSize = 12;

  useEffect(() => {
    searchSkillsCatalog()
      .then((res) => setCatalog(res.items))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    searchPeopleDirectory({
      q: query.trim() || undefined,
      skill: skillFilter || undefined,
      location: locationFilter.trim() || undefined,
      experience_level: experienceFilter || undefined,
      min_hours: minHours > 1 ? minHours : undefined,
      sort,
      page,
      page_size: pageSize,
    })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load people directory.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [query, skillFilter, experienceFilter, locationFilter, minHours, sort, page]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const clearFilters = () => {
    setQuery("");
    setSkillFilter("");
    setExperienceFilter("");
    setLocationFilter("");
    setMinHours(1);
    setPage(1);
  };

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <header className="cc-facet-banner relative overflow-hidden rounded-[24px] border border-border/70 px-6 py-7 sm:px-8 sm:py-9">
          <svg
            aria-hidden="true"
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <g fill="none" stroke="rgba(255, 255, 255, 0.8)" strokeWidth="0.35">
              <line x1="60" y1="0" x2="74" y2="40" />
              <line x1="67" y1="20" x2="100" y2="28" />
              <line x1="88" y1="0" x2="80" y2="40" />
            </g>
          </svg>
          <div className="relative z-10 space-y-1.5">
            <span className="inline-flex rounded-md border border-[#141414]/25 bg-white/50 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#141414] backdrop-blur-sm dark:border-white/30 dark:bg-black/25 dark:text-[#f6f3ee]">
              People directory
            </span>
            <h1 className="text-3xl font-normal tracking-[-0.03em] text-[#141414] sm:text-4xl dark:text-[#f6f3ee]">
              People open to join projects
            </h1>
            <p className="max-w-2xl text-sm text-[#3d352c] dark:text-[#e5ded3]">
              Filter members by skills, experience level, location, and weekly availability.
            </p>
          </div>
        </header>

        <section
          aria-label="Filter creators"
          className="grid gap-3 rounded-[20px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-text-muted"
              aria-hidden="true"
            />
            <Input
              aria-label="Search creators"
              placeholder="Search name, bio, skill..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>

          <select
            aria-label="Filter by skill"
            value={skillFilter}
            onChange={(e) => {
              setSkillFilter(e.target.value);
              setPage(1);
            }}
            className="h-11 rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
          >
            <option value="">All skills</option>
            {catalog.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by experience level"
            value={experienceFilter}
            onChange={(e) => {
              setExperienceFilter(e.target.value as ExperienceLevel | "");
              setPage(1);
            }}
            className="h-11 rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
          >
            <option value="">Any experience</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>

          <Input
            aria-label="Filter by location"
            placeholder="Location (e.g. Remote, London)"
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value);
              setPage(1);
            }}
          />

          <div className="flex items-center gap-2">
            <select
              aria-label="Sort creators"
              value={sort}
              onChange={(e) =>
                setSort(e.target.value as "completeness" | "availability" | "newest")
              }
              className="h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
            >
              <option value="completeness">Best match / completeness</option>
              <option value="availability">Most hours/week</option>
              <option value="newest">Newest members</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-5">
            <label className="flex items-center gap-3 text-xs text-text-secondary">
              <span>Min availability: {minHours} hrs/wk</span>
              <input
                type="range"
                min={1}
                max={40}
                value={minHours}
                onChange={(e) => {
                  setMinHours(Number(e.target.value));
                  setPage(1);
                }}
              />
            </label>
            <span className="font-mono text-xs text-text-muted">
              {total} {total === 1 ? "creator" : "creators"} available
            </span>
          </div>
        </section>

        {error ? <InlineAlert tone="danger" title={error} /> : null}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No matching collaborators found"
            description="Try clearing a filter or broadening your minimum hours per week."
            actionLabel="Reset filters"
            onAction={clearFilters}
          />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {items.map((person) => {
                const canInvite =
                  currentUser !== null &&
                  currentUser.is_verified &&
                  currentUser.id !== person.user_id;
                return (
                  <PersonCard
                    key={person.user_id}
                    name={person.full_name}
                    headline={person.headline ?? `@${person.username} · ${person.experience_level}`}
                    location={person.location ?? "Remote"}
                    availabilityHours={person.availability_hours_per_week}
                    skills={person.top_skills.map((s) => s.name)}
                    avatarUrl={person.avatar_url}
                    profileTo={`/u/${person.username}`}
                    onInvite={
                      canInvite
                        ? () =>
                            setInviteTarget({
                              userId: person.user_id,
                              fullName: person.full_name,
                              username: person.username,
                              headline: person.headline,
                            })
                        : undefined
                    }
                  />
                );
              })}
            </div>

            {totalPages > 1 ? (
              <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
            ) : null}
          </div>
        )}
      </div>

      <InviteContributorModal
        open={inviteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setInviteTarget(null);
        }}
        candidate={inviteTarget}
      />
    </MarketingLayout>
  );
}

export default PeopleDirectoryPage;
