import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  extractFieldErrors,
  RateLimitNotice,
  registerAccount,
  useAuthStore,
  useCountdown,
  validatePasswordPolicy,
} from "@/features/auth";
import { Button } from "@/shared/components/ui/Button";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { Input, PasswordInput } from "@/shared/components/ui/Inputs";
import { AuthLayout } from "@/shared/layouts/AuthLayout";
import { ApiRequestError } from "@/shared/lib/api";

export function RegisterPage() {
  const navigate = useNavigate();
  const setAuthenticated = useAuthStore((s) => s.setAuthenticated);
  const { secondsLeft, startCountdown } = useCountdown();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const localErrors: Record<string, string> = {};

    if (trimmedName.length < 2 || trimmedName.length > 60) {
      localErrors.full_name = "Enter your full name (2 to 60 characters).";
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      localErrors.email = "Enter a valid email address.";
    }
    const passwordIssue = validatePasswordPolicy(password, {
      email: trimmedEmail,
      fullName: trimmedName,
    });
    if (passwordIssue) {
      localErrors.password = passwordIssue;
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const user = await registerAccount({
        full_name: trimmedName,
        email: trimmedEmail,
        password,
      });
      setAuthenticated(user, "/onboarding");
      toast.success("Account created. Add your skills and availability next.");
      navigate("/onboarding", { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
        } else {
          setFieldErrors(extractFieldErrors(err));
          setFormError(err.message);
        }
      } else {
        setFormError("Could not complete registration. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create an account"
      subtitle="Set up a profile to post projects or apply to open roles."
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <RateLimitNotice secondsLeft={secondsLeft} />

        {formError && secondsLeft <= 0 ? <InlineAlert tone="danger" title={formError} /> : null}

        <Input
          label="Full name"
          name="full_name"
          autoComplete="name"
          placeholder="Maya Chen"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={fieldErrors.full_name}
        />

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

        <PasswordInput
          label="Password"
          name="password"
          autoComplete="new-password"
          placeholder="At least 10 characters with a letter and digit"
          hint="Minimum 10 characters, including at least one letter and one number."
          showStrength={true}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          disabled={secondsLeft > 0}
          className="w-full"
        >
          {secondsLeft > 0 ? `Wait ${secondsLeft}s` : "Create account"}
        </Button>

        <p className="text-center text-sm text-text-secondary">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-accent-text hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export default RegisterPage;
