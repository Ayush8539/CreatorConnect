import { ArrowRight, ArrowUpRight, CheckCircle2 } from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import { useState, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { ConnectedOrbitSection } from "@/shared/components/showpieces/ConnectedOrbitSection";
import { cn } from "@/shared/lib/cn";

function TiltWord({
  children,
  angle = -3.5,
  className,
  reduced,
}: {
  children: ReactNode;
  angle?: number;
  className?: string;
  reduced: boolean;
}) {
  return (
    <motion.span
      whileHover={
        reduced
          ? undefined
          : {
              rotate: angle,
              y: -5,
              scale: 1.05,
              transition: { type: "spring", stiffness: 380, damping: 18 },
            }
      }
      className={cn(
        "inline-block cursor-default origin-center transition-colors duration-200 hover:text-[#c2410c] dark:hover:text-[#f4a261]",
        className,
      )}
    >
      {children}
    </motion.span>
  );
}

interface HeroFacet {
  id: string;
  tag: string;
  role: string;
  project: string;
  candidate: string;
  handle: string;
  match: string;
  meta: string;
  href: string;
  polygon: string;
  tagClass: string;
}

const HERO_FACETS: HeroFacet[] = [
  {
    id: "frontend",
    tag: "REACT · TS",
    role: "Frontend Engineer",
    project: "Campus Pantry",
    candidate: "Civic & Campus",
    handle: "Civic & Campus",
    match: "2 open",
    meta: "8h/wk · Remote",
    href: "/projects?q=Campus%20Pantry",
    polygon: "62,0 82,0 74,40 58,34",
    tagClass: "left-[66%] top-[17%]",
  },
  {
    id: "design",
    tag: "PRODUCT DESIGN",
    role: "UI/UX Designer",
    project: "StudySprint",
    candidate: "EdTech",
    handle: "EdTech",
    match: "1 open",
    meta: "6h/wk · Hybrid",
    href: "/projects?q=StudySprint",
    polygon: "82,0 100,0 100,46 74,40",
    tagClass: "right-[6%] top-[28%]",
  },
  {
    id: "slots",
    tag: "2 SLOTS OPEN",
    role: "Backend Engineer",
    project: "PatchNote Studio",
    candidate: "Developer Tools",
    handle: "Developer Tools",
    match: "2 open",
    meta: "10h/wk · Remote",
    href: "/projects?q=PatchNote",
    polygon: "74,40 100,46 100,82 78,100 68,72",
    tagClass: "right-[8%] bottom-[34%]",
  },
  {
    id: "member",
    tag: "AI & DATA",
    role: "Data & ML Lead",
    project: "CarbonLedger",
    candidate: "AI & Data",
    handle: "AI & Data",
    match: "3 open",
    meta: "10h/wk · Remote",
    href: "/projects?q=CarbonLedger",
    polygon: "60,74 68,72 78,100 54,100",
    tagClass: "left-[64%] bottom-[6%]",
  },
];

export function HeroCompareSection() {
  const prefersReduced = Boolean(useReducedMotion());
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeFacet = HERO_FACETS.find((f) => f.id === activeId) ?? null;

  // Smooth cursor-reactive 3D tilt for the hero headline block
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-6, 6]), {
    stiffness: 220,
    damping: 22,
  });
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [5, -5]), {
    stiffness: 220,
    damping: 22,
  });

  const handleHeadlineMove = (e: MouseEvent<HTMLDivElement>) => {
    if (prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set((e.clientX - rect.left) / rect.width - 0.5);
    mouseY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleHeadlineLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <>
      <section aria-label="CreatorConnect hero" className="-mt-16 w-full p-0">
        <div
          data-testid="hero-animated-bg"
          onMouseLeave={() => setActiveId(null)}
          className="cc-warm-hero-panel relative min-h-screen w-full overflow-hidden rounded-none"
        >
          {/* Full-bleed seamless warm sunlit editorial portrait shifted slightly right */}
          <img
            src="/images/hero-editorial.jpg"
            alt="CreatorConnect collaborator in warm studio light"
            className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[64%_22%] transition-transform duration-700 ease-out dark:brightness-[0.6] dark:contrast-[1.05]"
          />

          {/* Bulletproof light & dark left scrim ensuring crisp headline contrast */}
          <div
            aria-hidden="true"
            className="cc-hero-left-scrim pointer-events-none absolute inset-y-0 left-0 w-[64%]"
          />

          {/* Seamless top fade melting hero into page/header background */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg/85 via-bg/30 to-transparent"
          />

          {/* Seamless bottom fade melting hero into the next section */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-bg via-bg/60 to-transparent"
          />

          {/* Iconic white faceted Voronoi lattice slicing across the warm gradient */}
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {/* Interactive facet hover tint fills */}
            {HERO_FACETS.map((facet) => {
              const isActive = facet.id === activeId;
              return (
                <polygon
                  key={facet.id}
                  points={facet.polygon}
                  fill={isActive ? "rgba(255, 255, 255, 0.24)" : "rgba(255, 255, 255, 0)"}
                  className="transition-all duration-300"
                />
              );
            })}

            {/* Crisp white architectural facet dividers framing the portrait cleanly */}
            <g
              fill="none"
              stroke="rgba(255, 255, 255, 0.88)"
              strokeWidth="0.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="62" y1="0" x2="58" y2="34" />
              <line x1="58" y1="34" x2="74" y2="40" />
              <line x1="82" y1="0" x2="74" y2="40" />
              <line x1="74" y1="40" x2="100" y2="46" />
              <line x1="74" y1="40" x2="68" y2="72" />
              <line x1="68" y1="72" x2="100" y2="82" />
              <line x1="68" y1="72" x2="78" y2="100" />
              <line x1="58" y1="34" x2="35" y2="100" />
              <line x1="48" y1="74" x2="68" y2="72" />
            </g>
          </svg>

          {/* Interactive minimal outlined mono tags floating inside facets */}
          {HERO_FACETS.map((facet) => {
            const isActive = facet.id === activeId;
            return (
              <button
                key={facet.id}
                type="button"
                aria-pressed={isActive}
                onMouseEnter={() => setActiveId(facet.id)}
                onFocus={() => setActiveId(facet.id)}
                onClick={() => setActiveId(isActive ? null : facet.id)}
                className={cn(
                  "absolute z-10 hidden rounded-md border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] transition-all duration-200 md:inline-flex md:items-center md:gap-1.5",
                  facet.tagClass,
                  isActive
                    ? "scale-105 border-text-primary bg-text-primary text-bg opacity-0 pointer-events-none shadow-popover"
                    : activeId
                      ? "border-text-primary/40 bg-white/25 text-text-primary opacity-45 backdrop-blur-[2px] dark:border-white/35 dark:bg-black/30 dark:text-white"
                      : "border-text-primary/55 bg-white/35 text-text-primary backdrop-blur-[2px] hover:border-text-primary hover:bg-white/65 dark:border-white/50 dark:bg-black/30 dark:text-white",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full transition-colors",
                    isActive ? "bg-[#F4A261]" : "bg-current opacity-60",
                  )}
                />
                {facet.tag}
              </button>
            );
          })}

          {/* Foreground editorial layout: vertically centered left stack + live facet card */}
          <div className="relative z-10 mx-auto flex min-h-screen max-w-[1440px] flex-col justify-center px-7 pb-14 pt-24 sm:px-11 sm:pb-16 sm:pt-28 lg:px-14">
            <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-end">
              <motion.div
                initial={prefersReduced ? undefined : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="max-w-md space-y-6 lg:max-w-[490px]"
              >
                <div
                  onMouseMove={handleHeadlineMove}
                  onMouseLeave={handleHeadlineLeave}
                  style={{ perspective: 900 }}
                >
                  <motion.h1
                    style={prefersReduced ? undefined : { rotateX, rotateY }}
                    className="group/title font-semibold tracking-[-0.04em] text-[#141414] dark:text-[#f6f3ee]"
                  >
                    <span className="block whitespace-nowrap text-[2.95rem] leading-[1.02] sm:text-[4rem] lg:text-[4.5rem]">
                      <TiltWord angle={-3} reduced={prefersReduced}>
                        Find
                      </TiltWord>{" "}
                      <TiltWord angle={2.5} reduced={prefersReduced}>
                        the
                      </TiltWord>{" "}
                      <TiltWord angle={-2.5} reduced={prefersReduced}>
                        right
                      </TiltWord>
                    </span>
                    <span className="mt-1 block text-[2.25rem] leading-[1.12] sm:text-[3rem] lg:text-[3.35rem]">
                      <TiltWord
                        angle={3.5}
                        reduced={prefersReduced}
                        className="rounded-xl bg-[#f4a261]/25 px-2.5 pb-1 text-[#141414] ring-1 ring-[#c2410c]/20 dark:bg-[#f4a261]/20 dark:text-[#f6f3ee] dark:ring-[#f4a261]/35"
                      >
                        team
                      </TiltWord>{" "}
                      <TiltWord angle={-2} reduced={prefersReduced}>
                        for
                      </TiltWord>{" "}
                      <TiltWord angle={3} reduced={prefersReduced}>
                        your
                      </TiltWord>
                    </span>
                    <span className="relative mt-0.5 inline-block text-[2.25rem] leading-[1.1] text-[#c2410c] sm:text-[3rem] lg:text-[3.35rem] dark:text-[#f4a261]">
                      <TiltWord angle={-3.5} reduced={prefersReduced}>
                        next
                      </TiltWord>{" "}
                      <TiltWord angle={3} reduced={prefersReduced}>
                        project.
                      </TiltWord>
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-1 left-0 h-[3px] w-full origin-left scale-x-0 rounded-full bg-[#c2410c] transition-transform duration-300 ease-out group-hover/title:scale-x-100 dark:bg-[#f4a261]"
                      />
                    </span>
                  </motion.h1>
                </div>

                <motion.p
                  whileHover={prefersReduced ? undefined : { x: 4 }}
                  transition={{ type: "spring", stiffness: 320, damping: 24 }}
                  className="max-w-sm text-base leading-relaxed text-[#3d352c] sm:text-[17px] dark:text-[#cfc9c0]"
                >
                  Browse open projects, pick roles that match your skills, and work in one shared
                  space.
                </motion.p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    to="/projects"
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#f4a261] px-5 text-sm font-semibold text-[#141414] shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#f7b37d] hover:shadow-popover"
                  >
                    Explore projects
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <a
                    href="#how-it-works"
                    className="inline-flex h-11 items-center rounded-xl border border-[#141414]/25 bg-white/45 px-5 text-sm font-medium text-[#141414] backdrop-blur-sm transition-colors hover:border-[#141414]/50 hover:bg-white/75 dark:border-white/25 dark:bg-black/30 dark:text-[#f6f3ee] dark:hover:bg-black/50"
                  >
                    See how it works
                  </a>
                </div>
              </motion.div>

              {/* Smooth live card appearing only when hovering/clicking a facet tag */}
              <AnimatePresence mode="wait">
                {activeFacet ? (
                  <motion.div
                    key={activeFacet.id}
                    initial={{ opacity: 0, y: 10, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="relative z-30 w-full max-w-[290px] rounded-2xl border border-border-strong bg-surface p-4 shadow-popover"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-text-primary">
                          {activeFacet.role}
                        </p>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {activeFacet.project} · {activeFacet.meta}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {activeFacet.match}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs">
                      <span className="font-mono text-text-muted">{activeFacet.handle}</span>
                      <Link
                        to={activeFacet.href}
                        className="inline-flex items-center gap-1 font-medium text-text-primary hover:text-accent-text"
                      >
                        Explore
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      <ConnectedOrbitSection />
    </>
  );
}
