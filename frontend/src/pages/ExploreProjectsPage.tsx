import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { useAuthStore } from "@/features/auth";
import {
  searchSkillsCatalog,
  type ExperienceLevel,
  type SkillCatalogItem,
} from "@/features/profile";
import {
  bookmarkProject,
  buildDiscoveryUrlParams,
  fetchProjectFacets,
  formatRelativePostedTime,
  logSuggestionClick,
  parseDiscoverySearchParams,
  PROJECT_CATEGORIES,
  PROJECT_STAGE_OPTIONS,
  searchProjects,
  toggleBookmarkedInList,
  unbookmarkProject,
  type PostedWithinWindow,
  type ProjectFacetsResponse,
  type ProjectSearchCard,
  type ProjectSearchParams,
  type ProjectSort,
  type ProjectStage,
} from "@/features/projects";
import { Button } from "@/shared/components/ui/Button";
import { ProjectCard } from "@/shared/components/ui/Card";
import { ProjectShowcaseSlider } from "@/shared/components/ui/ProjectShowcaseSlider";
import { type ActiveFilterChip } from "@/shared/components/ui/Composites";
import { Pagination } from "@/shared/components/ui/DataDisplay";
import { Drawer } from "@/shared/components/ui/Drawer";
import { EmptyState, ErrorState } from "@/shared/components/ui/Feedback";
import { SliderField, SwitchField } from "@/shared/components/ui/Inputs";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { SkillTagInput, type SkillOption } from "@/shared/components/ui/SkillTagInput";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";
import { cn } from "@/shared/lib/cn";

const PAGE_SIZE = 12;

