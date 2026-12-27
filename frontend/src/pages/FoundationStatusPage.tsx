import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import { Button } from "@/shared/components/ui/Button";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { fetchLiveness, fetchReadiness } from "@/shared/lib/api";

export function FoundationStatusPage() {
  const livenessQuery = useQuery({
    queryKey: ["health", "live"],
    queryFn: fetchLiveness,
  });

  const readinessQuery = useQuery({
    queryKey: ["health", "ready"],
    queryFn: fetchReadiness,
  });

  const isLoading = livenessQuery.isLoading || readinessQuery.isLoading;
  const hasError = livenessQuery.isError || readinessQuery.isError;

  const handleRetry = () => {
    void livenessQuery.refetch();
    void readinessQuery.refetch();
  };

  return (
    <section aria-labelledby="foundation-heading" className="space-y-6">
      <div className="space-y-2">
        <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
          System Diagnostics
        </p>
        <h1 id="foundation-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
          CreatorConnect Platform Foundation
        </h1>
        <p className="text-sm text-text-secondary">
          Verifying API process liveness and PostgreSQL database readiness over the same-origin{" "}
          <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs">/api/v1</code>{" "}
          proxy.
        </p>
      </div>

      {isLoading ? (
        <div
          role="status"
          aria-label="Checking system health"
          className="grid gap-4 sm:grid-cols-2"
        >
          <Skeleton className="h-28 rounded-[20px] border border-border bg-surface p-5" />
          <Skeleton className="h-28 rounded-[20px] border border-border bg-surface p-5" />
        </div>
      ) : hasError ? (
        <div
          role="alert"
          className="rounded-[20px] border border-status-danger-border bg-status-danger-bg/50 p-6 text-sm text-status-danger"
        >
          <p className="font-semibold">Health check failed</p>
          <p className="mt-1 text-text-secondary">
            Could not verify backend or database readiness. Ensure the API server and PostgreSQL
            container are running.
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-4"
            onClick={handleRetry}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry checks
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-[20px] border border-border bg-surface p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
              API Liveness
            </p>
            <p className="mt-2 font-mono text-xl font-semibold text-accent-text">
              {livenessQuery.data?.status ?? "unknown"}
            </p>
          </div>
          <div className="rounded-[20px] border border-border bg-surface p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
              Database Readiness
            </p>
            <p className="mt-2 font-mono text-xl font-semibold text-accent-text">
              {readinessQuery.data?.database ?? "unknown"}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
