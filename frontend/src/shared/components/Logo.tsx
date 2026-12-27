import { cn } from "@/shared/lib/cn";

interface LogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: "sm" | "md" | "lg";
}

export function Logo({ className, showWordmark = true, size = "md" }: LogoProps) {
  const markSize = size === "sm" ? "h-6 w-6" : size === "lg" ? "h-8 w-8" : "h-7 w-7";
  const textSize = size === "sm" ? "text-sm" : size === "lg" ? "text-lg" : "text-base";

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" className={cn(markSize, "shrink-0")}>
        <rect
          x="3"
          y="9"
          width="18"
          height="18"
          rx="9"
          stroke="currentColor"
          strokeWidth="3"
          className="text-text-primary"
        />
        <rect
          x="15"
          y="9"
          width="18"
          height="18"
          rx="9"
          stroke="currentColor"
          strokeWidth="3"
          className="text-accent"
        />
        <circle cx="18" cy="18" r="2.75" className="fill-accent-text" />
      </svg>
      {showWordmark ? (
        <span className={cn("font-semibold tracking-tight text-text-primary", textSize)}>
          CreatorConnect
        </span>
      ) : null}
    </span>
  );
}
