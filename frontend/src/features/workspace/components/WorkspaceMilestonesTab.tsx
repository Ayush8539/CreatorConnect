import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Flag,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { EmptyState, InlineAlert, ProgressBar } from "@/shared/components/ui/Feedback";
import { Input, Textarea } from "@/shared/components/ui/Inputs";
import { ApiRequestError } from "@/shared/lib/api";

import type { WorkspaceMilestone } from "../types";
import {
  createWorkspaceMilestone,
  deleteWorkspaceMilestone,
  reorderWorkspaceMilestones,
  updateWorkspaceMilestone,
} from "../workspaceApi";

interface WorkspaceMilestonesTabProps {
  projectId: string;
  milestones: WorkspaceMilestone[];
  isReadOnly: boolean;
  onRefresh: () => void;
}

export function WorkspaceMilestonesTab({
  projectId,
  milestones,
  isReadOnly,
  onRefresh,
}: WorkspaceMilestonesTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkspaceMilestone | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceMilestone | null>(null);

  const openCreateModal = () => {
    setEditing(null);
    setTitle("");
    setDescription("");
    setDueDate("");
    setModalOpen(true);
  };

  const openEditModal = (milestone: WorkspaceMilestone) => {
    setEditing(milestone);
    setTitle(milestone.title);
    setDescription(milestone.description ?? "");
    setDueDate(milestone.due_date ?? "");
    setModalOpen(true);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || isReadOnly) return;
    setBusy(true);
    try {
      if (editing) {
        await updateWorkspaceMilestone(editing.id, {
          title: title.trim(),
          description: description.trim() || null,
          due_date: dueDate || null,
        });
        toast.success(`Updated milestone "${title.trim()}".`);
      } else {
        await createWorkspaceMilestone(projectId, {
          title: title.trim(),
          description: description.trim() || null,
          due_date: dueDate || null,
        });
        toast.success(`Created milestone "${title.trim()}".`);
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not save milestone.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDone = async (milestone: WorkspaceMilestone) => {
    if (isReadOnly) return;
    const nextStatus = milestone.status === "done" ? "open" : "done";
    setBusy(true);
    try {
      await updateWorkspaceMilestone(milestone.id, { status: nextStatus });
      toast.success(
        nextStatus === "done"
          ? `Marked "${milestone.title}" done.`
          : `Reopened "${milestone.title}".`,
      );
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update milestone.");
    } finally {
      setBusy(false);
    }
  };

  const handleMoveOrder = async (index: number, delta: -1 | 1) => {
    if (isReadOnly) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= milestones.length) return;
    const orderedIds = milestones.map((m) => m.id);
    const [moved] = orderedIds.splice(index, 1);
    if (!moved) return;
    orderedIds.splice(nextIndex, 0, moved);

    setBusy(true);
    try {
      await reorderWorkspaceMilestones(projectId, orderedIds);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not reorder milestones.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isReadOnly) return;
    setBusy(true);
    try {
      await deleteWorkspaceMilestone(deleteTarget.id);
      toast.info(`Deleted milestone "${deleteTarget.title}".`);
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not delete milestone.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-text-primary">Project Milestones</h3>
          <p className="text-xs text-text-secondary">
            Group tasks under release checkpoints and track completion automatically.
          </p>
        </div>
        {!isReadOnly ? (
          <Button type="button" size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New milestone
          </Button>
        ) : null}
      </div>

      {milestones.length === 0 ? (
        <EmptyState
          icon={<Flag className="h-5 w-5" />}
          title="No milestones defined yet"
          description="Create your first project milestone to group upcoming Kanban tasks."
          actionLabel={isReadOnly ? undefined : "Create milestone"}
          onAction={isReadOnly ? undefined : openCreateModal}
        />
      ) : (
        <div className="space-y-4">
          {milestones.map((ms, idx) => (
            <Card key={ms.id} className="space-y-4 p-5">
              {ms.suggest_complete && !isReadOnly ? (
                <InlineAlert
                  tone="success"
                  title="All linked tasks are done!"
                  description={`Every task linked to "${ms.title}" is completed. Ready to mark this milestone done?`}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleToggleDone(ms)}
                    >
                      Mark milestone done
                    </Button>
                  }
                />
              ) : null}

              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-semibold text-text-primary">{ms.title}</h4>
                    <Badge tone={ms.status === "done" ? "success" : "lime"}>
                      {ms.status === "done" ? "Completed" : "Open"}
                    </Badge>
                    {ms.is_overdue ? <Badge tone="danger">Overdue</Badge> : null}
                  </div>
                  {ms.description ? (
                    <p className="text-sm text-text-secondary">{ms.description}</p>
                  ) : null}
                  <p className="font-mono text-xs text-text-muted">
                    {ms.done_tasks} / {ms.total_tasks} tasks done
                    {ms.due_date ? ` · Due ${ms.due_date}` : " · No due date"}
                  </p>
                </div>

                {!isReadOnly ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Move ${ms.title} up`}
                      disabled={busy || idx === 0}
                      onClick={() => void handleMoveOrder(idx, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Move ${ms.title} down`}
                      disabled={busy || idx === milestones.length - 1}
                      onClick={() => void handleMoveOrder(idx, 1)}
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => openEditModal(ms)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={ms.status === "done" ? "secondary" : "primary"}
                      disabled={busy}
                      onClick={() => void handleToggleDone(ms)}
                    >
                      {ms.status === "done" ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Mark done
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Delete ${ms.title}`}
                      onClick={() => setDeleteTarget(ms)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-status-danger" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>

              <ProgressBar value={ms.done_tasks} max={Math.max(1, ms.total_tasks)} />
            </Card>
          ))}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit milestone" : "Create milestone"}</DialogTitle>
            <DialogDescription>
              Set a clear checkpoint title and optional target due date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
            <Input
              label="Milestone title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="e.g. Beta Feature Complete"
            />
            <Input
              label="Target due date (optional)"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            <Textarea
              label="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              rows={3}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setModalOpen(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={!title.trim()}>
                {editing ? "Save milestone" : "Create milestone"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete milestone?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.title}"? Linked tasks remain on the Kanban board with no milestone assigned.`
            : ""
        }
        confirmLabel="Delete milestone"
        destructive
        loading={busy}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
