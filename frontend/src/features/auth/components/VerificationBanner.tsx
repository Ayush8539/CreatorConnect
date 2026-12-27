import { useState } from "react";
import { toast } from "sonner";

import { resendVerification } from "@/features/auth/authApi";
import { useAuthStore } from "@/features/auth/authStore";
import { useCountdown } from "@/features/auth/useCountdown";
import { Button } from "@/shared/components/ui/Button";
import { Banner } from "@/shared/components/ui/Feedback";
import { ApiRequestError } from "@/shared/lib/api";

export function VerificationBanner() {
  const user = useAuthStore((s) => s.user);
  const [sending, setSending] = useState(false);
  const { secondsLeft, startCountdown } = useCountdown();

  if (!user || user.is_verified) {
    return null;
  }

  const handleResend = async () => {
    setSending(true);
    try {
      const res = await resendVerification();
      toast.success(res.message);
      startCountdown(30);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 429) {
        const wait = err.retryAfter ?? 60;
        startCountdown(wait);
        toast.warning(`Please wait ${wait}s before requesting another link.`);
      } else {
        toast.error(err instanceof Error ? err.message : "Could not resend verification email.");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Banner
      tone="warning"
      message={`Verify ${user.email} before applying to roles or publishing projects.`}
      action={
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={sending}
          disabled={secondsLeft > 0}
          onClick={() => void handleResend()}
        >
          {secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Resend verification"}
        </Button>
      }
    />
  );
}
