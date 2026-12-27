import { CheckCircle2, Sparkles } from "lucide-react";

import { cn } from "@/shared/lib/cn";

interface CompletenessRingProps {
  score: number;
  nextSteps: string[];
  compact?: boolean;
}

export function CompletenessRing({ score, nextSteps, compact = false }: CompletenessRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
          <svg
            viewBox="0 0 84 84"
            className="h-20 w-20 -rotate-90"
            role="img"
            aria-label={`Profile completeness ${clamped} percent`}
          >
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              className="stroke-surface-muted"
              strokeWidth="7"
            />
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              className={cn(
                "transition-[stroke-dashoffset] duration-300 ease-out",
                clamped === 100 ? "stroke-status-success" : "stroke-accent-text",
              )}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="absolute font-mono text-sm font-bold tabular-nums text-text-primary">
            {clamped}%
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-text-primary">Profile completeness</p>
          <p className="text-xs text-text-secondary">
            {clamped === 100
              ? "Your profile gives project owners everything needed to trust your work."
              : "Completing a few key items helps teammates evaluate fit quickly."}
          </p>
        </div>
      </div>

      {!compact && nextSteps.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-text-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            Suggested next steps
          </p>
          <ul className="space-y-1.5">
            {nextSteps.map((step) => (
              <li key={step} className="flex items-start gap-2 text-xs text-text-secondary">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted"
                  aria-hidden="true"
                />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
