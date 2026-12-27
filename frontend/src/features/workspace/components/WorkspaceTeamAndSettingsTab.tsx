import {
  Archive,
  ArrowRightLeft,
  CheckCircle2,
  ExternalLink,
  LogOut,
  Play,
  RotateCcw,
  Trash2,
  UserMinus,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { ProjectReviewsSection } from "@/features/admin";
import {
  leaveProject,
  removeProjectMember,
  transferProjectOwnership,
} from "@/features/applications";
import {
  archiveProject,
  completeProject,
  deleteProject,
  fetchProjectDetail,
  restoreProject,
  startProjectWork,
  toggleRoleRecruiting,
  updateProject,
  type ProjectDetail,
  type ProjectRoleItem,
} from "@/features/projects";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { MarkdownEditor } from "@/shared/components/ui/Composites";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { InlineAlert, ProgressBar } from "@/shared/components/ui/Feedback";
import {
  Input,
  PasswordInput,
  SelectField,
  SwitchField,
  Textarea,
} from "@/shared/components/ui/Inputs";
import { ApiRequestError } from "@/shared/lib/api";

import type { WorkspaceMemberSummary, WorkspaceOverview } from "../types";

interface WorkspaceTeamTabProps {
  projectId: string;
  projectTitle: string;
  members: WorkspaceMemberSummary[];
  viewerIsOwner: boolean;
  onRefresh: () => void;
}

export function WorkspaceTeamTab({
  projectId,
  projectTitle,
  members,
  viewerIsOwner,
  onRefresh,
}: WorkspaceTeamTabProps) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMemberSummary | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferPassword, setTransferPassword] = useState("");
  const [leaveOpen, setLeaveOpen] = useState(false);

  const nonOwnerMembers = members.filter((m) => !m.is_owner);

  const handleRemoveMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!removeTarget || !removeReason.trim()) return;
    setBusy(true);
    try {
      await removeProjectMember(projectId, removeTarget.user_id, removeReason.trim());
      toast.success(`Removed ${removeTarget.full_name} from the workspace.`);
      setRemoveTarget(null);
      setRemoveReason("");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not remove member.");
    } finally {
      setBusy(false);
    }
  };

  const handleTransferOwnership = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!transferTargetId || !transferPassword) return;
    setBusy(true);
    try {
      await transferProjectOwnership(projectId, {
        new_owner_id: transferTargetId,
        current_password: transferPassword,
      });
      toast.success("Project ownership transferred.");
      setTransferOpen(false);
      setTransferPassword("");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Ownership transfer failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    try {
      await leaveProject(projectId);
      toast.success(`Left "${projectTitle}".`);
      navigate("/my-projects");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not leave project.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-text-primary">
            Workspace Team ({members.length})
          </h3>
          <p className="text-xs text-text-secondary">
            Active collaborators with assigned roles, open task load, and shared links.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {viewerIsOwner && nonOwnerMembers.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setTransferTargetId(nonOwnerMembers[0]?.user_id ?? "");
                setTransferPassword("");
                setTransferOpen(true);
              }}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Transfer ownership
            </Button>
          ) : null}
          {!viewerIsOwner ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setLeaveOpen(true)}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Leave workspace
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {members.map((m) => (
          <Card key={m.user_id} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Avatar name={m.full_name} src={m.avatar_url} size="md" />
                <div>
                  <Link
                    to={`/u/${m.username}`}
                    className="text-sm font-semibold text-text-primary hover:underline"
                  >
                    {m.full_name}
                  </Link>
                  <p className="font-mono text-xs text-text-muted">@{m.username}</p>
                  {m.headline ? (
                    <p className="mt-0.5 text-xs text-text-secondary">{m.headline}</p>
                  ) : null}
                </div>
              </div>
              <Badge tone={m.is_owner ? "lime" : "neutral"}>
                {m.role_title ?? (m.is_owner ? "Owner" : "Member")}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-text-muted">
              <span className="font-mono">
                Joined {new Date(m.joined_at).toLocaleDateString()} · {m.open_tasks_count} open
                task(s)
              </span>
              {viewerIsOwner && !m.is_owner ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setRemoveReason("");
                    setRemoveTarget(m);
                  }}
                >
                  <UserMinus className="h-3.5 w-3.5 text-status-danger" aria-hidden="true" />
                  Remove
                </Button>
              ) : null}
            </div>

            {Object.keys(m.links).length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(m.links).map(([label, url]) => (
                  <a
                    key={label}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2.5 py-1 text-[11px] font-medium capitalize text-text-primary hover:border-accent-text hover:text-accent-text"
                  >
                    {label}
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : null}
          </Card>
        ))}
      </div>

      <ProjectReviewsSection projectId={projectId} />

      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove collaborator</DialogTitle>
            <DialogDescription>
              {removeTarget
                ? `Remove ${removeTarget.full_name}? Open tasks assigned to them will be unassigned and their role slot will reopen.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleRemoveMember(e)} className="mt-4 space-y-4">
            <Textarea
              label="Removal reason (required)"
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
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                loading={busy}
                disabled={!removeReason.trim()}
              >
                Remove member
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer project ownership</DialogTitle>
            <DialogDescription>
              Select an active member and verify your password to hand off ownership.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleTransferOwnership(e)} className="mt-4 space-y-4">
            <SelectField
              label="New owner"
              value={transferTargetId}
              onValueChange={setTransferTargetId}
              options={nonOwnerMembers.map((m) => ({
                value: m.user_id,
                label: `${m.full_name} (@${m.username})`,
              }))}
            />
            <PasswordInput
              label="Current password"
              showStrength={false}
              value={transferPassword}
              onChange={(e) => setTransferPassword(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTransferOpen(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                loading={busy}
                disabled={!transferTargetId || !transferPassword}
              >
                Transfer ownership
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title="Leave workspace?"
        description={`Leave "${projectTitle}"? Your open tasks will be unassigned and access to this private workspace will end immediately.`}
        confirmLabel="Leave workspace"
        destructive
        loading={busy}
        onConfirm={() => void handleLeave()}
      />
    </div>
  );
}

interface WorkspaceSettingsTabProps {
  overview: WorkspaceOverview;
  onRefresh: () => void;
}

export function WorkspaceSettingsTab({ overview, onRefresh }: WorkspaceSettingsTabProps) {
  const navigate = useNavigate();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");

  const [closeRecruitingOnStart, setCloseRecruitingOnStart] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetchProjectDetail(overview.project_id)
      .then((detail) => {
        setProject(detail);
        setTitle(detail.title);
        setSummary(detail.summary);
        setDescription(detail.description);
        setRepositoryUrl(detail.repository_url ?? "");
        setWebsiteUrl(detail.website_url ?? "");
      })
      .catch(() => setProject(null))
      .finally(() => setLoading(false));
  }, [overview.project_id, overview.project_status]);

  const handleSaveInfo = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!project || !project.can_edit) return;
    setBusy(true);
    try {
      const updated = await updateProject(project.id, {
        title: title.trim(),
        summary: summary.trim(),
        description,
        repository_url: repositoryUrl.trim() || null,
        website_url: websiteUrl.trim() || null,
      });
      setProject(updated);
      toast.success("Project details saved.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not save project info.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRole = async (role: ProjectRoleItem) => {
    if (!project) return;
    setBusy(true);
    try {
      const updated = await toggleRoleRecruiting(project.id, role.id, !role.is_open);
      setProject(updated);
      toast.success(!role.is_open ? `Reopened "${role.title}".` : `Closed "${role.title}".`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update role.");
    } finally {
      setBusy(false);
    }
  };

  const runLifecycle = async (fn: () => Promise<unknown>, successMessage: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(successMessage);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    setBusy(true);
    try {
      await deleteProject(project.id);
      toast.info("Project removed.");
      navigate("/my-projects");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not delete project.");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !project) {
    return <p className="py-8 text-sm text-text-muted">Loading workspace owner settings...</p>;
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-text-primary">Lifecycle &amp; Delivery</h3>
            <StatusPill status={project.status} />
          </div>
          <Button asChild size="sm" variant="outline">
            <Link to={`/projects/${project.id}/applications`}>Review Applications</Link>
          </Button>
        </div>

        {project.status === "open" ? (
          <div className="space-y-3">
            <SwitchField
              label="Close recruiting on remaining open roles when starting build"
              checked={closeRecruitingOnStart}
              onCheckedChange={setCloseRecruitingOnStart}
            />
            <Button
              type="button"
              size="sm"
              loading={busy}
              onClick={() =>
                void runLifecycle(
                  () => startProjectWork(project.id, closeRecruitingOnStart),
                  "Moved project to In progress.",
                )
              }
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start active work
            </Button>
          </div>
        ) : null}

        {project.status === "in_progress" ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => setConfirmCompleteOpen(true)}>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Mark project completed
            </Button>
          </div>
        ) : null}

        {project.status === "archived" ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={busy}
            onClick={() =>
              void runLifecycle(
                () => restoreProject(project.id),
                "Project restored to open recruiting.",
              )
            }
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restore to open
          </Button>
        ) : null}

        {project.status === "completed" ? (
          <InlineAlert
            tone="success"
            title="Project shipped & completed"
            description="Teammates have been prompted to leave peer reviews and add this build to their portfolio. Tasks are read-only while discussions stay open for 30 days."
          />
        ) : null}
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-text-primary">Project Info</h3>
          <Button asChild size="sm" variant="ghost">
            <Link to={`/projects/${project.id}/edit`}>Open full wizard</Link>
          </Button>
        </div>

        <form onSubmit={(e) => void handleSaveInfo(e)} className="space-y-4">
          <Input
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={!project.can_edit}
            maxLength={120}
          />
          <Input
            label="Summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            disabled={!project.can_edit}
            maxLength={240}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Repository URL"
              value={repositoryUrl}
              onChange={(e) => setRepositoryUrl(e.target.value)}
              disabled={!project.can_edit}
            />
            <Input
              label="Website URL"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              disabled={!project.can_edit}
            />
          </div>
          {project.can_edit ? (
            <>
              <MarkdownEditor
                label="Full description"
                value={description}
                onChange={setDescription}
              />
              <Button type="submit" size="sm" loading={busy}>
                Save project changes
              </Button>
            </>
          ) : null}
        </form>
      </Card>

      <Card className="space-y-4 p-5">
        <h3 className="text-base font-semibold text-text-primary">Roles &amp; Recruiting</h3>
        <div className="space-y-3">
          {project.roles.map((role) => (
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
                  {project.status === "open" || project.status === "in_progress" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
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
      </Card>

      <Card className="space-y-3 border-status-danger/40 p-5">
        <h3 className="text-base font-semibold text-status-danger">Danger Zone</h3>
        <p className="text-xs text-text-secondary">
          Archiving hides this listing from discovery and notifies pending applicants. Projects
          without active collaborators can be permanently removed.
        </p>
        <div className="flex flex-wrap gap-2">
          {project.status === "open" || project.status === "in_progress" ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setConfirmArchiveOpen(true)}
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              Archive project
            </Button>
          ) : null}
          {overview.members.length <= 1 ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete project
            </Button>
          ) : null}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmCompleteOpen}
        onOpenChange={setConfirmCompleteOpen}
        title="Complete project?"
        description={
          overview.open_tasks_count > 0
            ? `${overview.open_tasks_count} open task(s) still remain on the board. Completing locks tasks read-only and notifies every collaborator to review teammates and add this shipped project to their portfolio.`
            : "Completing locks tasks read-only, closes recruiting, and sends portfolio & review prompts to your team."
        }
        confirmLabel="Confirm completion"
        loading={busy}
        onConfirm={() => {
          setConfirmCompleteOpen(false);
          void runLifecycle(
            () => completeProject(project.id, true),
            "Project marked completed and team notified!",
          );
        }}
      />

      <ConfirmDialog
        open={confirmArchiveOpen}
        onOpenChange={setConfirmArchiveOpen}
        title="Archive project?"
        description="Hides listing from discovery, closes roles, and cancels pending applications."
        confirmLabel="Archive project"
        destructive
        loading={busy}
        onConfirm={() => {
          setConfirmArchiveOpen(false);
          void runLifecycle(() => archiveProject(project.id), "Project archived.");
        }}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete project?"
        description="Permanently deletes this member-free project."
        confirmLabel="Delete project"
        destructive
        loading={busy}
        onConfirm={() => void handleDeleteProject()}
      />
    </div>
  );
}
