import { ArrowRight, BellRing, Check, Lock, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Badge, SkillChip } from "@/shared/components/ui/Badge";
import { Accordion } from "@/shared/components/ui/DataDisplay";
import { cn } from "@/shared/lib/cn";

/* ============================================================================
   Unique Platform Differentiators + Interactive Before/After Switcher
   ============================================================================ */

const COMPARE_ROWS = {
  before: [
    "Scattered DMs across WhatsApp, Discord, and Google Forms",
    "Weekly hours aren't agreed on, so people drop out early",
    "Too many applicants accepted for a single open role",
    "No record of what you actually built after a project ends",
  ],
  after: [
    "One private workspace per team for tasks, milestones, and threads",
    "Hours, project stage, and required skills listed before you apply",
    "Role slots lock automatically when an applicant is accepted",
    "Finished roles and teammate reviews show up on your profile",
  ],
} as const;

const UNIQUE_PILLARS = [
  {
    Icon: ShieldCheck,
    stat: "0%",
    statLabel: "overbooking",
    title: "Locked role slots",
    description:
      "Accepting two applicants at the same time can never fill a role past its slot count.",
  },
  {
    Icon: Sparkles,
    stat: "100%",
    statLabel: "transparent",
    title: "Plain skill matching",
    description:
      "No black-box feed. Every card shows which required skills overlap between you and the role.",
  },
  {
    Icon: Lock,
    stat: "404",
    statLabel: "for non-members",
    title: "Private team workspaces",
    description:
      "Non-members get a 404. Tasks, specs, and discussions stay visible only to the accepted team.",
  },
  {
    Icon: BellRing,
    stat: "Live",
    statLabel: "in-app + email",
    title: "Notifications that matter",
    description:
      "Get in-app and email alerts for applications, invites, assigned tasks, and @mentions.",
  },
];

