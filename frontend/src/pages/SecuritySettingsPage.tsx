import {
  Bell,
  Briefcase,
  CheckCircle2,
  FolderKanban,
  LogOut,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  changeEmail,
  changePassword,
  deleteAccount,
  extractFieldErrors,
  listSessions,
  RateLimitNotice,
  revokeSession,
  useAuthStore,
  useCountdown,
  validatePasswordPolicy,
  VerificationBanner,
  type SessionInfo,
} from "@/features/auth";
import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { CheckboxField, Input, PasswordInput } from "@/shared/components/ui/Inputs";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";
import { ApiRequestError } from "@/shared/lib/api";

export function SecuritySettingsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signOutAll = useAuthStore((s) => s.signOutAll);
  const setUnauthenticated = useAuthStore((s) => s.setUnauthenticated);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwBanner, setPwBanner] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  // Email change form state
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailErrors, setEmailErrors] = useState<Record<string, string>>({});
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);
  const emailRate = useCountdown();

  // Sessions state
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  // Delete account state
  const [deletePassword, setDeletePassword] = useState("");
  const [coolingOff, setCoolingOff] = useState(true);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await listSessions();
      setSessions(res.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load active sessions.");
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const navItems: AppNavItem[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      to: "/dashboard",
      icon: <CheckCircle2 className="h-4 w-4" />,
    },
    {
      id: "projects",
      label: "My Projects",
      to: "/my-projects",
      icon: <FolderKanban className="h-4 w-4" />,
    },
    {
      id: "profile",
      label: "Edit Profile",
      to: "/settings/profile",
      icon: <Briefcase className="h-4 w-4" />,
    },
    {
      id: "people",
      label: "People",
      to: "/people",
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: "security",
      label: "Account & Security",
      to: "/settings/security",
      icon: <ShieldCheck className="h-4 w-4" />,
      active: true,
    },
    {
      id: "notifications-settings",
      label: "Notifications",
      to: "/settings/notifications",
      icon: <Bell className="h-4 w-4" />,
    },
  ];

  const handlePasswordSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwBanner(null);
    const local: Record<string, string> = {};
    if (!currentPassword) local.current_password = "Enter your current password.";
    const policyIssue = validatePasswordPolicy(newPassword, {
      email: user?.email,
      fullName: user?.profile.full_name,
    });
    if (policyIssue) local.new_password = policyIssue;
    if (Object.keys(local).length > 0) {
      setPwErrors(local);
      return;
    }

    setPwErrors({});
    setSavingPw(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwBanner(res.message);
      toast.success("Password updated.");
      await loadSessions();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setPwErrors(extractFieldErrors(err));
        toast.error(err.message);
      }
    } finally {
      setSavingPw(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEmailNotice(null);
    const local: Record<string, string> = {};
    if (!newEmail.trim() || !newEmail.includes("@")) {
      local.new_email = "Enter a valid new email address.";
    }
    if (!emailPassword) {
      local.password = "Confirm with your current password.";
    }
    if (Object.keys(local).length > 0) {
      setEmailErrors(local);
      return;
    }

    setEmailErrors({});
    setSavingEmail(true);
    try {
      const res = await changeEmail({ new_email: newEmail.trim(), password: emailPassword });
      setEmailNotice(res.message);
      setNewEmail("");
      setEmailPassword("");
      toast.success("Verification link sent to your new email.");
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 429) {
          emailRate.startCountdown(err.retryAfter ?? 60);
        } else {
          setEmailErrors(extractFieldErrors(err));
          toast.error(err.message);
        }
      }
    } finally {
      setSavingEmail(false);
    }
  };

  const handleRevokeSession = async (session: SessionInfo) => {
    setRevokingId(session.id);
    try {
      await revokeSession(session.id);
      if (session.is_current) {
        setUnauthenticated();
        navigate("/login", { replace: true });
        return;
      }
      setSessions((prev) => prev.filter((item) => item.id !== session.id));
      toast.success("Session revoked.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke session.");
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutEverywhere = async () => {
    setLoggingOutAll(true);
    try {
      await signOutAll();
      toast.success("All sessions signed out.");
      navigate("/login", { replace: true });
    } finally {
      setLoggingOutAll(false);
      setConfirmLogoutAll(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await deleteAccount({
        password: deletePassword,
        cooling_off: coolingOff,
      });
      setUnauthenticated();
      toast.success(res.message);
      navigate("/", { replace: true });
    } catch (err) {
      setConfirmDeleteOpen(false);
      setDeleteError(err instanceof Error ? err.message : "Unable to delete account.");
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <AppLayout
      title="Account & Security"
      description="Manage credentials, pending email changes, signed-in devices, and account deletion."
      navItems={navItems}
      userLabel={user ? `@${user.profile.username}` : "Account"}
      unreadCount={0}
      banner={<VerificationBanner />}
    >
      <div className="space-y-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold">Change password</h2>
              <p className="text-xs text-text-secondary">
                Updating your password signs out all other active devices automatically.
              </p>
            </div>
            {pwBanner ? <InlineAlert tone="success" title={pwBanner} /> : null}
            <form noValidate onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-4">
              <PasswordInput
                label="Current password"
                name="current_password"
                autoComplete="current-password"
                showStrength={false}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                error={pwErrors.current_password}
              />
              <PasswordInput
                label="New password"
                name="new_password"
                autoComplete="new-password"
                showStrength={true}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                error={pwErrors.new_password}
              />
              <Button type="submit" variant="primary" loading={savingPw}>
                Update password
              </Button>
            </form>
          </Card>

          <Card className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold">Email address</h2>
              <p className="text-xs text-text-secondary">
                Current address: <span className="font-mono text-text-primary">{user?.email}</span>.
                Changing it requires verification on the new address before switching.
              </p>
            </div>
            <RateLimitNotice secondsLeft={emailRate.secondsLeft} />
            {emailNotice ? <InlineAlert tone="info" title={emailNotice} /> : null}
            <form noValidate onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-4">
              <Input
                label="New email address"
                type="email"
                name="new_email"
                placeholder="new-email@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                error={emailErrors.new_email}
              />
              <PasswordInput
                label="Confirm with password"
                name="email_confirm_password"
                autoComplete="current-password"
                showStrength={false}
                value={emailPassword}
                onChange={(e) => setEmailPassword(e.target.value)}
                error={emailErrors.password}
              />
              <Button
                type="submit"
                variant="secondary"
                loading={savingEmail}
                disabled={emailRate.secondsLeft > 0}
              >
                Send email confirmation
              </Button>
            </form>
          </Card>
        </div>

        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Active sessions</h2>
              <p className="text-xs text-text-secondary">
                Signed-in browsers holding rotating httpOnly refresh tokens.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setConfirmLogoutAll(true)}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Log out everywhere
            </Button>
          </div>

          {loadingSessions ? (
            <div className="space-y-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-text-muted">No active sessions found.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{session.device}</span>
                      {session.is_current ? <Badge tone="lime">Current session</Badge> : null}
                    </div>
                    <p className="font-mono text-xs text-text-muted">
                      IP {session.ip_address ?? "unknown"} · Last active{" "}
                      {new Date(session.last_active_at).toLocaleString()}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    loading={revokingId === session.id}
                    onClick={() => void handleRevokeSession(session)}
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-4 border-status-danger-border">
          <div className="flex items-start gap-3">
            <Trash2 className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-semibold text-status-danger">Delete account</h2>
              <p className="mt-1 text-sm text-text-secondary">
                Active projects you own must be completed, archived, or transferred first. Leaving
                the 14-day cooling-off option enabled deactivates your account for 14 days before
                permanent anonymization of personal details while preserving team contributions.
              </p>
            </div>
          </div>

          {deleteError ? <InlineAlert tone="danger" title={deleteError} /> : null}

          <div className="max-w-md space-y-4">
            <PasswordInput
              label="Confirm password to delete account"
              name="delete_account_password"
              showStrength={false}
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
            <CheckboxField
              label="Deactivate for 14-day cooling-off period (recommended)"
              checked={coolingOff}
              onCheckedChange={setCoolingOff}
            />
            <Button
              type="button"
              variant="destructive"
              disabled={!deletePassword}
              onClick={() => setConfirmDeleteOpen(true)}
            >
              Delete my account
            </Button>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmLogoutAll}
        onOpenChange={setConfirmLogoutAll}
        title="Sign out of all devices?"
        description="Every active refresh session will be revoked immediately, including this browser."
        confirmLabel="Log out everywhere"
        destructive={true}
        loading={loggingOutAll}
        onConfirm={() => void handleLogoutEverywhere()}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={coolingOff ? "Schedule account deactivation?" : "Permanently anonymize account?"}
        description={
          coolingOff
            ? "Your account will be deactivated right away and scheduled for permanent anonymization after 14 days."
            : "This action removes your personal details immediately and cannot be undone."
        }
        confirmLabel={coolingOff ? "Deactivate account" : "Anonymize now"}
        destructive={true}
        loading={deletingAccount}
        onConfirm={() => void handleConfirmDeleteAccount()}
      />
    </AppLayout>
  );
}

export default SecuritySettingsPage;
