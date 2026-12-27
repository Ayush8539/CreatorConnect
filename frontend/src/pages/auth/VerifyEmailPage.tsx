import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useAuthStore, verifyEmail } from "@/features/auth";
import { Button } from "@/shared/components/ui/Button";
import { InlineAlert, Spinner } from "@/shared/components/ui/Feedback";
import { AuthLayout } from "@/shared/layouts/AuthLayout";

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const status = useAuthStore((s) => s.status);
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const [state, setState] = useState<"verifying" | "verified" | "error">(
    token ? "verifying" : "error",
  );
  const [message, setMessage] = useState(
    token ? "Confirming your email address..." : "Verification token is missing from this link.",
  );
  const attemptedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token || attemptedTokenRef.current === token) {
      return;
    }
    attemptedTokenRef.current = token;

    let cancelled = false;
    verifyEmail(token)
      .then(async (res) => {
        if (cancelled) return;
        setState("verified");
        setMessage(res.message);
        if (status === "authenticated") {
          await refreshUser();
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setState("error");
        setMessage(
          err instanceof Error ? err.message : "This verification link is invalid or has expired.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [token, status, refreshUser]);

  return (
    <AuthLayout
      title="Email verification"
      subtitle="Verified accounts can publish projects and apply to open team roles."
    >
      {state === "verifying" ? (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-6">
          <Spinner size="md" label="Verifying email address" />
          <p className="text-sm text-text-secondary">{message}</p>
        </div>
      ) : state === "verified" ? (
        <div className="space-y-6">
          <InlineAlert tone="success" title="Email verified" description={message} />
          <Button asChild variant="primary" size="lg" className="w-full">
            <Link to={status === "authenticated" ? "/dashboard" : "/login"}>
              {status === "authenticated" ? "Go to dashboard" : "Sign in"}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          <InlineAlert tone="danger" title="Verification failed" description={message} />
          <Button asChild variant="secondary" className="w-full">
            <Link to={status === "authenticated" ? "/dashboard" : "/login"}>
              {status === "authenticated" ? "Back to dashboard" : "Back to sign in"}
            </Link>
          </Button>
        </div>
      )}
    </AuthLayout>
  );
}

export default VerifyEmailPage;
