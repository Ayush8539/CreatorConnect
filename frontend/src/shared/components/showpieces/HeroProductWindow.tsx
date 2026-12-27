import { Check, ExternalLink, FolderKanban, LayoutGrid, Sparkles, Users } from "lucide-react";
import { useState } from "react";

import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip } from "@/shared/components/ui/Badge";
import { cn } from "@/shared/lib/cn";

interface HeroApplicant {
  id: string;
  name: string;
  handle: string;
  role: string;
  availability: string;
  experience: string;
  portfolioCount: number;
  matchPct: number;
  matched: string[];
  missing: string[];
  note: string;
}

const HERO_APPLICANTS: HeroApplicant[] = [
  {
    id: "aarav",
    name: "Aarav Verma",
    handle: "@aarav-dev",
    role: "Frontend Engineer",
    availability: "14 hrs/wk · Remote",
    experience: "Intermediate",
    portfolioCount: 3,
    matchPct: 92,
    matched: ["React", "TypeScript", "Tailwind CSS"],
    missing: ["Playwright"],
    note: "Shipped two student web apps; ready to own the Kanban board and filter bar.",
  },
  {
    id: "meera",
    name: "Meera Patel",
    handle: "@meera-ui",
    role: "Product Designer",
    availability: "12 hrs/wk · Remote",
    experience: "Advanced",
    portfolioCount: 5,
    matchPct: 100,
    matched: ["Figma", "Design Systems", "WCAG AA"],
    missing: [],
    note: "Specializes in UI systems, component states, and responsive mobile flows.",
  },
  {
    id: "kabir",
    name: "Kabir Gill",
    handle: "@kabir-api",
    role: "Backend Engineer",
    availability: "16 hrs/wk · Hybrid",
    experience: "Intermediate",
    portfolioCount: 2,
    matchPct: 88,
    matched: ["FastAPI", "PostgreSQL", "Alembic"],
    missing: ["Redis"],
    note: "Built row-locked booking endpoints and full-text search indexes in Postgres.",
  },
];

export function HeroProductWindow({
  selectedId,
  onSelectId,
  inertLayer = false,
}: {
  selectedId?: string;
  onSelectId?: (id: string) => void;
  inertLayer?: boolean;
}) {
  const [internalId, setInternalId] = useState("aarav");
  const activeId = selectedId ?? internalId;
  const setActiveId = onSelectId ?? setInternalId;
  const active = HERO_APPLICANTS.find((a) => a.id === activeId) ?? HERO_APPLICANTS[0]!;

  return (
    <div className="mx-auto max-w-5xl overflow-hidden rounded-window border border-border bg-surface text-left shadow-[0_24px_60px_-20px_rgba(17,19,14,0.14)] ring-8 ring-black/[0.03] dark:ring-white/[0.03]">
      {/* Product Window Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/45 px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          </div>
          <span className="font-mono text-xs text-text-secondary">
            Campus Pantry · <span className="text-text-muted">team-assembly</span>
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="hidden items-center gap-1.5 font-mono text-[11px] text-accent-text sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-text" aria-hidden="true" />
            Recruiting open
          </span>
          <Badge tone="lime" className="font-mono">
            3 to review
          </Badge>
        </div>
      </div>

      {/* Product App Shell: Mini Sidebar + Queue + Inspector */}
      <div className="grid divide-y divide-border md:grid-cols-12 md:divide-x md:divide-y-0">
        {/* Mini App Rail */}
        <div className="hidden flex-col justify-between bg-surface-muted/25 p-3 md:col-span-2 md:flex">
          <div className="space-y-1 text-xs">
            {[
              { label: "Overview", icon: <LayoutGrid className="h-3.5 w-3.5" />, active: false },
              { label: "Applicants", icon: <Users className="h-3.5 w-3.5" />, active: true },
              { label: "Kanban", icon: <FolderKanban className="h-3.5 w-3.5" />, active: false },
            ].map((nav) => (
              <div
                key={nav.label}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium",
                  nav.active
                    ? "bg-surface text-text-primary shadow-card border border-border"
                    : "text-text-muted",
                )}
              >
                {nav.icon}
                <span>{nav.label}</span>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-border bg-surface p-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-text-muted">
              Slots filled
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-text-primary">2 / 4</p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
              <div className="h-full w-1/2 rounded-full bg-accent" />
            </div>
          </div>
        </div>

        {/* Applicant Queue */}
        <div className="space-y-1.5 p-3.5 md:col-span-4">
          <div className="flex items-center justify-between px-2 pb-1">
            <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
              Applicant Queue
            </p>
            <span className="font-mono text-[10px] text-text-muted">Click to inspect</span>
          </div>
          {HERO_APPLICANTS.map((applicant) => {
            const isSelected = applicant.id === active.id;
            return (
              <button
                key={applicant.id}
                type="button"
                tabIndex={inertLayer ? -1 : undefined}
                onClick={() => setActiveId(applicant.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all duration-150",
                  isSelected
                    ? "border-border-strong bg-surface-muted/70 text-text-primary shadow-card"
                    : "border-transparent text-text-secondary hover:bg-surface-muted/40",
                )}
              >
                <Avatar name={applicant.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text-primary">{applicant.name}</p>
                  <p className="truncate font-mono text-[11px] text-text-muted">{applicant.role}</p>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-[11px] font-medium",
                    isSelected ? "bg-accent text-accent-fg" : "bg-surface-muted text-accent-text",
                  )}
                >
                  {applicant.matchPct}%
                </span>
              </button>
            );
          })}
        </div>

        {/* Skill Match + Profile Facts Inspector */}
        <div className="flex flex-col justify-between gap-4 p-5 md:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <Avatar name={active.name} size="md" />
              <div>
                <p className="text-sm font-semibold text-text-primary">{active.name}</p>
                <p className="font-mono text-xs text-text-muted">
                  {active.handle} · {active.availability}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted/60 px-2.5 py-1 font-mono text-[11px] text-text-primary">
              <Sparkles className="h-3 w-3 text-accent-text" aria-hidden="true" />
              {active.experience}
            </span>
          </div>

          <div className="space-y-1.5 rounded-xl border border-border bg-bg p-3.5 font-mono text-xs">
            <p className="text-text-primary">
              <span className="font-semibold text-accent-text">MATCH:</span>{" "}
              {active.matched.join(" · ")}
            </p>
            <p className="text-text-muted">
              <span className="font-semibold">GAP:</span>{" "}
              {active.missing.length > 0 ? active.missing.join(", ") : "None (100% required fit)"}
            </p>
          </div>

          <p className="text-sm leading-relaxed text-text-secondary">&ldquo;{active.note}&rdquo;</p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap gap-1.5">
              {active.matched.map((skill) => (
                <SkillChip key={skill} name={skill} matched />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-xs text-accent-text">
                {active.portfolioCount} links
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-fg">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Ready
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
