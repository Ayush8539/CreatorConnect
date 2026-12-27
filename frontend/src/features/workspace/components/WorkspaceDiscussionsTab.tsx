import { Megaphone, MessageSquare, Pencil, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge } from "@/shared/components/ui/Badge";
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
import { Drawer } from "@/shared/components/ui/Drawer";
import { EmptyState, InlineAlert } from "@/shared/components/ui/Feedback";
import { Input, SwitchField, Textarea } from "@/shared/components/ui/Inputs";
import { SafeMarkdown } from "@/shared/components/ui/SafeMarkdown";
import { ApiRequestError } from "@/shared/lib/api";

import type { WorkspaceDiscussionDetail, WorkspaceDiscussionSummary } from "../types";
import {
  createWorkspaceDiscussion,
  deleteDiscussionComment,
  deleteWorkspaceDiscussion,
  fetchDiscussionDetail,
  markDiscussionRead,
  postDiscussionComment,
  toggleDiscussionPin,
  updateWorkspaceDiscussion,
} from "../workspaceApi";

interface WorkspaceDiscussionsTabProps {
  projectId: string;
  discussions: WorkspaceDiscussionSummary[];
  discussionsLocked: boolean;
  viewerIsOwner: boolean;
  onRefresh: () => void;
}

export function WorkspaceDiscussionsTab({
  projectId,
  discussions,
  discussionsLocked,
  viewerIsOwner,
  onRefresh,
}: WorkspaceDiscussionsTabProps) {
  const [composeOpen, setComposeOpen] = useState(false);
  const [editingThread, setEditingThread] = useState<WorkspaceDiscussionDetail | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [busy, setBusy] = useState(false);

  const [activeThread, setActiveThread] = useState<WorkspaceDiscussionDetail | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [deleteThreadTarget, setDeleteThreadTarget] = useState<WorkspaceDiscussionDetail | null>(
    null,
  );

  const openCreateModal = () => {
    setEditingThread(null);
    setTitle("");
    setBody("");
    setIsAnnouncement(false);
    setIsPinned(false);
    setComposeOpen(true);
  };

  const openEditModal = (thread: WorkspaceDiscussionDetail) => {
    setEditingThread(thread);
    setTitle(thread.title);
    setBody(thread.body);
    setComposeOpen(true);
  };

  const openThreadDrawer = async (summary: WorkspaceDiscussionSummary) => {
    setLoadingThread(true);
    try {
      const detail = await fetchDiscussionDetail(summary.id);
      setActiveThread(detail);
      if (summary.is_unread) {
        await markDiscussionRead(summary.id);
        setActiveThread((prev) => (prev ? { ...prev, is_unread: false } : prev));
        onRefresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load discussion.");
    } finally {
      setLoadingThread(false);
    }
  };

  const handleSaveThread = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !body.trim() || discussionsLocked) return;
    setBusy(true);
    try {
      if (editingThread) {
        const updated = await updateWorkspaceDiscussion(editingThread.id, {
          title: title.trim(),
          body,
        });
        setActiveThread(updated);
        toast.success("Discussion updated.");
      } else {
        const created = await createWorkspaceDiscussion(projectId, {
          title: title.trim(),
          body,
          is_announcement: viewerIsOwner && isAnnouncement,
          is_pinned: viewerIsOwner && isPinned,
        });
        setActiveThread(created);
        toast.success(isAnnouncement ? "Announcement posted and team notified." : "Thread posted.");
      }
      setComposeOpen(false);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not post thread.");
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePin = async () => {
    if (!activeThread || !viewerIsOwner || discussionsLocked) return;
    setBusy(true);
    try {
      const updated = await toggleDiscussionPin(activeThread.id, !activeThread.is_pinned);
      setActiveThread(updated);
      onRefresh();
      toast.success(updated.is_pinned ? "Pinned thread." : "Unpinned thread.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update pin state.");
    } finally {
      setBusy(false);
    }
  };

  const handlePostReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeThread || !replyText.trim() || discussionsLocked) return;
    setBusy(true);
    try {
      const updated = await postDiscussionComment(activeThread.id, replyText.trim());
      setActiveThread(updated);
      setReplyText("");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not post reply.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (discussionsLocked) return;
    setBusy(true);
    try {
      const updated = await deleteDiscussionComment(commentId);
      setActiveThread(updated);
      onRefresh();
      toast.info("Comment removed.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not delete comment.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteThread = async () => {
    if (!deleteThreadTarget || discussionsLocked) return;
    setBusy(true);
    try {
      await deleteWorkspaceDiscussion(deleteThreadTarget.id);
      toast.info(`Deleted "${deleteThreadTarget.title}".`);
      setDeleteThreadTarget(null);
      setActiveThread(null);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not delete thread.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {discussionsLocked ? (
        <InlineAlert
          tone="info"
          title="Discussions locked"
          description="Workspace discussions are archived or past the 30-day post-completion window."
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-text-primary">Team Discussions</h3>
          <p className="text-xs text-text-secondary">
            Async decision notes, design critiques, and pinned owner announcements.
          </p>
        </div>
        {!discussionsLocked ? (
          <Button type="button" size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New thread
          </Button>
        ) : null}
      </div>

      {discussions.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5" />}
          title="No discussions yet"
          description="Start an async thread to align on architecture, milestones, or weekly demos."
          actionLabel={discussionsLocked ? undefined : "Start discussion"}
          onAction={discussionsLocked ? undefined : openCreateModal}
        />
      ) : (
        <div className="space-y-3">
          {discussions.map((thread) => (
            <Card key={thread.id} interactive className="p-4">
              <button
                type="button"
                onClick={() => void openThreadDrawer(thread)}
                className="flex w-full items-start justify-between gap-4 text-left"
              >
                <div className="flex items-start gap-3">
                  <Avatar name={thread.author_name} src={thread.author_avatar_url} size="sm" />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {thread.is_unread ? (
                        <span
                          aria-label="Unread thread"
                          className="h-2 w-2 rounded-full bg-accent-text"
                        />
                      ) : null}
                      <span className="text-sm font-semibold text-text-primary">
                        {thread.title}
                      </span>
                      {thread.is_announcement ? (
                        <Badge tone="lime">
                          <Megaphone className="mr-1 inline h-3 w-3" aria-hidden="true" />
                          Announcement
                        </Badge>
                      ) : null}
                      {thread.is_pinned ? (
                        <Badge tone="outline">
                          <Pin className="mr-1 inline h-3 w-3" aria-hidden="true" />
                          Pinned
                        </Badge>
                      ) : null}
                    </div>
                    <p className="line-clamp-2 text-xs text-text-secondary">{thread.body}</p>
                    <p className="font-mono text-[11px] text-text-muted">
                      {thread.author_name} · Last activity{" "}
                      {new Date(thread.last_activity_at).toLocaleString()}
                    </p>
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-bg px-2.5 py-1 font-mono text-xs text-text-muted">
                  <MessageSquare className="h-3 w-3" aria-hidden="true" />
                  {thread.comment_count}
                </span>
              </button>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Discussion Modal */}
      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingThread ? "Edit thread" : "New workspace discussion"}</DialogTitle>
            <DialogDescription>
              Use Markdown cleanly for specs, checklists, or owner announcements.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveThread(e)} className="mt-4 space-y-4">
            <Input
              label="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder="e.g. Week 2 architecture checkpoint"
            />
            <MarkdownEditor value={body} onChange={setBody} maxLength={8000} />

            {!editingThread && viewerIsOwner ? (
              <div className="flex flex-wrap gap-6 rounded-lg border border-border bg-bg p-3">
                <SwitchField
                  label="Post as Announcement (notifies all team members)"
                  checked={isAnnouncement}
                  onCheckedChange={setIsAnnouncement}
                />
                <SwitchField label="Pin thread" checked={isPinned} onCheckedChange={setIsPinned} />
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setComposeOpen(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={!title.trim() || !body.trim()}>
                {editingThread ? "Save updates" : "Post thread"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Discussion Detail Drawer */}
      <Drawer
        open={activeThread !== null || loadingThread}
        onOpenChange={(open) => {
          if (!open) setActiveThread(null);
        }}
        title={activeThread ? activeThread.title : "Discussion Thread"}
        description={
          activeThread
            ? `Posted by ${activeThread.author_name} on ${new Date(
                activeThread.created_at,
              ).toLocaleDateString()}`
            : undefined
        }
        side="right"
      >
        {loadingThread || !activeThread ? (
          <p className="py-8 text-sm text-text-muted">Loading thread...</p>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {activeThread.is_announcement ? <Badge tone="lime">Announcement</Badge> : null}
                {activeThread.is_pinned ? <Badge tone="outline">Pinned</Badge> : null}
              </div>

              {!discussionsLocked ? (
                <div className="flex items-center gap-1.5">
                  {viewerIsOwner ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleTogglePin()}
                    >
                      {activeThread.is_pinned ? (
                        <>
                          <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Unpin
                        </>
                      ) : (
                        <>
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                          Pin
                        </>
                      )}
                    </Button>
                  ) : null}
                  {activeThread.can_edit ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditModal(activeThread)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                  ) : null}
                  {activeThread.can_delete ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeleteThreadTarget(activeThread)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-status-danger" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="rounded-lg border border-border bg-bg p-4">
              <SafeMarkdown content={activeThread.body} />
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h4 className="text-sm font-semibold text-text-primary">
                Replies ({activeThread.comments.length})
              </h4>

              {activeThread.comments.length === 0 ? (
                <p className="text-xs text-text-muted">No replies yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {activeThread.comments.map((comment) => (
                    <div
                      key={comment.id}
                      className="rounded-lg border border-border bg-bg p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-text-primary">{comment.author_name}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-text-muted">
                            {new Date(comment.created_at).toLocaleString()}
                          </span>
                          {comment.can_delete && !discussionsLocked ? (
                            <button
                              type="button"
                              aria-label="Delete comment"
                              onClick={() => void handleDeleteComment(comment.id)}
                              className="text-text-muted hover:text-status-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="mt-1.5 text-text-secondary">
                        <SafeMarkdown content={comment.body} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!discussionsLocked ? (
                <form onSubmit={(e) => void handlePostReply(e)} className="space-y-2 pt-2">
                  <Textarea
                    label="Add reply"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="Share feedback or ask a question..."
                  />
                  <Button type="submit" size="sm" loading={busy} disabled={!replyText.trim()}>
                    Post reply
                  </Button>
                </form>
              ) : null}
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteThreadTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteThreadTarget(null);
        }}
        title="Delete discussion thread?"
        description={
          deleteThreadTarget
            ? `Permanently delete "${deleteThreadTarget.title}" and all its replies?`
            : ""
        }
        confirmLabel="Delete thread"
        destructive
        loading={busy}
        onConfirm={() => void handleConfirmDeleteThread()}
      />
    </div>
  );
}
