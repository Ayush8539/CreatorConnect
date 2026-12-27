import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import {
  extractFieldErrors,
  loginAccount,
  RateLimitNotice,
  sanitizeReturnPath,
  useAuthStore,
  useCountdown,
} from "@/features/auth";
import { Button } from "@/shared/components/ui/Button";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { Input, PasswordInput } from "@/shared/components/ui/Inputs";
import { AuthLayout } from "@/shared/layouts/AuthLayout";
import { ApiRequestError } from "@/shared/lib/api";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setAuthenticated = useAuthStore((s) => s.setAuthenticated);
  const { secondsLeft, startCountdown } = useCountdown();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const returnTo = sanitizeReturnPath((location.state as { from?: unknown } | null)?.from);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const localErrors: Record<string, string> = {};
    if (!email.trim() || !email.includes("@")) {
      localErrors.email = "Enter a valid email address.";
    }
    if (!password) {
      localErrors.password = "Enter your password.";
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const user = await loginAccount({ email: email.trim(), password });
      setAuthenticated(user);
      navigate(returnTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
        } else {
          setFieldErrors(extractFieldErrors(err));
          setFormError(err.message);
        }
      } else {
        setFormError("Unable to sign in right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to manage your projects, applications, and workspaces."
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <RateLimitNotice secondsLeft={secondsLeft} message="Too many failed sign-in attempts" />

        {formError && secondsLeft <= 0 ? <InlineAlert tone="danger" title={formError} /> : null}

        <Input
          label="Email address"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="maya@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
        />

        <div className="space-y-1.5">
          <PasswordInput
            label="Password"
            name="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            showStrength={false}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />
          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-accent-text hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          disabled={secondsLeft > 0}
          className="w-full"
        >
          {secondsLeft > 0 ? `Wait ${secondsLeft}s` : "Sign in"}
        </Button>

        <p className="text-center text-sm text-text-secondary">
          New to CreatorConnect?{" "}
          <Link to="/register" className="font-medium text-accent-text hover:underline">
            Create an account
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export default LoginPage;