function WhyDifferentSection() {
  const [mode, setMode] = useState<"after" | "before">("after");

  return (
    <section
      id="why-different"
      aria-labelledby="why-different-heading"
      className="relative px-4 py-20 sm:px-6"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-xl space-y-2.5">
            <span className="inline-flex rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-accent-text shadow-card">
              Why CreatorConnect stands out
            </span>
            <h2
              id="why-different-heading"
              className="text-3xl font-normal leading-[1.08] tracking-[-0.03em] text-text-primary sm:text-4xl"
            >
              What changes when projects run{" "}
              <span className="font-medium text-accent-text">in one place.</span>
            </h2>
          </div>

          {/* Interactive Before vs After toggle */}
          <div
            role="group"
            aria-label="Compare workflow"
            className="inline-flex rounded-full border border-border bg-surface p-1 shadow-card"
          >
            {(
              [
                { id: "before", label: "Group chats & sheets" },
                { id: "after", label: "CreatorConnect" },
              ] as const
            ).map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(opt.id)}
                  className={cn(
                    "relative rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
                    active ? "text-bg" : "text-text-secondary hover:text-text-primary",
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="compare-mode-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-text-primary"
                    />
                  ) : null}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live animated comparison panel */}
        <AnimatePresence mode="wait">
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "grid gap-3 rounded-3xl border p-5 sm:grid-cols-2 sm:p-6",
              mode === "after"
                ? "border-accent-text/30 bg-surface shadow-card"
                : "border-border bg-surface-muted/50",
            )}
          >
            {COMPARE_ROWS[mode].map((line) => (
              <div
                key={line}
                className="flex items-start gap-3 rounded-2xl border border-border/70 bg-bg/70 p-4"
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                    mode === "after"
                      ? "bg-accent-soft text-accent-text"
                      : "bg-surface-muted text-text-muted",
                  )}
                >
                  {mode === "after" ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <p className="text-sm leading-snug text-text-primary">{line}</p>
              </div>
            ))}
          </motion.div>
        </AnimatePresence>

        {/* 4 Unique technical & product highlights */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {UNIQUE_PILLARS.map(({ Icon, stat, statLabel, title, description }) => (
            <div
              key={title}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
                e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
              }}
              className="cc-spotlight-card flex flex-col justify-between gap-5 rounded-3xl border border-border bg-surface p-6 shadow-card"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="text-right">
                  <p className="text-lg font-semibold tabular-nums text-text-primary">{stat}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-text-muted">
                    {statLabel}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-text-primary">{title}</h3>
                <p className="text-sm leading-relaxed text-text-secondary">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
   Architectural Metric Ribbon (Count-Up Stats Strip)
   ============================================================================ */

function CountUpStat({
  label,
  target,
  suffix = "",
}: {
  label: string;
  target: number;
  suffix?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [display, setDisplay] = useState(target);
  const animatedOnce = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || animatedOnce.current) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(target);
      animatedOnce.current = true;
      return;
    }

    if (typeof IntersectionObserver === "undefined") {
      setDisplay(target);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || animatedOnce.current) return;
        animatedOnce.current = true;
        const duration = 900;
        const start = performance.now();
        const step = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          setDisplay(Math.round(eased * target));
          if (progress < 1) {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
        observer.disconnect();
      },
      { threshold: 0.35 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [target]);

  return (
    <div ref={ref} className="space-y-1 px-6 py-6 text-center sm:text-left">
      <p className="text-4xl font-normal tracking-tight tabular-nums text-text-primary sm:text-5xl">
        {display}
        {suffix}
      </p>
      <p className="text-xs font-medium uppercase tracking-wider text-text-muted">{label}</p>
    </div>
  );
}

function StatsStrip() {
  return (
    <section
      aria-label="Platform capabilities summary"
      className="border-y border-border bg-surface/60"
    >
      <div className="mx-auto grid max-w-6xl divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <CountUpStat label="Shared skill catalog" target={60} suffix="+" />
        <CountUpStat label="Workspace modules" target={6} />
        <CountUpStat label="Overbooked role slots" target={0} />
      </div>
    </section>
  );
}

/* ============================================================================
   Roles-you-can-fill Tabs
   ============================================================================ */

const DISCIPLINE_TABS = [
  {
    id: "engineering",
    label: "Engineering",
    roles: [
      {
        title: "Frontend Engineer",
        skills: ["React", "TypeScript", "Tailwind CSS"],
        slots: "1–2 slots",
      },
      { title: "Backend Engineer", skills: ["FastAPI", "PostgreSQL", "Alembic"], slots: "1 slot" },
    ],
  },
  {
    id: "design",
    label: "Design",
    roles: [
      {
        title: "Product Designer",
        skills: ["Figma", "Design Systems", "Prototyping"],
        slots: "1 slot",
      },
      {
        title: "Brand & Motion Designer",
        skills: ["Illustration", "CSS Motion", "Typography"],
        slots: "1 slot",
      },
    ],
  },
  {
    id: "product",
    label: "Product",
    roles: [
      { title: "Product Coordinator", skills: ["User Stories", "Roadmaps", "QA"], slots: "1 slot" },
      {
        title: "User Researcher",
        skills: ["Interviews", "Usability Testing", "Synthesis"],
        slots: "1 slot",
      },
    ],
  },
  {
    id: "data",
    label: "Data",
    roles: [
      { title: "Data Analyst", skills: ["Python", "SQL", "Visualization"], slots: "1 slot" },
      { title: "ML Contributor", skills: ["Evaluation", "Jupyter", "APIs"], slots: "1 slot" },
    ],
  },
];

function RolesTabsSection() {
  const [activeTab, setActiveTab] = useState("engineering");
  const current = DISCIPLINE_TABS.find((t) => t.id === activeTab) ?? DISCIPLINE_TABS[0]!;

  return (
    <section
      id="roles"
      aria-labelledby="roles-heading"
      className="mx-auto max-w-6xl px-4 py-20 sm:px-6"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Open roles
          </p>
          <h2 id="roles-heading" className="mt-2 text-3xl font-normal tracking-[-0.03em]">
            Roles people post for
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          Every role lists slots &amp; required skills
        </span>
      </div>

      <div className="rounded-[28px] border border-border bg-surface p-6 sm:p-8 shadow-card">
        <div
          role="tablist"
          aria-label="Project role disciplines"
          className="flex gap-2 overflow-x-auto border-b border-border pb-px"
        >
          {DISCIPLINE_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors",
                  active ? "text-text-primary" : "text-text-muted hover:text-text-primary",
                )}
              >
                {tab.label}
                {active ? (
                  <motion.span
                    layoutId="roles-underline"
                    className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent-text"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="mt-6 grid gap-5 md:grid-cols-2"
          >
            {current.roles.map((role) => (
              <div
                key={role.title}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
                  e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
                }}
                className="cc-spotlight-card space-y-4 rounded-[20px] border border-border bg-bg/50 p-6 shadow-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-text-primary">{role.title}</h3>
                  <Badge tone="outline">{role.slots}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {role.skills.map((s) => (
                    <SkillChip key={s} name={s} required />
                  ))}
                </div>
              </div>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

const FAQ_ITEMS = [
  {
    id: "free",
    question: "Is CreatorConnect free to use?",
    answer:
      "Yes. Creating a profile, posting projects, applying to roles, and using team workspaces are all free.",
  },
  {
    id: "ai",
    question: "How are skill matches calculated?",
    answer:
      "By comparing the skills on your profile against each role's required skills. There is no hidden ranking algorithm.",
  },
  {
    id: "privacy",
    question: "Who can access a project workspace?",
    answer:
      "Only the project owner and accepted team members. Anyone else gets a 404 when opening workspace pages.",
  },
];

export function LandingShowpieces() {
  return (
    <MotionConfig reducedMotion="user">
      <WhyDifferentSection />
      <StatsStrip />
      <RolesTabsSection />

      {/* FAQ */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="mx-auto max-w-3xl px-4 pb-20 sm:px-6"
      >
        <div className="mb-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">FAQ</p>
          <h2 id="faq-heading" className="mt-2 text-3xl font-normal tracking-[-0.03em]">
            Common questions
          </h2>
        </div>
        <Accordion items={FAQ_ITEMS} />
      </section>

      {/* Final CTA with warm faceted echo */}
      <section
        id="invite"
        aria-labelledby="invite-heading"
        className="mx-auto max-w-5xl px-4 pb-24 sm:px-6"
      >
        <div
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
            e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
          }}
          className="cc-facet-banner cc-spotlight-card relative overflow-hidden rounded-[28px] border border-border/70 p-8 text-[#141414] shadow-halo sm:p-12 dark:text-[#f6f3ee]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <g fill="none" stroke="rgba(255, 255, 255, 0.78)" strokeWidth="0.32">
              <line x1="58" y1="0" x2="48" y2="40" />
              <line x1="53" y1="22" x2="100" y2="10" />
              <line x1="78" y1="0" x2="88" y2="40" />
            </g>
          </svg>
          <div className="relative z-10 flex flex-col items-start justify-between gap-8 sm:flex-row sm:items-center">
            <div className="max-w-lg space-y-2.5">
              <p className="inline-flex rounded-md border border-[#141414]/25 bg-white/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#141414] dark:border-white/30 dark:bg-black/25 dark:text-[#f6f3ee]">
                Start free
              </p>
              <h2
                id="invite-heading"
                className="text-3xl font-normal tracking-[-0.03em] sm:text-4xl"
              >
                Have a project you need help with?
              </h2>
              <p className="text-sm text-[#3d352c] dark:text-[#e5ded3]">
                Post what you&apos;re building, list the roles you need, and start working with
                people who want to join.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link
                to="/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#141414] px-5 text-sm font-medium text-[#faf9f6] shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#2b2927] dark:bg-[#f6f3ee] dark:text-[#141414]"
              >
                Get started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/projects"
                className="inline-flex h-11 items-center rounded-xl border border-[#141414]/25 bg-white/50 px-5 text-sm font-medium text-[#141414] backdrop-blur-sm transition-colors hover:bg-white/80 dark:border-white/30 dark:bg-black/25 dark:text-[#f6f3ee]"
              >
                Browse projects
              </Link>
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}

export default LandingShowpieces;
