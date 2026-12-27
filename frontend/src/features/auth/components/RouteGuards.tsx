import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuthStore } from "@/features/auth/authStore";
import { sanitizeReturnPath } from "@/features/auth/validation";
import { Skeleton, SkeletonCard } from "@/shared/components/ui/Skeleton";

export function AuthSessionSkeleton() {
  return (
    <div
      role="status"
      aria-label="Restoring your session"
      className="min-h-screen bg-bg px-4 py-8 text-text-primary sm:px-6"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <Skeleton className="h-7 w-36" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-9 w-28 rounded-full" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    </div>
  );
}

interface GuardProps {
  children?: ReactNode;
}

export function RequireAuth({ children }: GuardProps) {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (status === "loading") {
    return <AuthSessionSkeleton />;
  }

  if (status === "unauthenticated") {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from: returnTo }} />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function GuestOnly({ children }: GuardProps) {
  const status = useAuthStore((s) => s.status);
  const postAuthRedirect = useAuthStore((s) => s.postAuthRedirect);
  const location = useLocation();

  if (status === "loading") {
    return <AuthSessionSkeleton />;
  }

  if (status === "authenticated") {
    const returnTo =
      postAuthRedirect ?? sanitizeReturnPath((location.state as { from?: unknown } | null)?.from);
    return <Navigate to={returnTo} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
