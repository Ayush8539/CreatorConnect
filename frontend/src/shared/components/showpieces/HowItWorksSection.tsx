import { ArrowUpRight, Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useAuthStore } from "@/features/auth/authStore";
import { cn } from "@/shared/lib/cn";

interface StepRow {
  label: string;
  status: string;
  done: boolean;
}

interface WorkflowStep {
  id: string;
  number: string;
  shortLabel: string;
  cardEyebrow: string;
  percent: number;
  description: string;
  rows: StepRow[];
}

const TOTAL_TICKS = 28;

const STEPS: WorkflowStep[] = [
  {
    id: "profile",
    number: "01",
    shortLabel: "Profile",
    cardEyebrow: "Your profile",
    percent: 25,
    description:
      "Set your skills, weekly hours, and portfolio links once so project owners can see what you can help with.",
    rows: [
      { label: "Skills & tools", status: "Added", done: true },
      { label: "Weekly hours", status: "12 hrs/wk", done: true },
      { label: "Past work links", status: "Optional", done: false },
      { label: "What you want to join", status: "Ready", done: true },
    ],
  },
  {
    id: "match",
    number: "02",
    shortLabel: "Role match",
    cardEyebrow: "Finding a role",
    percent: 60,
    description:
      "Every listing spells out the role, required skills, and expected hours before you apply or send an invite.",
    rows: [
      { label: "Project brief & stage", status: "Listed", done: true },
      { label: "Required skill overlap", status: "Checked", done: true },
      { label: "Matching open roles", status: "3 found", done: true },
      { label: "Time commitment", status: "10 hrs/wk", done: true },
    ],
  },
  {
    id: "team",
    number: "03",
    shortLabel: "Team lock",
    cardEyebrow: "Confirming members",
    percent: 82,
    description:
      "Accepting an applicant locks the role slot automatically and adds them to the project workspace right away.",
    rows: [
      { label: "Applications reviewed", status: "Done", done: true },
      { label: "Frontend & Design slots", status: "Locked", done: true },
      { label: "Member invitations", status: "Accepted", done: true },
      { label: "Workspace access", status: "Enabled", done: true },
    ],
  },
  {
    id: "ship",
    number: "04",
    shortLabel: "Work & wrap up",
    cardEyebrow: "Inside the workspace",
    percent: 100,
    description:
      "Track tasks on a Kanban board, check off milestones, reply in threads, and leave reviews when the project wraps up.",
    rows: [
      { label: "Task board", status: "Active", done: true },
      { label: "Milestones", status: "On track", done: true },
      { label: "Discussion threads", status: "Updated", done: true },
      { label: "Peer reviews", status: "Posted", done: true },
    ],
  },
];

