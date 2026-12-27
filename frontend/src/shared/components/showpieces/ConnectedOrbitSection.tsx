import { ArrowUpRight, Check, Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { cn } from "@/shared/lib/cn";

interface RoleShowcaseCard {
  id: string;
  label: string;
  subtitle: string;
  image: string;
  angle: number;
  offsetY: number;
  baseZ: number;
}

const ROLE_CARDS: RoleShowcaseCard[] = [
  {
    id: "dev",
    label: "Frontend",
    subtitle: "UI & React",
    image: "/images/role-frontend.jpg",
    angle: -7,
    offsetY: 22,
    baseZ: 10,
  },
  {
    id: "design",
    label: "Designer",
    subtitle: "UX & Systems",
    image: "/images/role-designer.jpg",
    angle: -2,
    offsetY: 2,
    baseZ: 20,
  },
  {
    id: "backend",
    label: "Backend",
    subtitle: "APIs & Data",
    image: "/images/role-backend.jpg",
    angle: 3,
    offsetY: 6,
    baseZ: 30,
  },
  {
    id: "product",
    label: "Product",
    subtitle: "Scope & Plan",
    image: "/images/role-product.jpg",
    angle: 8,
    offsetY: 26,
    baseZ: 40,
  },
];

export function ConnectedOrbitSection() {
  const prefersReduced = useReducedMotion();
  const [selectedIds, setSelectedIds] = useState<string[]>(["dev"]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const toggleRole = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectedCount = selectedIds.length;
  const allSelected = selectedCount === ROLE_CARDS.length;

  return (
    <section
      aria-label="People connecting into one team"
      className="relative overflow-hidden bg-transparent px-4 py-20 sm:px-6 sm:py-28"
    >
      <div className="relative z-10 mx-auto max-w-6xl">
        {/* Centered Editorial Header */}
        <div className="mx-auto max-w-xl text-center">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted">
            <span
              className="h-1.5 w-1.5 rounded-full bg-accent-text dark:bg-accent"
              aria-hidden="true"
            />
            Core roles
          </p>

          <h2 className="mt-3 text-4xl font-semibold leading-[1.04] tracking-[-0.04em] text-text-primary sm:text-5xl lg:text-[3.4rem]">
            Who makes up{" "}
            <span className="block text-accent-text dark:text-accent">a project team</span>
          </h2>

          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-text-secondary sm:text-[15px]">
            Click a role to include it in your team, or browse open positions across active
            projects.
          </p>
        </div>

        {/* Fanned Overlapping Role Cards (Reference Aesthetic) */}
        <div className="mx-auto mt-14 grid max-w-5xl grid-cols-2 gap-4 sm:gap-5 md:mt-16 md:flex md:items-center md:justify-center md:gap-0 md:px-4 md:pb-8 md:pt-4">
          {ROLE_CARDS.map((card, index) => {
            const isSelected = selectedIds.includes(card.id);
            const isHovered = hoveredId === card.id;

            return (
              <motion.button
                key={card.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleRole(card.id)}
                onMouseEnter={() => setHoveredId(card.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(card.id)}
                onBlur={() => setHoveredId(null)}
                initial={
                  prefersReduced
                    ? { opacity: 1, y: 0, rotate: 0 }
                    : { opacity: 0, y: 36, rotate: 0 }
                }
                whileInView={{
                  opacity: 1,
                  y: prefersReduced ? 0 : undefined,
                }}
                viewport={{ once: true, amount: 0.25 }}
                animate={
                  prefersReduced
                    ? { rotate: 0, y: 0, scale: 1 }
                    : isHovered
                      ? { rotate: 0, y: -14, scale: 1.05 }
                      : { rotate: card.angle, y: card.offsetY, scale: 1 }
                }
                transition={{
                  type: "spring",
                  stiffness: 290,
                  damping: 24,
                  mass: 0.85,
                  opacity: { duration: 0.45, delay: index * 0.06 },
                }}
                style={{
                  zIndex: isHovered ? 60 : card.baseZ,
                }}
                className={cn(
                  "group relative aspect-[3/4] w-full overflow-hidden rounded-[22px] bg-[#1a1612] text-left shadow-[0_24px_55px_-22px_rgba(20,16,12,0.5)] transition-shadow duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-4 focus-visible:ring-offset-bg md:w-[238px] lg:w-[258px]",
                  index > 0 && "md:-ml-7 lg:-ml-8",
                  isSelected
                    ? "ring-2 ring-accent-text/90 shadow-[0_28px_60px_-20px_rgba(234,120,36,0.42)] dark:ring-accent"
                    : "ring-1 ring-black/10 dark:ring-white/10",
                )}
              >
                <img
                  src={card.image}
                  alt={`${card.label} — ${card.subtitle}`}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />

                {/* Soft warm bottom gradient scrim for crisp pill legibility */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
                />

                {/* Subtle selected status dot top-right */}
                {isSelected ? (
                  <span
                    aria-hidden="true"
                    className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#f4a261] text-[#141414] shadow-md"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                ) : null}

                {/* Floating pill label inside bottom of card (matching reference style) */}
                <div className="absolute inset-x-3 bottom-3.5 flex items-center">
                  <span
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-xs font-medium backdrop-blur-md transition-colors duration-200 sm:text-[13px]",
                      isSelected
                        ? "bg-[#141414]/92 text-white ring-1 ring-[#f4a261]/50"
                        : "bg-black/55 text-white ring-1 ring-white/20 group-hover:bg-[#141414]/90",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
                        isSelected
                          ? "bg-[#f4a261] text-[#141414]"
                          : "bg-white text-[#141414] group-hover:bg-[#f4a261]",
                      )}
                    >
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                      )}
                    </span>
                    <span className="truncate">{card.label}</span>
                  </span>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Centered CTA Pill (matching reference dark pill + warm amber arrow badge) */}
        <div className="mt-10 flex flex-col items-center gap-3 md:mt-12">
          <Link
            to="/projects"
            className="group inline-flex items-center gap-3 rounded-full bg-[#141414] py-1.5 pl-6 pr-1.5 text-sm font-medium text-[#faf9f6] shadow-[0_14px_34px_-12px_rgba(20,16,12,0.55)] transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-12px_rgba(20,16,12,0.65)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg dark:bg-[#faf9f6] dark:text-[#141414]"
          >
            <span>Explore all open roles</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#f4a261] text-[#141414] transition-transform duration-200 group-hover:rotate-45">
              <ArrowUpRight className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            </span>
          </Link>

          <p className="text-xs text-text-muted" role="status">
            {allSelected
              ? "All 4 roles selected."
              : selectedCount === 0
                ? "Select any role above to try a team setup."
                : `${selectedCount} of 4 roles selected`}
          </p>
        </div>
      </div>
    </section>
  );
}
