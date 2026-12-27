import { ArrowRight, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type MouseEvent } from "react";

import { resolveCoverImage } from "@/shared/components/ui/coverImage";
import { cn } from "@/shared/lib/cn";

export interface ShowcaseSlideItem {
  id: string;
  title: string;
  category: string;
  status: string;
  skills: string[];
  openRolesCount: number;
  weeklyHours?: number | null;
  isRemote?: boolean;
  coverImageUrl?: string | null;
  onOpen: () => void;
}

function handleSpotlight(e: MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--cc-mx", `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty("--cc-my", `${e.clientY - rect.top}px`);
}

export function ProjectShowcaseSlider({
  heading = "Featured projects",
  items,
}: {
  heading?: string;
  items: ShowcaseSlideItem[];
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const visibleCount = items.length;

  const scrollToIndex = (nextIdx: number) => {
    const track = trackRef.current;
    if (!track || visibleCount === 0) return;
    const bounded = ((nextIdx % visibleCount) + visibleCount) % visibleCount;
    const cardEl = track.children[bounded] as HTMLElement | undefined;
    if (cardEl) {
      track.scrollTo({
        left: cardEl.offsetLeft - track.offsetLeft,
        behavior: "smooth",
      });
    }
    setActiveIndex(bounded);
  };

  useEffect(() => {
    if (paused || visibleCount <= 3) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((cur) => {
        const next = (cur + 1) % visibleCount;
        const track = trackRef.current;
        const cardEl = track?.children[next] as HTMLElement | undefined;
        if (track && cardEl) {
          track.scrollTo({
            left: cardEl.offsetLeft - track.offsetLeft,
            behavior: "smooth",
          });
        }
        return next;
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused, visibleCount]);

  if (items.length === 0) return null;

  return (
    <section
      aria-label={heading}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-semibold tracking-tight text-text-primary">{heading}</h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-text">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-text" />
            Live
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous featured project"
            onClick={() => scrollToIndex(activeIndex - 1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-text-primary shadow-card transition-all duration-150 hover:-translate-x-0.5 hover:border-border-strong hover:bg-surface-muted"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next featured project"
            onClick={() => scrollToIndex(activeIndex + 1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-text-primary shadow-card transition-all duration-150 hover:translate-x-0.5 hover:border-border-strong hover:bg-surface-muted"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-3 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, idx) => (
          <motion.article
            key={item.id}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              duration: 0.35,
              delay: Math.min(idx * 0.05, 0.25),
              ease: [0.22, 1, 0.36, 1],
            }}
            onClick={item.onOpen}
            onMouseMove={handleSpotlight}
            className="cc-spotlight-card group flex w-[84%] shrink-0 cursor-pointer snap-start flex-col justify-between rounded-[24px] border border-border bg-surface p-3.5 shadow-card sm:w-[46%] lg:w-[31.8%]"
          >
            <div className="space-y-4">
              {/* Padded vibrant 16:9 thumbnail matching showcase card aesthetic */}
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-surface-muted">
                <img
                  src={item.coverImageUrl || resolveCoverImage(item.category, item.title)}
                  alt={`${item.title} cover`}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.07]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-60 transition-opacity duration-300 group-hover:opacity-85"
                />
                <div aria-hidden="true" className="cc-card-sheen" />
                <span className="absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#141414] shadow-md">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      item.status === "open" ? "bg-rose-500 animate-pulse" : "bg-emerald-600",
                    )}
                    aria-hidden="true"
                  />
                  {item.status === "open" ? "LIVE" : item.status}
                </span>
              </div>

              {/* Crisp outlined skill chips */}
              <div className="flex flex-wrap gap-1.5 px-1">
                {item.skills.slice(0, 3).map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text-secondary transition-colors group-hover:border-border-strong"
                  >
                    {skill}
                  </span>
                ))}
              </div>

              {/* Bold prominent title */}
              <h3 className="line-clamp-2 px-1 text-xl font-semibold leading-snug tracking-tight text-text-primary transition-colors group-hover:text-accent-text">
                {item.title}
              </h3>
            </div>

            {/* Clean bottom metric + interactive arrow button */}
            <div className="mt-5 space-y-3.5 px-1 pb-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-semibold tabular-nums text-accent-text">
                    {item.openRolesCount} {item.openRolesCount === 1 ? "slot" : "slots"}
                  </span>
                  {typeof item.weeklyHours === "number" ? (
                    <span className="inline-flex items-center gap-1 font-mono text-xs text-text-muted">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {item.weeklyHours}h/wk
                    </span>
                  ) : null}
                </div>
                {typeof item.isRemote === "boolean" ? (
                  <span className="rounded-md bg-text-primary px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-bg">
                    {item.isRemote ? "Remote" : "On-site"}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  item.onOpen();
                }}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-bg/60 px-4 text-xs font-semibold text-text-primary transition-all duration-200 group-hover:border-text-primary group-hover:bg-text-primary group-hover:text-bg"
              >
                View Project
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </div>
          </motion.article>
        ))}
      </div>

      {/* Minimal sliding indicator dots */}
      <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
        {items.slice(0, Math.min(items.length, 6)).map((item, idx) => (
          <button
            key={item.id}
            type="button"
            tabIndex={-1}
            onClick={() => scrollToIndex(idx)}
            className={cn(
              "h-1.5 rounded-full transition-all duration-300",
              activeIndex === idx ? "w-6 bg-text-primary" : "w-1.5 bg-border-strong",
            )}
          />
        ))}
      </div>
    </section>
  );
}
