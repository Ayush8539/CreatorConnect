import { ArrowRight, ExternalLink, FolderKanban, Send, Undo2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  fetchMyApplications,
  withdrawApplication,
  type ApplicationItem,
  type ApplicationStatus,
} from "@/features/applications";
import { useDocumentMeta } from "@/features/profile";
import { Badge, SkillChip, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState, InlineAlert } from "@/shared/components/ui/Feedback";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";
import { ApiRequestError } from "@/shared/lib/api";
import { cn } from "@/shared/lib/cn";

const STATUS_TABS: { id: "all" | ApplicationStatus; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "accepted", label: "Accepted" },
  { id: "rejected", label: "Rejected" },
  { id: "withdrawn", label: "Withdrawn" },
  { id: "all", label: "All" },
];

export function MyApplicationsPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"all" | ApplicationStatus>("pending");
  const [items, setItems] = useState<ApplicationItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<ApplicationItem | null>(null);
  const [busyWithdraw, setBusyWithdraw] = useState(false);

  useDocumentMeta({
    title: "My Applications — CreatorConnect",
    description: "Track your submitted role applications, feedback notes, and team acceptances.",
  });

  const loadApplications = useCallback(async (tab: "all" | ApplicationStatus) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyApplications(tab === "all" ? undefined : tab);
      setItems(data.items);
      setCounts(data.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your applications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApplications(activeTab);
  }, [activeTab, loadApplications]);

  const handleConfirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setBusyWithdraw(true);
    try {
      await withdrawApplication(withdrawTarget.id);
      toast.success(`Withdrew application for "${withdrawTarget.role_title}".`);
      setWithdrawTarget(null);
      await loadApplications(activeTab);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : "Unable to withdraw application.";
      toast.error(msg);
    } finally {
      setBusyWithdraw(false);
    }
  };

  return (
    <AppLayout
      title="Applications"
      description="Track decisions, owner notes, and teams you have joined."
      primaryAction={
        <Button asChild size="sm" variant="secondary">
          <Link to="/projects">Browse open projects</Link>
        </Button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-1 border-b border-border">
          {STATUS_TABS.map((tab) => {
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
          <InlineAlert tone="danger" title="Error loading applications" description={error} />
        ) : null}

        {loading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Send className="h-5 w-5" />}
            title={
              activeTab === "pending"
                ? "No pending applications"
                : `No ${activeTab === "all" ? "" : `${activeTab} `}applications yet`
            }
            description="Apply to an open role on any published project and track decisions right here."
            actionLabel="Explore projects"
            onAction={() => navigate("/projects")}
          />
        ) : (
          <div className="space-y-4">
            {items.map((app) => (
              <article key={app.id} className="cc-saas-card space-y-4 rounded-[22px] p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/projects/${app.project_slug}`}
                        className="text-base font-semibold tracking-tight text-text-primary hover:text-accent-text"
                      >
                        {app.project_title}
                      </Link>
                      <Badge tone="outline">{app.role_title}</Badge>
                      <StatusPill status={app.status} />
                    </div>
                    <p className="text-xs text-text-muted">
                      Submitted {new Date(app.created_at).toLocaleDateString()} · Role slots{" "}
                      {app.role_filled_count}/{app.role_slots}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="ghost">
                      <Link to={`/projects/${app.project_slug}`}>
                        View project
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                    {app.status === "pending" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setWithdrawTarget(app)}
                      >
                        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Withdraw
                      </Button>
                    ) : null}
                    {app.status === "accepted" ? (
                      <Button asChild size="sm" variant="primary">
                        <Link to={`/workspace/${app.project_id}`}>
                          <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                          Go to workspace
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </div>

                <p className="rounded-xl bg-surface-muted/50 px-4 py-3 text-sm leading-relaxed text-text-secondary">
                  {app.message}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  {app.skill_match.required_total > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs text-text-muted">
                        Skill overlap ({app.skill_match.required_matched}/
                        {app.skill_match.required_total}):
                      </span>
                      {app.skill_match.matched_required_skills.map((skill) => (
                        <SkillChip key={skill} name={skill} matched required />
                      ))}
                      {app.skill_match.missing_required_skills.map((skill) => (
                        <SkillChip key={skill} name={skill} required />
                      ))}
                    </div>
                  ) : (
                    <span />
                  )}

                  {app.portfolio_item ? (
                    <p className="text-xs text-text-muted">
                      Attached:{" "}
                      <span className="font-medium text-text-primary">
                        {app.portfolio_item.title}
                      </span>
                    </p>
                  ) : null}
                </div>

                {app.decision_note ? (
                  <InlineAlert
                    tone={app.status === "accepted" ? "success" : "info"}
                    title="Owner decision note"
                    description={app.decision_note}
                  />
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={withdrawTarget !== null}
        onOpenChange={(open) => {
          if (!open) setWithdrawTarget(null);
        }}
        title="Withdraw application?"
        description={
          withdrawTarget
            ? `Withdraw your application for "${withdrawTarget.role_title}" on "${withdrawTarget.project_title}"? You can re-apply later if the role remains open.`
            : ""
        }
        confirmLabel="Withdraw application"
        loading={busyWithdraw}
        onConfirm={() => void handleConfirmWithdraw()}
      />
    </AppLayout>
  );
}

export default MyApplicationsPage;