export function ExploreProjectsPage() {
  const navigate = useNavigate();
  const authStatus = useAuthStore((s) => s.status);
  const isAuthenticated = authStatus === "authenticated";

  const [searchParams, setSearchParams] = useSearchParams();
  const urlState = useMemo(() => parseDiscoverySearchParams(searchParams), [searchParams]);

  const [queryInput, setQueryInput] = useState(urlState.q ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showAllProjects, setShowAllProjects] = useState(false);

  const [catalog, setCatalog] = useState<SkillCatalogItem[]>([]);
  const [facets, setFacets] = useState<ProjectFacetsResponse | null>(null);
  const [items, setItems] = useState<ProjectSearchCard[]>([]);
  const [total, setTotal] = useState(0);
  const [appliedSort, setAppliedSort] = useState<string>("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setQueryInput(urlState.q ?? "");
  }, [urlState.q]);

  const updateUrlParams = useCallback(
    (patch: Partial<ProjectSearchParams>, resetPage = true) => {
      const merged: ProjectSearchParams = {
        ...urlState,
        ...patch,
        page: resetPage ? 1 : (patch.page ?? urlState.page ?? 1),
      };
      setSearchParams(buildDiscoveryUrlParams(merged), { replace: false });
    },
    [urlState, setSearchParams],
  );

  useEffect(() => {
    const trimmedInput = queryInput.trim();
    const currentUrlQ = (urlState.q ?? "").trim();
    if (trimmedInput === currentUrlQ) return;

    const timer = window.setTimeout(() => {
      updateUrlParams({ q: trimmedInput }, true);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [queryInput, urlState.q, updateUrlParams]);

  useEffect(() => {
    searchSkillsCatalog()
      .then((res) => setCatalog(res.items))
      .catch(() => undefined);
    fetchProjectFacets()
      .then((data) => setFacets(data))
      .catch(() => undefined);
  }, []);

  const loadResults = useCallback(() => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);

    searchProjects(
      {
        ...urlState,
        page_size: PAGE_SIZE,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.items);
        setTotal(res.total);
        setAppliedSort(res.applied_sort);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Could not load projects right now.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
  }, [urlState]);

  useEffect(() => {
    loadResults();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadResults]);

  const skillOptions: SkillOption[] = useMemo(
    () => catalog.map((item) => ({ id: item.slug, name: item.name, category: item.category })),
    [catalog],
  );

  const selectedSkills: SkillOption[] = useMemo(() => {
    const selectedTokens = urlState.skills ?? [];
    return selectedTokens.map((tok) => {
      const match = catalog.find((c) => c.slug.toLowerCase() === tok.toLowerCase() || c.id === tok);
      return match
        ? { id: match.slug, name: match.name, category: match.category }
        : { id: tok, name: tok, category: "other" };
    });
  }, [catalog, urlState.skills]);

  const activeChips: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (urlState.q?.trim()) chips.push({ id: "q", label: `"${urlState.q.trim()}"` });
    for (const sk of selectedSkills) {
      chips.push({ id: `skill:${sk.id}`, label: sk.name });
    }
    if (selectedSkills.length > 1 && urlState.skill_mode === "all") {
      chips.push({ id: "skill_mode", label: "Match all skills" });
    }
    if (urlState.category) chips.push({ id: "category", label: urlState.category });
    if (urlState.stage) chips.push({ id: "stage", label: `${urlState.stage} stage` });
    if (urlState.experience_level) {
      chips.push({ id: "experience_level", label: urlState.experience_level });
    }
    if (urlState.remote === true) chips.push({ id: "remote", label: "Remote" });
    if (urlState.remote === false) chips.push({ id: "remote", label: "On-site" });
    if (typeof urlState.min_hours === "number") {
      chips.push({ id: "min_hours", label: `≥ ${urlState.min_hours}h/wk` });
    }
    if (typeof urlState.max_hours === "number") {
      chips.push({ id: "max_hours", label: `≤ ${urlState.max_hours}h/wk` });
    }
    if (urlState.has_open_roles === false) {
      chips.push({ id: "has_open_roles", label: "Include filled" });
    }
    if (urlState.posted_within) {
      chips.push({ id: "posted_within", label: `Last ${urlState.posted_within}` });
    }
    return chips;
  }, [urlState, selectedSkills]);

  const drawerFilterCount = useMemo(() => {
    let count = selectedSkills.length;
    if (urlState.stage) count += 1;
    if (urlState.experience_level) count += 1;
    if (typeof urlState.remote === "boolean") count += 1;
    if (typeof urlState.min_hours === "number") count += 1;
    if (typeof urlState.max_hours === "number") count += 1;
    if (urlState.has_open_roles === false) count += 1;
    if (urlState.posted_within) count += 1;
    return count;
  }, [urlState, selectedSkills.length]);

  const clearAllFilters = () => {
    setQueryInput("");
    setSearchParams(new URLSearchParams(), { replace: false });
  };

  const removeChip = (chipId: string) => {
    if (chipId === "q") {
      setQueryInput("");
      updateUrlParams({ q: "" });
      return;
    }
    if (chipId.startsWith("skill:")) {
      const target = chipId.slice("skill:".length);
      updateUrlParams({ skills: (urlState.skills ?? []).filter((s) => s !== target) });
      return;
    }
    if (chipId === "skill_mode") updateUrlParams({ skill_mode: "any" });
    if (chipId === "category") updateUrlParams({ category: "" });
    if (chipId === "stage") updateUrlParams({ stage: "" });
    if (chipId === "experience_level") updateUrlParams({ experience_level: "" });
    if (chipId === "remote") updateUrlParams({ remote: undefined });
    if (chipId === "min_hours") updateUrlParams({ min_hours: undefined });
    if (chipId === "max_hours") updateUrlParams({ max_hours: undefined });
    if (chipId === "has_open_roles") updateUrlParams({ has_open_roles: true });
    if (chipId === "posted_within") updateUrlParams({ posted_within: "" });
  };

  const handleBookmarkToggle = async (card: ProjectSearchCard) => {
    if (!isAuthenticated) {
      navigate(`/login?next=${encodeURIComponent(`/projects?${searchParams.toString()}`)}`);
      return;
    }
    const nextState = !card.is_bookmarked;
    setItems((prev) => toggleBookmarkedInList(prev, card.id, nextState));
    try {
      if (nextState) {
        await bookmarkProject(card.id);
        toast.success(`Saved "${card.title}" to bookmarks.`);
      } else {
        await unbookmarkProject(card.id);
        toast.info(`Removed "${card.title}" from bookmarks.`);
      }
    } catch (err) {
      setItems((prev) => toggleBookmarkedInList(prev, card.id, !nextState));
      toast.error(err instanceof Error ? err.message : "Could not update bookmark.");
    }
  };

  const handleOpenProject = (card: ProjectSearchCard) => {
    if (isAuthenticated) {
      void logSuggestionClick(card.id, "discovery").catch(() => undefined);
    }
    navigate(`/projects/${card.slug}`);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activeCategory = urlState.category ?? "";

  const categoryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of facets?.categories ?? []) {
      map.set(entry.value, entry.count);
    }
    return map;
  }, [facets]);

  const filtersForm = (
    <div className="space-y-5">
      <div className="space-y-2">
        <SkillTagInput
          label="Skills"
          catalog={skillOptions}
          selected={selectedSkills}
          maxTags={10}
          placeholder="Filter by skills..."
          onChange={(next) => updateUrlParams({ skills: next.map((s) => s.id) })}
        />
        {selectedSkills.length > 1 ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-text-muted">Match:</span>
            {(["any", "all"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={(urlState.skill_mode ?? "any") === mode}
                onClick={() => updateUrlParams({ skill_mode: mode })}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 font-medium transition-colors",
                  (urlState.skill_mode ?? "any") === mode
                    ? "border-accent bg-accent-soft text-accent-text"
                    : "border-border text-text-secondary hover:bg-surface-muted",
                )}
              >
                {mode === "any" ? "Any of" : "All of"}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="filter-category" className="block text-sm font-medium text-text-primary">
          Category
        </label>
        <select
          id="filter-category"
          aria-label="Filter by category"
          value={activeCategory}
          onChange={(e) => updateUrlParams({ category: e.target.value })}
          className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text"
        >
          <option value="">All categories</option>
          {PROJECT_CATEGORIES.map((cat) => {
            const count = categoryCountMap.get(cat);
            return (
              <option key={cat} value={cat}>
                {count !== undefined ? `${cat} (${count})` : cat}
              </option>
            );
          })}
        </select>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="filter-stage" className="block text-sm font-medium text-text-primary">
          Project stage
        </label>
        <select
          id="filter-stage"
          aria-label="Filter by stage"
          value={urlState.stage ?? ""}
          onChange={(e) => updateUrlParams({ stage: e.target.value as ProjectStage | "" })}
          className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text"
        >
          <option value="">Any stage</option>
          {PROJECT_STAGE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="filter-exp" className="block text-sm font-medium text-text-primary">
          Role experience
        </label>
        <select
          id="filter-exp"
          aria-label="Filter by experience level"
          value={urlState.experience_level ?? ""}
          onChange={(e) =>
            updateUrlParams({ experience_level: e.target.value as ExperienceLevel | "" })
          }
          className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text"
        >
          <option value="">Any level</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-text-primary">Work mode</span>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: "Any", value: undefined },
            { label: "Remote", value: true },
            { label: "On-site", value: false },
          ].map((opt) => {
            const active = urlState.remote === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                aria-pressed={active}
                onClick={() => updateUrlParams({ remote: opt.value })}
                className={cn(
                  "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                  active
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-border bg-surface text-text-secondary hover:bg-surface-muted",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 rounded-xl border border-border bg-surface-muted/40 p-3.5">
        <SliderField
          label="Min weekly hours"
          value={urlState.min_hours ?? 1}
          min={1}
          max={40}
          unit="h+"
          onChange={(val) => updateUrlParams({ min_hours: val > 1 ? val : undefined })}
        />

        <SliderField
          label="Max weekly hours"
          value={urlState.max_hours ?? 60}
          min={1}
          max={60}
          unit="h"
          onChange={(val) => updateUrlParams({ max_hours: val < 60 ? val : undefined })}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="filter-posted" className="block text-sm font-medium text-text-primary">
          Posted within
        </label>
        <select
          id="filter-posted"
          aria-label="Filter by posted timeframe"
          value={urlState.posted_within ?? ""}
          onChange={(e) =>
            updateUrlParams({ posted_within: e.target.value as PostedWithinWindow | "" })
          }
          className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text"
        >
          <option value="">Anytime</option>
          <option value="24h">Last 24 hours</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
        </select>
      </div>

      <SwitchField
        label="Open roles only"
        description="Hide projects where every role is already filled."
        checked={urlState.has_open_roles !== false}
        onCheckedChange={(checked) => updateUrlParams({ has_open_roles: checked })}
      />
    </div>
  );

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
              <line x1="68" y1="0" x2="58" y2="40" />
              <line x1="63" y1="20" x2="100" y2="12" />
              <line x1="84" y1="0" x2="78" y2="40" />
            </g>
          </svg>
          <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <h1 className="text-3xl font-normal tracking-[-0.03em] text-[#141414] sm:text-4xl dark:text-[#f6f3ee]">
                  Explore projects
                </h1>
                <span
                  role="status"
                  aria-label={loading ? "Loading project count" : `${total} projects`}
                  className="inline-flex h-6 items-center rounded-md border border-[#141414]/25 bg-white/50 px-2 font-mono text-[11px] font-medium tabular-nums text-[#141414] backdrop-blur-sm dark:border-white/30 dark:bg-black/25 dark:text-[#f6f3ee]"
                >
                  {loading ? "…" : total}
                </span>
              </div>
              <p className="text-sm text-[#3d352c] dark:text-[#e5ded3]">
                Browse active projects with open roles matching your skills.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAuthenticated ? (
                <>
                  <div className="inline-flex h-9 items-center overflow-hidden rounded-xl border border-[#141414]/20 bg-white/60 backdrop-blur-sm dark:border-white/25 dark:bg-black/25">
                    <Link
                      to="/saved"
                      className="inline-flex h-full items-center gap-1.5 px-3 text-xs font-medium text-[#141414] transition-colors hover:bg-white/80 dark:text-[#f6f3ee] dark:hover:bg-black/40"
                    >
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                      Saved
                    </Link>
                    <span
                      aria-hidden="true"
                      className="h-4 w-px bg-[#141414]/15 dark:bg-white/20"
                    />
                    <Link
                      to="/my-projects"
                      className="inline-flex h-full items-center gap-1.5 px-3 text-xs font-medium text-[#141414] transition-colors hover:bg-white/80 dark:text-[#f6f3ee] dark:hover:bg-black/40"
                    >
                      <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                      My projects
                    </Link>
                  </div>
                  <Button asChild size="sm" className="h-9 rounded-xl px-3.5">
                    <Link to="/projects/new">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      New project
                    </Link>
                  </Button>
                </>
              ) : (
                <Button asChild size="sm" className="h-9 rounded-xl px-3.5">
                  <Link to="/projects/new">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Post a project
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </header>

        <div className="space-y-4">
          <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-1.5 shadow-card transition-[border-color,box-shadow] focus-within:border-accent/55 focus-within:ring-2 focus-within:ring-accent/15 sm:flex-row sm:items-center sm:gap-1.5">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search by project name, role, or skill..."
                aria-label="Search projects"
                className="flex h-9 w-full rounded-xl bg-transparent pl-9 pr-9 text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
              />
              {queryInput ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQueryInput("");
                    updateUrlParams({ q: "" });
                  }}
                  className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text-primary"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />

            <div className="flex items-center justify-between gap-1.5 border-t border-border pt-1.5 sm:shrink-0 sm:border-t-0 sm:pt-0">
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors",
                  drawerFilterCount > 0
                    ? "bg-accent-soft text-accent-text hover:bg-accent-soft/80"
                    : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Filters
                {drawerFilterCount > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-accent-fg">
                    {drawerFilterCount}
                  </span>
                ) : null}
              </button>

              <span aria-hidden="true" className="h-5 w-px bg-border" />

              <div className="relative flex items-center">
                <select
                  aria-label="Sort projects"
                  value={urlState.sort ?? appliedSort}
                  onChange={(e) => updateUrlParams({ sort: e.target.value as ProjectSort })}
                  className="h-9 cursor-pointer appearance-none rounded-xl bg-transparent pl-2.5 pr-7 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus:outline-none"
                >
                  <option value="newest" className="bg-surface text-text-primary">
                    Newest first
                  </option>
                  {urlState.q?.trim() ? (
                    <option value="relevant" className="bg-surface text-text-primary">
                      Most relevant
                    </option>
                  ) : null}
                  <option value="most_bookmarked" className="bg-surface text-text-primary">
                    Most bookmarked
                  </option>
                  {isAuthenticated ? (
                    <option value="best_match" className="bg-surface text-text-primary">
                      Best skill match
                    </option>
                  ) : null}
                  <option value="closing_soon" className="bg-surface text-text-primary">
                    Closing soon
                  </option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-text-muted"
                  aria-hidden="true"
                />
              </div>

              <span aria-hidden="true" className="h-5 w-px bg-border" />

              <div className="inline-flex h-9 items-center rounded-xl bg-surface-muted/70 p-0.5">
                {(
                  [
                    { mode: "grid", label: "Grid view", icon: LayoutGrid },
                    { mode: "list", label: "List view", icon: List },
                  ] as const
                ).map(({ mode, label, icon: Icon }) => {
                  const active = viewMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-label={label}
                      aria-pressed={active}
                      onClick={() => setViewMode(mode)}
                      className={cn(
                        "relative inline-flex h-8 w-8 items-center justify-center rounded-[10px] transition-colors",
                        active ? "text-accent-fg" : "text-text-muted hover:text-text-primary",
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="explore-view-mode"
                          transition={{ type: "spring", stiffness: 440, damping: 32 }}
                          className="absolute inset-0 rounded-[10px] bg-accent shadow-sm"
                        />
                      ) : null}
                      <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter by category"
            className="flex items-center gap-1 overflow-x-auto border-b border-border [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[
              { value: "", label: "All", count: undefined },
              ...PROJECT_CATEGORIES.map((cat) => ({
                value: cat,
                label: cat,
                count: categoryCountMap.get(cat),
              })),
            ].map((pill) => {
              const active = activeCategory === pill.value;
              return (
                <button
                  key={pill.value || "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateUrlParams({ category: pill.value })}
                  className={cn(
                    "relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 pb-2.5 pt-1 text-[13px] transition-colors",
                    active
                      ? "font-semibold text-text-primary"
                      : "font-medium text-text-muted hover:text-text-primary",
                  )}
                >
                  <span>{pill.label}</span>
                  {typeof pill.count === "number" && pill.count > 0 ? (
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums transition-colors",
                        active ? "text-accent-text" : "text-text-muted/70",
                      )}
                    >
                      {pill.count}
                    </span>
                  ) : null}
                  {active ? (
                    <motion.span
                      layoutId="explore-active-category"
                      transition={{ type: "spring", stiffness: 460, damping: 36 }}
                      className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <span
                  key={chip.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-muted/70 px-2.5 py-1 text-xs font-medium text-text-primary"
                >
                  {chip.label}
                  <button
                    type="button"
                    aria-label={`Remove ${chip.label} filter`}
                    onClick={() => removeChip(chip.id)}
                    className="rounded p-0.5 text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-1.5 text-xs font-medium text-accent-text hover:underline"
              >
                Clear all
              </button>
            </div>
          ) : null}
        </div>

        <section aria-label="Project results" className="space-y-6">
          {error ? (
            <ErrorState title="Unable to load projects" description={error} onRetry={loadResults} />
          ) : loading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <SkeletonCard key={idx} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title="No matching projects"
              description="Try loosening a filter, switching skill match from All to Any, or showing filled projects too."
              actionLabel="Reset filters"
              onAction={clearAllFilters}
            />
          ) : (
            <>
              {activeChips.length === 0 && (urlState.page ?? 1) === 1 && items.length >= 3 ? (
                <div className="space-y-6">
                  <ProjectShowcaseSlider
                    heading="Featured projects"
                    items={items.slice(0, 6).map((card) => ({
                      id: card.id,
                      title: card.title,
                      category: card.category,
                      status: card.status,
                      skills: card.skills,
                      openRolesCount: card.open_roles_count,
                      weeklyHours: card.weekly_commitment_hours,
                      isRemote: card.is_remote,
                      coverImageUrl: card.cover_image_url,
                      onOpen: () => handleOpenProject(card),
                    }))}
                  />

                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAllProjects((prev) => !prev)}
                      className="group inline-flex h-11 items-center gap-2 rounded-xl bg-text-primary px-6 text-sm font-medium text-bg shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-popover"
                    >
                      {showAllProjects ? "Hide all projects" : `View all projects (${total})`}
                      <ArrowRight
                        className={cn(
                          "h-4 w-4 transition-transform duration-200",
                          showAllProjects ? "-rotate-90" : "group-hover:translate-x-1",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAllProjects((prev) => !prev)}
                      className="group inline-flex h-11 items-center gap-2 rounded-xl bg-text-primary px-6 text-sm font-medium text-bg shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-popover"
                    >
                      {showAllProjects
                        ? "Hide all projects"
                        : `View all projects (${total})`}
                      <ArrowRight
                        className={cn(
                          "h-4 w-4 transition-transform duration-200",
                          showAllProjects
                            ? "-rotate-90"
                            : "group-hover:translate-x-1",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>
              ) : null}

              {showAllProjects ||
              activeChips.length > 0 ||
              (urlState.page ?? 1) > 1 ||
              viewMode === "list" ||
              items.length < 3 ? (
                <>
                  <div
                    className={cn(
                      "grid gap-5",
                      viewMode === "grid" ? "sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1",
                    )}
                  >
                    {items.map((card, index) => (
                      <motion.div
                        key={`${card.id}-${viewMode}-${activeCategory}`}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.28,
                          delay: Math.min(index * 0.04, 0.28),
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="flex [&>*]:w-full"
                      >
                        <ProjectCard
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
                          layout={viewMode}
                          postedAt={formatRelativePostedTime(card.published_at ?? card.created_at)}
                          matchedCount={card.matched_skills_count}
                          bookmarked={card.is_bookmarked}
                          onBookmarkToggle={() => void handleBookmarkToggle(card)}
                          onOpen={() => handleOpenProject(card)}
                        />
                      </motion.div>
                    ))}
                  </div>

                  {totalPages > 1 ? (
                    <Pagination
                      page={urlState.page ?? 1}
                      totalPages={totalPages}
                      onPageChange={(nextPage) => updateUrlParams({ page: nextPage }, false)}
                    />
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </section>
      </div>

      <Drawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        side="right"
        title="Filters"
        description="Narrow results by skills, stage, work mode, and weekly hours."
      >
        <div className="flex h-full flex-col justify-between gap-6 pb-2">
          {filtersForm}
          <div className="sticky bottom-0 flex gap-2 border-t border-border bg-surface-raised pt-4">
            <Button type="button" variant="secondary" className="flex-1" onClick={clearAllFilters}>
              Reset all
            </Button>
            <Button type="button" className="flex-1" onClick={() => setFiltersOpen(false)}>
              {loading ? "Updating..." : `Show ${total} ${total === 1 ? "project" : "projects"}`}
            </Button>
          </div>
        </div>
      </Drawer>
    </MarketingLayout>
  );
}

export default ExploreProjectsPage;
