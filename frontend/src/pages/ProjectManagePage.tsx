import {
  Archive,
  ArrowLeft,
  ArrowRightLeft,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  Mail,
  Pencil,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  cancelInvitation,
  fetchProjectInvitations,
  fetchProjectMembers,
  removeProjectMember,
  transferProjectOwnership,
  type InvitationListResponse,
  type ProjectMemberDetail,
  type ProjectMembersListResponse,
} from "@/features/applications";
import { useAuthStore, VerificationBanner } from "@/features/auth";
import {
  archiveProject,
  completeProject,
  deleteProject,
  fetchProjectDashboard,
  publishProject,
  restoreProject,
  startProjectWork,
  toggleRoleRecruiting,
  unpublishProject,
  type ProjectOwnerDashboard,
  type ProjectRoleItem,
} from "@/features/projects";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { StatTile, Timeline } from "@/shared/components/ui/DataDisplay";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { ErrorState, InlineAlert, ProgressBar } from "@/shared/components/ui/Feedback";
import { PasswordInput, SelectField, SwitchField, Textarea } from "@/shared/components/ui/Inputs";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";

export function ProjectManagePage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [dashboard, setDashboard] = useState<ProjectOwnerDashboard | null>(null);
  const [teamRoster, setTeamRoster] = useState<ProjectMembersListResponse | null>(null);
  const [sentInvitations, setSentInvitations] = useState<InvitationListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [closeRecruitingOnStart, setCloseRecruitingOnStart] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<ProjectMemberDetail | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferPassword, setTransferPassword] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, membersData, invitesData] = await Promise.all([
        fetchProjectDashboard(id),
        fetchProjectMembers(id).catch(() => null),
        fetchProjectInvitations(id).catch(() => null),
      ]);
      setDashboard(data);
      setTeamRoster(membersData && Array.isArray(membersData.members) ? membersData : null);
      setSentInvitations(invitesData && Array.isArray(invitesData.items) ? invitesData : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load project dashboard.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const runTransition = async (fn: () => Promise<unknown>, successMessage: string) => {
    setBusyAction(true);
    try {
      await fn();
      toast.success(successMessage);
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update project status.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleRole = async (role: ProjectRoleItem) => {
    if (!dashboard) return;
    await runTransition(
      () => toggleRoleRecruiting(dashboard.project.id, role.id, !role.is_open),
      role.is_open ? `Closed "${role.title}".` : `Reopened "${role.title}".`,
    );
  };

  const handleDeleteProject = async () => {
    if (!dashboard) return;
    setBusyAction(true);
    try {
      await deleteProject(dashboard.project.id);
      toast.success("Project deleted.");
      navigate("/my-projects", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete project.");
    } finally {
      setBusyAction(false);
      setConfirmDeleteOpen(false);
    }
  };

  const navItems: AppNavItem[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      to: "/dashboard",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: "projects",
      label: "My Projects",
      to: "/my-projects",
      icon: <FolderKanban className="h-4 w-4" />,
      active: true,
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
      label: "Security",
      to: "/settings/security",
      icon: <ShieldCheck className="h-4 w-4" />,
    },
  ];

  const handleConfirmRemoveMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!proj || !removeTarget || !removeReason.trim()) return;
    setBusyAction(true);
    try {
      await removeProjectMember(proj.id, removeTarget.user_id, removeReason.trim());
      toast.success(`Removed ${removeTarget.full_name} from the team.`);
      setRemoveTarget(null);
      setRemoveReason("");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove member.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmTransferOwnership = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!proj || !transferTargetId || !transferPassword) return;
    setBusyAction(true);
    try {
      await transferProjectOwnership(proj.id, {
        new_owner_id: transferTargetId,
        current_password: transferPassword,
      });
      toast.success("Ownership transferred cleanly.");
      setTransferOpen(false);
      setTransferPassword("");
      navigate(`/projects/${proj.slug}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ownership transfer failed.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelInvite = async (invitationId: string) => {
    setBusyAction(true);
    try {
      await cancelInvitation(invitationId);
      toast.info("Cancelled pending invitation.");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel invitation.");
    } finally {
      setBusyAction(false);
    }
  };

  const proj = dashboard?.project;
  const activeNonOwnerMembers = (teamRoster?.members ?? []).filter((m) => !m.is_owner);

  return (
    <AppLayout
      title={proj ? `Manage: ${proj.title}` : "Manage Project"}
      description="Track applications, manage collaborator slots, and transition project lifecycle status."
      navItems={navItems}
      userLabel={user ? `@${user.profile.username}` : "Account"}
      unreadCount={0}
      banner={<VerificationBanner />}
      primaryAction={
        proj ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm">
              <Link to={`/workspace/${proj.id}`}>
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                Open Workspace
              </Link>
            </Button>
            <Button asChild size="sm" variant="secondary">
              <Link to={`/projects/${proj.id}/applications`}>
                <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                Applications ({dashboard?.applications_by_status.pending ?? 0})
              </Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link to={`/projects/${proj.slug}`}>
                View page
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
            {proj.can_edit ? (
              <Button asChild variant="secondary" size="sm">
                <Link to={`/projects/${proj.id}/edit`}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit wizard
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost" size="sm">
              <Link to="/my-projects">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                My projects
              </Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-[20px]" />
          <Skeleton className="h-64 w-full rounded-[20px]" />
        </div>
      ) : error || !dashboard || !proj ? (
        <ErrorState
          title="Could not open project dashboard"
          description={error ?? "Project dashboard unavailable."}
          onRetry={() => void loadDashboard()}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="Pending Applications"
              value={dashboard.applications_by_status.pending ?? 0}
              hint={`${dashboard.applications_by_status.accepted ?? 0} accepted total`}
              accent
            />
            <StatTile
              label="Role Slots Filled"
              value={`${dashboard.filled_slots}/${dashboard.total_slots}`}
              hint={`${dashboard.open_roles_count} open role(s)`}
            />
            <StatTile label="Team Size" value={dashboard.members.length} hint="Includes owner" />
            <StatTile
              label="Open Tasks"
              value={dashboard.open_tasks_count}
              hint="Workspace tasks remaining"
            />
          </div>

          <Card className="space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-semibold text-text-primary">Lifecycle Controls</h2>
                <StatusPill status={proj.status} />
              </div>
              <span className="font-mono text-xs text-text-muted">Slug: /{proj.slug}</span>
            </div>

            {proj.status === "draft" ? (
              <div className="space-y-3">
                {!proj.can_publish || !user?.is_verified ? (
                  <InlineAlert
                    tone="warning"
                    title="Draft not ready to publish"
                    description="Finish missing items in the Edit Wizard and verify your email before publishing."
                  />
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    loading={busyAction}
                    disabled={!proj.can_publish || !user?.is_verified}
                    onClick={() =>
                      void runTransition(
                        () => publishProject(proj.id),
                        "Project published and opened for recruiting!",
                      )
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Publish project
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete draft
                  </Button>
                </div>
              </div>
            ) : null}

            {proj.status === "open" ? (
              <div className="space-y-4">
                <SwitchField
                  label="Close recruiting on open roles when starting active build"
                  checked={closeRecruitingOnStart}
                  onCheckedChange={setCloseRecruitingOnStart}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    loading={busyAction}
                    onClick={() =>
                      void runTransition(
                        () => startProjectWork(proj.id, closeRecruitingOnStart),
                        "Project transitioned to In Progress.",
                      )
                    }
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Start active work
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    loading={busyAction}
                    onClick={() =>
                      void runTransition(
                        () => unpublishProject(proj.id),
                        "Returned project to draft status.",
                      )
                    }
                  >
                    Unpublish to draft
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmArchiveOpen(true)}
                  >
                    <Archive className="h-4 w-4" aria-hidden="true" />
                    Archive project
                  </Button>
                  {dashboard.members.length <= 1 ? (
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => setConfirmDeleteOpen(true)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete project
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {proj.status === "in_progress" ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  loading={busyAction}
                  onClick={() => setConfirmCompleteOpen(true)}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Mark completed
                </Button>
                <Button type="button" variant="outline" onClick={() => setConfirmArchiveOpen(true)}>
                  <Archive className="h-4 w-4" aria-hidden="true" />
                  Archive project
                </Button>
              </div>
            ) : null}

            {proj.status === "archived" ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  loading={busyAction}
                  onClick={() =>
                    void runTransition(
                      () => restoreProject(proj.id),
                      "Project restored to open recruiting.",
                    )
                  }
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Restore to open
                </Button>
                {dashboard.members.length <= 1 ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete project
                  </Button>
                ) : null}
              </div>
            ) : null}

            {proj.status === "completed" ? (
              <InlineAlert
                tone="success"
                title="Shipped project locked cleanly"
                description={`Marked completed on ${
                  proj.completed_at ? new Date(proj.completed_at).toLocaleDateString() : "record"
                }. Collaborators can now reference this build in their portfolios.`}
              />
            ) : null}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="space-y-4 p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-text-primary">Roles & Recruiting</h2>
                {proj.can_edit ? (
                  <Link
                    to={`/projects/${proj.id}/edit`}
                    className="text-xs font-medium text-accent-text hover:underline"
                  >
                    Edit roles
                  </Link>
                ) : null}
              </div>
              {proj.roles.length === 0 ? (
                <p className="text-sm text-text-muted">No roles defined yet.</p>
              ) : (
                <div className="space-y-3">
                  {proj.roles.map((role) => (
                    <div key={role.id} className="space-y-2 rounded-lg border border-border p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-text-primary">{role.title}</p>
                          <p className="font-mono text-xs text-text-muted">
                            {role.filled_count} / {role.slots} filled
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={role.is_open ? "lime" : "neutral"}>
                            {role.is_open ? "Open" : "Closed"}
                          </Badge>
                          {proj.status === "open" || proj.status === "in_progress" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyAction}
                              onClick={() => void handleToggleRole(role)}
                            >
                              {role.is_open ? "Close" : "Reopen"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <ProgressBar value={role.filled_count} max={role.slots} />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-text-primary">Application Breakdown</h2>
                <Button asChild size="sm" variant="secondary">
                  <Link to={`/projects/${proj.id}/applications`}>Open Applications Manager</Link>
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(["pending", "accepted", "rejected", "withdrawn"] as const).map((key) => (
                  <div key={key} className="rounded-lg border border-border bg-bg p-3 text-center">
                    <p className="font-mono text-[11px] uppercase text-text-muted">{key}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-text-primary">
                      {dashboard.applications_by_status[key] ?? 0}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <h3 className="text-sm font-semibold text-text-primary">
                  Team Roster ({teamRoster?.members.length ?? dashboard.members.length})
                </h3>
                {activeNonOwnerMembers.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setTransferTargetId(activeNonOwnerMembers[0]?.user_id ?? "");
                      setTransferPassword("");
                      setTransferOpen(true);
                    }}
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Transfer ownership
                  </Button>
                ) : null}
              </div>

              <ul className="space-y-2.5">
                {(teamRoster?.members ?? []).map((m) => (
                  <li
                    key={m.user_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg/50 px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar name={m.full_name} src={m.avatar_url} size="sm" />
                      <div>
                        <Link
                          to={`/u/${m.username}`}
                          className="font-medium text-text-primary hover:underline"
                        >
                          {m.full_name}
                        </Link>
                        <p className="font-mono text-[11px] text-text-muted">
                          Joined {new Date(m.joined_at).toLocaleDateString()} · {m.open_tasks_count}{" "}
                          open task(s)
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={m.is_owner ? "lime" : "neutral"}>
                        {m.role_title ?? (m.is_owner ? "Owner" : "Member")}
                      </Badge>
                      {!m.is_owner ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyAction}
                          onClick={() => {
                            setRemoveReason("");
                            setRemoveTarget(m);
                          }}
                        >
                          <UserMinus
                            className="h-3.5 w-3.5 text-status-danger"
                            aria-hidden="true"
                          />
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card className="space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-accent-text" aria-hidden="true" />
                <h2 className="text-base font-semibold text-text-primary">
                  Sent Invitations ({sentInvitations?.counts?.all ?? 0})
                </h2>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/people">Find creators to invite</Link>
              </Button>
            </div>
            {!sentInvitations || (sentInvitations.items ?? []).length === 0 ? (
              <p className="text-sm text-text-muted">
                No direct invitations sent from this project yet. Invite creators from the People
                directory.
              </p>
            ) : (
              <div className="space-y-2.5">
                {sentInvitations.items.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-bg/50 px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar name={inv.invitee_name} src={inv.invitee_avatar_url} size="sm" />
                      <div>
                        <Link
                          to={`/u/${inv.invitee_username}`}
                          className="font-medium text-text-primary hover:underline"
                        >
                          {inv.invitee_name}
                        </Link>
                        <p className="font-mono text-xs text-text-muted">
                          Role: {inv.role_title} · Expires{" "}
                          {new Date(inv.expires_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill status={inv.status} />
                      {inv.status === "pending" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyAction}
                          onClick={() => void handleCancelInvite(inv.id)}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4 p-6">
            <h2 className="text-base font-semibold text-text-primary">Recent Activity</h2>
            {dashboard.recent_activity.length === 0 ? (
              <p className="text-sm text-text-muted">No project events logged yet.</p>
            ) : (
              <Timeline
                events={dashboard.recent_activity.map((ev) => ({
                  id: ev.id,
                  timestamp: new Date(ev.created_at).toLocaleString(),
                  title: ev.summary,
                  detail: ev.actor_name ? `by ${ev.actor_name}` : undefined,
                }))}
              />
            )}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={confirmCompleteOpen}
        onOpenChange={setConfirmCompleteOpen}
        title="Complete project?"
        description={
          dashboard && dashboard.open_tasks_count > 0
            ? `${dashboard.open_tasks_count} open task(s) remain. Completing locks editing and notifies collaborators to submit reviews and portfolio entries.`
            : "Marking completed locks project edits, closes recruiting, and notifies your team."
        }
        confirmLabel="Mark completed"
        loading={busyAction}
        onConfirm={() => {
          setConfirmCompleteOpen(false);
          if (proj) {
            void runTransition(() => completeProject(proj.id, true), "Project marked completed!");
          }
        }}
      />

      <ConfirmDialog
        open={confirmArchiveOpen}
        onOpenChange={setConfirmArchiveOpen}
        title="Archive project?"
        description="Archiving hides this project from public discovery, closes open roles, and cancels pending applications with notifications."
        confirmLabel="Archive project"
        destructive
        loading={busyAction}
        onConfirm={() => {
          setConfirmArchiveOpen(false);
          if (proj) {
            void runTransition(() => archiveProject(proj.id), "Project archived.");
          }
        }}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete project?"
        description="This permanently hides the draft or member-free project from CreatorConnect."
        confirmLabel="Delete project"
        destructive
        loading={busyAction}
        onConfirm={() => void handleDeleteProject()}
      />

      {/* Remove Member Dialog (Required Reason) */}
      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove team member</DialogTitle>
            <DialogDescription>
              {removeTarget
                ? `Remove ${removeTarget.full_name} from "${proj?.title}"? Their ${removeTarget.open_tasks_count} open task(s) will be unassigned and their role slot will reopen.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmRemoveMember(e)} className="mt-4 space-y-4">
            <Textarea
              label="Reason for removal (required)"
              placeholder="Explain why the collaborator is being removed (delivered in notification)..."
              rows={3}
              maxLength={500}
              value={removeReason}
              onChange={(e) => setRemoveReason(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRemoveTarget(null)}
                disabled={busyAction}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                loading={busyAction}
                disabled={!removeReason.trim()}
              >
                Remove member
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer Ownership Dialog (Password Verification) */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer project ownership</DialogTitle>
            <DialogDescription>
              Assign an active collaborator as the new project owner. You will remain on the team as
              a standard collaborator. Enter your current password to confirm.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmTransferOwnership(e)} className="mt-4 space-y-4">
            <SelectField
              label="New project owner"
              value={transferTargetId}
              onValueChange={setTransferTargetId}
              options={activeNonOwnerMembers.map((m) => ({
                value: m.user_id,
                label: `${m.full_name} (@${m.username})`,
              }))}
            />
            <PasswordInput
              label="Confirm your password"
              showStrength={false}
              value={transferPassword}
              onChange={(e) => setTransferPassword(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTransferOpen(false)}
                disabled={busyAction}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                loading={busyAction}
                disabled={!transferTargetId || !transferPassword}
              >
                Transfer ownership
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

export default ProjectManagePage;