export function HowItWorksSection() {
  const prefersReduced = useReducedMotion();
  const authStatus = useAuthStore((s) => s.status);
  const [activeIndex, setActiveIndex] = useState(0);
  const [cycleKey, setCycleKey] = useState(0);

  useEffect(() => {
    if (prefersReduced) return;
    const timer = window.setInterval(() => {
      setActiveIndex((cur) => (cur + 1) % STEPS.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [prefersReduced, cycleKey]);

  const handleSelectStep = (index: number) => {
    setActiveIndex(index);
    setCycleKey((k) => k + 1);
  };

  const activeStep = STEPS[activeIndex] ?? STEPS[0]!;
  const filledTicks = Math.round((activeStep.percent / 100) * TOTAL_TICKS);

  return (
    <section
      id="how-it-works"
      aria-label="How CreatorConnect works"
      className="relative overflow-hidden bg-transparent px-4 py-24 sm:px-6 sm:py-32"
    >
      {/* Seamless feathered terracotta/amber glow that fades transparently top & bottom */}
      <div aria-hidden="true" className="cc-hiw-aura pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-bg via-bg/50 to-transparent sm:h-36"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-bg via-bg/50 to-transparent sm:h-36"
      />

      <div className="relative z-10 mx-auto max-w-4xl text-center">
        {/* Centered Headline */}
        <h2 className="text-4xl font-normal leading-[1.06] tracking-[-0.035em] text-text-primary sm:text-5xl lg:text-[3.5rem] dark:text-white">
          How a team
          <span className="block font-medium text-accent-text dark:text-white/95">gets built</span>
        </h2>

        {/* Horizontal Connected Pill Stepper */}
        <div
          role="tablist"
          aria-label="Workflow steps"
          className="mt-12 flex flex-wrap items-center justify-center gap-2 sm:flex-nowrap sm:gap-0"
        >
          {STEPS.map((step, index) => {
            const isActive = index === activeIndex;
            const isCompleted = index < activeIndex;
            return (
              <div key={step.id} className="flex items-center">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectStep(index)}
                  className={cn(
                    "group relative inline-flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg sm:text-[13px]",
                    isActive
                      ? "text-[#141414]"
                      : "bg-surface/75 text-text-primary ring-1 ring-border backdrop-blur-md hover:bg-surface dark:bg-white/15 dark:text-white/90 dark:ring-white/20 dark:hover:bg-white/25",
                  )}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="hiw-active-pill"
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-full bg-[#f4a261] shadow-[0_10px_28px_-8px_rgba(20,10,4,0.35)]"
                    />
                  ) : null}
                  <span
                    className={cn(
                      "relative z-10 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums transition-colors",
                      isActive
                        ? "bg-[#141414] text-white"
                        : isCompleted
                          ? "bg-accent-soft text-accent-text dark:bg-white/30 dark:text-white"
                          : "bg-surface-muted text-text-secondary dark:bg-white/20 dark:text-white/90",
                    )}
                  >
                    {step.number}
                  </span>
                  <span className="relative z-10 whitespace-nowrap">{step.shortLabel}</span>
                </button>

                {index < STEPS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="mx-2 hidden w-8 border-t border-dotted border-border-strong sm:inline-block md:w-12 dark:border-white/40"
                  />
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Centered Frosted Glass Checklist Card (Auto-sliding horizontally) */}
        <div className="mx-auto mt-10 max-w-[440px]">
          <div className="relative overflow-hidden rounded-[26px] border border-border/80 bg-surface/65 p-5 text-left shadow-[0_28px_65px_-28px_rgba(120,56,22,0.28)] backdrop-blur-xl sm:p-6 dark:border-white/20 dark:bg-white/10 dark:shadow-[0_30px_70px_-28px_rgba(25,8,2,0.65)]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeStep.id}
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: 42 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReduced ? { opacity: 1 } : { opacity: 0, x: -42 }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted dark:text-white/80">
                  {activeStep.cardEyebrow}
                </p>

                <ul className="mt-4 space-y-2.5">
                  {activeStep.rows.map((row, rowIdx) => (
                    <motion.li
                      key={row.label}
                      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.24, delay: rowIdx * 0.045 }}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-bg/60 px-3.5 py-2.5 backdrop-blur-sm dark:border-white/15 dark:bg-white/10"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                            row.done
                              ? "bg-[#f4a261] text-[#141414]"
                              : "border border-border-strong bg-transparent text-text-muted dark:border-white/40 dark:text-white/70",
                          )}
                        >
                          <Check className="h-3 w-3 stroke-[2.75]" aria-hidden="true" />
                        </span>
                        <span className="truncate text-xs font-medium text-text-primary sm:text-[13px] dark:text-white">
                          {row.label}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-text-muted dark:text-white/75">
                        {row.status}
                      </span>
                    </motion.li>
                  ))}
                </ul>

                {/* Segmented Vertical-Bar Progress Meter */}
                <div className="mt-5 flex flex-col items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={`${activeStep.shortLabel} completion`}
                    aria-valuenow={activeStep.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="flex items-center justify-center gap-[3.5px]"
                  >
                    {Array.from({ length: TOTAL_TICKS }).map((_, idx) => {
                      const filled = idx < filledTicks;
                      return (
                        <span
                          key={idx}
                          className={cn(
                            "h-3 w-[3px] rounded-full transition-all duration-300",
                            filled
                              ? "bg-accent-text dark:bg-[#f7b279]"
                              : "bg-border-strong/60 dark:bg-white/25",
                          )}
                        />
                      );
                    })}
                  </div>
                  <p className="text-[11px] font-medium text-text-secondary tabular-nums dark:text-white/85">
                    {activeStep.percent}% complete
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Continuous auto-slide progress hairline */}
            {!prefersReduced ? (
              <motion.span
                key={`${activeStep.id}-${cycleKey}`}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 3.2, ease: "linear" }}
                style={{ transformOrigin: "left" }}
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[#f4a261]"
              />
            ) : null}
          </div>
        </div>

        {/* Supporting Copy */}
        <p className="mx-auto mt-8 max-w-lg text-sm leading-relaxed text-text-secondary sm:text-[15px] dark:text-white/85">
          {activeStep.description}
        </p>

        {/* Bottom Pill CTA */}
        <div className="mt-7 flex justify-center">
          <Link
            to={authStatus === "authenticated" ? "/projects/new" : "/register"}
            className="group inline-flex items-center gap-3 rounded-full bg-[#141414] py-1.5 pl-6 pr-1.5 text-sm font-medium text-white shadow-[0_14px_34px_-12px_rgba(20,12,6,0.4)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg dark:bg-white dark:text-[#141414]"
          >
            <span>
              {authStatus === "authenticated" ? "Start a project" : "Create your profile"}
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#f4a261] text-[#141414] transition-transform duration-200 group-hover:rotate-45 dark:bg-[#141414] dark:text-white">
              <ArrowUpRight className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
