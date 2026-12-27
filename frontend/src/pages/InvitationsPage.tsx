import { Check, Clock, ExternalLink, Mail, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  acceptInvitation,
  declineInvitation,
  fetchMyInvitations,
  type InvitationItem,
  type InvitationStatus,
} from "@/features/applications";
import { useDocumentMeta } from "@/features/profile";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState, InlineAlert } from "@/shared/components/ui/Feedback";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";
import { ApiRequestError } from "@/shared/lib/api";
import { cn } from "@/shared/lib/cn";

const INVITE_TABS: { id: "all" | InvitationStatus; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "accepted", label: "Accepted" },
  { id: "declined", label: "Declined" },
  { id: "expired", label: "Expired" },
  { id: "all", label: "All" },
];

function formatExpiryLabel(expiresAtIso: string): string {
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (days <= 0) return "Expired";
  if (days === 1) return "Expires in 1 day";
  return `Expires in ${days} days`;
}

export function InvitationsPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"all" | InvitationStatus>("pending");
  const [items, setItems] = useState<InvitationItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<InvitationItem | null>(null);

  useDocumentMeta({
    title: "Invitations — CreatorConnect",
    description: "Respond to direct invitations from project owners.",
  });

  const loadInvitations = useCallback(async (tab: "all" | InvitationStatus) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyInvitations(tab === "all" ? undefined : tab);
      setItems(data.items);
      setCounts(data.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load invitations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInvitations(activeTab);
  }, [activeTab, loadInvitations]);

  const handleAccept = async (invite: InvitationItem) => {
    setBusyId(invite.id);
    setActionError(null);
    try {
      await acceptInvitation(invite.id);
      toast.success(`Joined "${invite.project_title}" as ${invite.role_title}!`);
      await loadInvitations(activeTab);
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : "Could not accept this invitation.";
      setActionError(msg);
      toast.error(msg);
      await loadInvitations(activeTab);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDecline = async () => {
    if (!declineTarget) return;
    setBusyId(declineTarget.id);
    setActionError(null);
    try {
      await declineInvitation(declineTarget.id);
      toast.info(`Declined invitation for "${declineTarget.project_title}".`);
      setDeclineTarget(null);
      await loadInvitations(activeTab);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : "Could not decline invitation.";
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppLayout
      title="Invitations"
      description="Respond to direct team invites sent to your profile."
      primaryAction={
        <Button asChild size="sm" variant="secondary">
          <Link to="/applications">My applications</Link>
        </Button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-1 border-b border-border">
          {INVITE_TABS.map((tab) => {
            const count = counts[tab.id] ?? 0;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative -mb-px inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "border-accent-text text-text-primary"
                    : "border-transparent text-text-muted hover:text-text-primary",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                    isActive
                      ? "bg-accent-soft text-accent-text"
                      : "bg-surface-muted text-text-muted",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {error ? (
          <InlineAlert tone="danger" title="Error loading invitations" description={error} />
        ) : null}
        {actionError ? (
          <InlineAlert
            tone="warning"
            title="Could not complete response"
            description={actionError}
          />
        ) : null}

        {loading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Mail className="h-5 w-5" />}
            title={
              activeTab === "pending" ? "No pending invitations" : "No invitations in this view"
            }
            description="Keep 'Open to collaborate' enabled on your profile so project owners can invite you directly."
            actionLabel="Browse projects"
            onAction={() => navigate("/projects")}
          />
        ) : (
          <div className="space-y-4">
            {items.map((invite) => (
              <article key={invite.id} className="cc-saas-card space-y-4 rounded-[22px] p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <Avatar name={invite.inviter_name} src={invite.inviter_avatar_url} size="md" />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/projects/${invite.project_slug}`}
                          className="text-base font-semibold tracking-tight text-text-primary hover:text-accent-text"
                        >
                          {invite.project_title}
                        </Link>
                        <Badge tone="outline">{invite.role_title}</Badge>
                        <StatusPill status={invite.status} />
                      </div>
                      <p className="text-xs text-text-secondary">
                        Invited by{" "}
                        <Link
                          to={`/u/${invite.inviter_username}`}
                          className="font-medium text-text-primary hover:underline"
                        >
                          {invite.inviter_name} (@{invite.inviter_username})
                        </Link>
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {invite.status === "pending"
                            ? formatExpiryLabel(invite.expires_at)
                            : `Updated ${new Date(invite.responded_at ?? invite.created_at).toLocaleDateString()}`}
                        </span>
                        <span>
                          Slots {invite.role_filled_count}/{invite.role_slots}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="ghost">
                      <Link to={`/projects/${invite.project_slug}`}>
                        Inspect role
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                    {invite.status === "pending" ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busyId === invite.id}
                          onClick={() => setDeclineTarget(invite)}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Decline
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          loading={busyId === invite.id}
                          onClick={() => void handleAccept(invite)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Accept & join
                        </Button>
                      </>
                    ) : null}
                    {invite.status === "accepted" ? (
                      <Button asChild size="sm" variant="primary">
                        <Link to={`/workspace/${invite.project_id}`}>Go to workspace</Link>
                      </Button>
                    ) : null}
                  </div>
                </div>

                {invite.message ? (
                  <p className="rounded-xl bg-surface-muted/50 px-4 py-3 text-sm leading-relaxed text-text-secondary">
                    “{invite.message}”
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={declineTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeclineTarget(null);
        }}
        title="Decline invitation?"
        description={
          declineTarget
            ? `Decline ${declineTarget.inviter_name}'s invitation to join "${declineTarget.project_title}" as ${declineTarget.role_title}?`
            : ""
        }
        confirmLabel="Decline invitation"
        loading={busyId !== null}
        onConfirm={() => void handleConfirmDecline()}
      />
    </AppLayout>
  );
}

export default InvitationsPage;
