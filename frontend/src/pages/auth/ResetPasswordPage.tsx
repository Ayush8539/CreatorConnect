import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { extractFieldErrors, resetPassword, validatePasswordPolicy } from "@/features/auth";
import { Button } from "@/shared/components/ui/Button";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { PasswordInput } from "@/shared/components/ui/Inputs";
import { AuthLayout } from "@/shared/layouts/AuthLayout";
import { ApiRequestError } from "@/shared/lib/api";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!token) {
      setFormError("Reset token is missing from the link.");
      return;
    }

    const localErrors: Record<string, string> = {};
    const passwordIssue = validatePasswordPolicy(newPassword);
    if (passwordIssue) {
      localErrors.new_password = passwordIssue;
    }
    if (confirmPassword !== newPassword) {
      localErrors.confirm_password = "Passwords do not match.";
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await resetPassword({ token, new_password: newPassword });
      setDoneMessage(res.message);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFieldErrors(extractFieldErrors(err));
        setFormError(err.message);
      } else {
        setFormError("Could not reset password. Please request a fresh link.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="All existing sessions will be signed out once your password updates."
    >
      {doneMessage ? (
        <div className="space-y-6">
          <InlineAlert tone="success" title="Password updated" description={doneMessage} />
          <Button asChild variant="primary" size="lg" className="w-full">
            <Link to="/login">Sign in with new password</Link>
          </Button>
        </div>
      ) : !token ? (
        <div className="space-y-6">
          <InlineAlert
            tone="danger"
            title="Reset token missing"
            description="Open the reset link directly from your email or request a new one."
          />
          <Button asChild variant="secondary" className="w-full">
            <Link to="/forgot-password">Request reset link</Link>
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {formError ? <InlineAlert tone="danger" title={formError} /> : null}

          <PasswordInput
            label="New password"
            name="new_password"
            autoComplete="new-password"
            placeholder="At least 10 characters with a letter and digit"
            showStrength={true}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            error={fieldErrors.new_password}
          />

          <PasswordInput
            label="Confirm new password"
            name="confirm_password"
            autoComplete="new-password"
            placeholder="Repeat new password"
            showStrength={false}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirm_password}
          />

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export default ResetPasswordPage;
