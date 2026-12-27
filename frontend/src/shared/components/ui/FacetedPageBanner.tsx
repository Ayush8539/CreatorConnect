import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

const FACET_VARIANTS: readonly (readonly [number, number, number, number])[][] = [
  [
    [68, 0, 58, 40],
    [63, 20, 100, 12],
    [84, 0, 78, 40],
  ],
  [
    [60, 0, 74, 40],
    [67, 20, 100, 28],
    [88, 0, 80, 40],
  ],
  [
    [56, 0, 48, 40],
    [52, 22, 100, 8],
    [76, 0, 86, 40],
  ],
  [
    [64, 0, 70, 40],
    [67, 16, 100, 22],
    [82, 0, 74, 40],
  ],
];

function pickVariant(key: string): number {
  let sum = 0;
  for (let i = 0; i < key.length; i += 1) {
    sum += key.charCodeAt(i) * (i + 1);
  }
  return sum % FACET_VARIANTS.length;
}

export interface FacetedPageBannerProps {
  title: string;
  description?: string;
  eyebrow?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  variantKey?: string;
  className?: string;
}

export function FacetedPageBanner({
  title,
  description,
  eyebrow,
  badge,
  actions,
  variantKey = title,
  className,
}: FacetedPageBannerProps) {
  const lines = FACET_VARIANTS[pickVariant(variantKey)] ?? FACET_VARIANTS[0]!;

  return (
    <header
      className={cn(
        "cc-facet-banner relative overflow-hidden rounded-[24px] border border-border/70 px-6 py-6 sm:px-8 sm:py-7",
        className,
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <g fill="none" stroke="rgba(255, 255, 255, 0.8)" strokeWidth="0.35">
          {lines.map(([x1, y1, x2, y2], idx) => (
            <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </g>
      </svg>

      <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          {eyebrow ? (
            <span className="inline-flex rounded-md border border-[#141414]/25 bg-white/50 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#141414] backdrop-blur-sm dark:border-white/30 dark:bg-black/25 dark:text-[#f6f3ee]">
              {eyebrow}
            </span>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-normal tracking-[-0.03em] text-[#141414] sm:text-3xl dark:text-[#f6f3ee]">
              {title}
            </h1>
            {badge}
          </div>
          {description ? (
            <p className="max-w-2xl text-sm text-[#3d352c] dark:text-[#e5ded3]">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
    </header>
  );
}
