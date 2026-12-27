import { MailPlus, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { SelectField, Textarea } from "@/shared/components/ui/Inputs";
import { ApiRequestError } from "@/shared/lib/api";

import { createProjectInvitation, fetchInvitableProjects } from "../applicationsApi";
import type { InvitableProjectOption } from "../types";

export interface InviteCandidate {
  userId: string;
  fullName: string;
  username: string;
  headline?: string | null;
}

interface InviteContributorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidate: InviteCandidate | null;
  preselectedProjectId?: string;
  onInvited?: () => void;
}

export function InviteContributorModal({
  open,
  onOpenChange,
  candidate,
  preselectedProjectId,
  onInvited,
}: InviteContributorModalProps) {
  const [projects, setProjects] = useState<InvitableProjectOption[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoadingProjects(true);
    fetchInvitableProjects()
      .then((list) => {
        setProjects(list);
        const preferred =
          (preselectedProjectId
            ? list.find((p) => p.project_id === preselectedProjectId)
            : undefined) ?? list[0];
        if (preferred) {
          setSelectedProjectId(preferred.project_id);
          setSelectedRoleId(preferred.roles[0]?.role_id ?? "");
        } else {
          setSelectedProjectId("");
          setSelectedRoleId("");
        }
      })
      .catch((err) => {
        setProjects([]);
        setError(err instanceof Error ? err.message : "Could not load your open projects.");
      })
      .finally(() => setLoadingProjects(false));
  }, [open, preselectedProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.project_id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const handleProjectChange = (nextProjectId: string) => {
    setSelectedProjectId(nextProjectId);
    const nextProj = projects.find((p) => p.project_id === nextProjectId);
    setSelectedRoleId(nextProj?.roles[0]?.role_id ?? "");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!candidate || !selectedProjectId || !selectedRoleId) return;

    setSubmitting(true);
    setError(null);
    try {
      await createProjectInvitation(selectedProjectId, {
        invitee_id: candidate.userId,
        role_id: selectedRoleId,
        message: message.trim() || null,
      });
      toast.success(`Invitation sent to ${candidate.fullName}.`);
      setMessage("");
      onOpenChange(false);
      onInvited?.();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : "Could not send project invitation.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!candidate) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Badge tone="lime">
              <MailPlus className="mr-1 inline h-3 w-3" aria-hidden="true" />
              Direct Invite
            </Badge>
            <span className="font-mono text-xs text-text-muted">@{candidate.username}</span>
          </div>
          <DialogTitle>Invite {candidate.fullName}</DialogTitle>
          <DialogDescription>
            Invitations stay active for 14 days and deliver both an in-app alert and email.
          </DialogDescription>
        </DialogHeader>

        {loadingProjects ? (
          <p className="py-6 text-sm text-text-muted">Loading your open projects...</p>
        ) : projects.length === 0 ? (
          <div className="mt-4 space-y-4">
            <InlineAlert
              tone="info"
              title="No open roles available to invite into"
              description="Publish a project with at least one open unfilled role before sending direct invitations."
            />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button asChild onClick={() => onOpenChange(false)}>
                <Link to="/projects/new">Create a project</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
            {error ? (
              <InlineAlert tone="danger" title="Invite blocked" description={error} />
            ) : null}

            <SelectField
              label="Project"
              value={selectedProjectId}
              onValueChange={handleProjectChange}
              options={projects.map((p) => ({ value: p.project_id, label: p.title }))}
            />

            <SelectField
              label="Open Role"
              value={selectedRoleId}
              onValueChange={setSelectedRoleId}
              options={(activeProject?.roles ?? []).map((r) => ({
                value: r.role_id,
                label: `${r.title} (${r.filled_count}/${r.slots} filled)`,
              }))}
            />

            <Textarea
              label="Personal message (optional)"
              placeholder="Explain why you'd like to collaborate and what the role owns..."
              rows={4}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={submitting}
                disabled={!selectedProjectId || !selectedRoleId}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Send invitation
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
