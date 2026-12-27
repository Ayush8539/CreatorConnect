import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { forgotPassword, RateLimitNotice, useCountdown } from "@/features/auth";
import { Button } from "@/shared/components/ui/Button";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { Input } from "@/shared/components/ui/Inputs";
import { AuthLayout } from "@/shared/layouts/AuthLayout";
import { ApiRequestError } from "@/shared/lib/api";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { secondsLeft, startCountdown } = useCountdown();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!email.trim() || !email.includes("@")) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError(undefined);
    setSubmitting(true);
    try {
      const res = await forgotPassword(email.trim());
      setSubmittedMessage(res.message);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 429) {
        startCountdown(err.retryAfter ?? 60);
      } else {
        setFormError(err instanceof Error ? err.message : "Could not process reset request.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we will send a single-use reset link valid for 1 hour."
    >
      {submittedMessage ? (
        <div className="space-y-6">
          <InlineAlert tone="success" title="Check your inbox" description={submittedMessage} />
          <Button asChild variant="secondary" className="w-full">
            <Link to="/login">Back to sign in</Link>
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <RateLimitNotice secondsLeft={secondsLeft} />

          {formError && secondsLeft <= 0 ? <InlineAlert tone="danger" title={formError} /> : null}

          <Input
            label="Email address"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="maya@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={emailError}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={secondsLeft > 0}
            className="w-full"
          >
            {secondsLeft > 0 ? `Wait ${secondsLeft}s` : "Send reset link"}
          </Button>

          <p className="text-center text-sm text-text-secondary">
            Remembered it?{" "}
            <Link to="/login" className="font-medium text-accent-text hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
