import { useQuery } from "@tanstack/react-query";

import { fetchReadiness } from "@/shared/lib/api";
import { cn } from "@/shared/lib/cn";

export function SystemStatusDot({ className }: { className?: string }) {
  const { isLoading, isError } = useQuery({
    queryKey: ["health", "ready"],
    queryFn: fetchReadiness,
    retry: false,
    staleTime: 60_000,
  });

  const statusTone = isLoading
    ? { dot: "bg-amber-500", label: "Checking system status" }
    : isError
      ? { dot: "bg-red-500", label: "System degraded" }
      : { dot: "bg-accent", label: "All systems normal" };

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 font-mono text-xs text-text-secondary",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", statusTone.dot)} />
      <span>{statusTone.label}</span>
    </span>
  );
}
