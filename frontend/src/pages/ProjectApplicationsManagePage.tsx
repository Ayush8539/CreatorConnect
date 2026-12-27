import {
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Inbox,
  MapPin,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  acceptApplication,
  bulkRejectApplications,
  fetchProjectApplications,
  rejectApplication,
  type ApplicationItem,
  type ApplicationStatus,
  type ProjectApplicationsManagerResponse,
  type ProjectApplicationsRoleGroup,
} from "@/features/applications";
import { fetchPublicProfile, useDocumentMeta, type PublicProfile } from "@/features/profile";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip, StatusPill } from "@/shared/components/ui/Badge";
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
import { Drawer } from "@/shared/components/ui/Drawer";
import { EmptyState, InlineAlert, ProgressBar } from "@/shared/components/ui/Feedback";
import { SelectField, Textarea } from "@/shared/components/ui/Inputs";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";
import { ApiRequestError } from "@/shared/lib/api";

export function ProjectApplicationsManagePage() {
  const { id = "" } = useParams<{ id: string }>();
  const [data, setData] = useState<ProjectApplicationsManagerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRoleId, setSelectedRoleId] = useState<string>("__all__");
  const [statusFilter, setStatusFilter] = useState<"all" | ApplicationStatus>("pending");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "match">("match");

  const [acceptTarget, setAcceptTarget] = useState<ApplicationItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApplicationItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [bulkRejectRole, setBulkRejectRole] = useState<ProjectApplicationsRoleGroup | null>(null);
  const [bulkRejectNote, setBulkRejectNote] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const [drawerUsername, setDrawerUsername] = useState<string | null>(null);
  const [drawerProfile, setDrawerProfile] = useState<PublicProfile | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);

  useDocumentMeta({
    title: data ? `Applications — ${data.project_title}` : "Review Applications — CreatorConnect",
    description: "Review, filter, and decide role applications on your project.",
  });

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchProjectApplications(id, {
        status: statusFilter === "all" ? undefined : statusFilter,
        sort: sortBy,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load project applications.");
    } finally {
      setLoading(false);
    }
  }, [id, statusFilter, sortBy]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const openProfileDrawer = (username: string) => {
    setDrawerUsername(username);
    setDrawerProfile(null);
    setDrawerLoading(true);
    fetchPublicProfile(username)
      .then((prof) => setDrawerProfile(prof))
      .catch(() => setDrawerProfile(null))
      .finally(() => setDrawerLoading(false));
  };

  const visibleGroups = useMemo(() => {
    if (!data) return [];
    if (selectedRoleId === "__all__") return data.roles;
    return data.roles.filter((r) => r.role_id === selectedRoleId);
  }, [data, selectedRoleId]);

  const handleConfirmAccept = async () => {
    if (!acceptTarget) return;
    setBusyAction(true);
    try {
      await acceptApplication(acceptTarget.id);
      toast.success(`${acceptTarget.applicant.full_name} joined as ${acceptTarget.role_title}!`);
      setAcceptTarget(null);
      await loadApplications();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : "Could not accept this application.";
      toast.error(msg);
      setAcceptTarget(null);
      await loadApplications();
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyAction(true);
    try {
      await rejectApplication(rejectTarget.id, rejectNote.trim() || null);
      toast.info(`Declined application from ${rejectTarget.applicant.full_name}.`);
      setRejectTarget(null);
      setRejectNote("");
      await loadApplications();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not reject application.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmBulkReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkRejectRole || !data) return;
    setBusyAction(true);
    try {
      const res = await bulkRejectApplications(data.project_id, {
        role_id: bulkRejectRole.role_id,
        decision_note: bulkRejectNote.trim() || null,
      });
      toast.info(
        `Declined ${res.rejected_count} pending application(s) for ${bulkRejectRole.role_title}.`,
      );
      setBulkRejectRole(null);
      setBulkRejectNote("");
      await loadApplications();
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Bulk rejection could not complete.",
      );
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <AppLayout
      title={data ? `Applications · ${data.project_title}` : "Review Applications"}
      description="Compare skill overlap, inspect creator profiles in context, and reserve role slots atomically."
      primaryAction={
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to={`/projects/${id}/manage`}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Project & team manage
            </Link>
          </Button>
          {data ? (
            <Button asChild size="sm" variant="secondary">
              <Link to={`/projects/${data.project_slug}`}>Public listing</Link>
            </Button>
          ) : null}
        </div>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : error || !data ? (
        <InlineAlert
          tone="danger"
          title="Applications manager unavailable"
          description={error ?? "Only the project owner can review incoming applications."}
        />
      ) : (
        <div className="space-y-6">
          <Card className="flex flex-wrap items-end justify-between gap-4 p-5">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedRoleId("__all__")}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                  selectedRoleId === "__all__"
                    ? "border-accent-text bg-accent-soft text-accent-text"
                    : "border-border bg-bg text-text-secondary hover:bg-surface-muted"
                }`}
              >
                All roles ({data.total_counts[statusFilter] ?? data.total_counts.all ?? 0})
              </button>
              {data.roles.map((group) => (
                <button
                  key={group.role_id}
                  type="button"
                  onClick={() => setSelectedRoleId(group.role_id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                    selectedRoleId === group.role_id
                      ? "border-accent-text bg-accent-soft text-accent-text"
                      : "border-border bg-bg text-text-secondary hover:bg-surface-muted"
                  }`}
                >
                  <span>{group.role_title}</span>
                  <span className="font-mono text-[11px] opacity-80">
                    {group.filled_count}/{group.slots}
                  </span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:w-80">
              <SelectField
                label="Status"
                value={statusFilter}
                onValueChange={(val) => setStatusFilter(val as "all" | ApplicationStatus)}
                options={[
                  { value: "pending", label: `Pending (${data.total_counts.pending ?? 0})` },
                  { value: "accepted", label: `Accepted (${data.total_counts.accepted ?? 0})` },
                  { value: "rejected", label: `Rejected (${data.total_counts.rejected ?? 0})` },
                  { value: "withdrawn", label: `Withdrawn (${data.total_counts.withdrawn ?? 0})` },
                  { value: "all", label: `All (${data.total_counts.all ?? 0})` },
                ]}
              />
              <SelectField
                label="Sort"
                value={sortBy}
                onValueChange={(val) => setSortBy(val as "newest" | "oldest" | "match")}
                options={[
                  { value: "match", label: "Best skill match" },
                  { value: "newest", label: "Newest first" },
                  { value: "oldest", label: "Oldest first" },
                ]}
              />
            </div>
          </Card>

          {visibleGroups.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-5 w-5" />}
              title="No matching roles"
              description="Define roles on your project to collect role-specific applications."
            />
          ) : (
            <div className="space-y-6">
              {visibleGroups.map((group) => (
                <section key={group.role_id} className="space-y-3">
                  <Card className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-text-primary">
                            {group.role_title}
                          </h2>
                          <Badge tone={group.is_open ? "lime" : "neutral"}>
                            {group.is_open ? "Recruiting" : "Closed"}
                          </Badge>
                          <span className="font-mono text-xs text-text-muted">
                            {group.filled_count} / {group.slots} filled
                          </span>
                        </div>
                        {group.required_skills.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] uppercase text-text-muted">
                              Required:
                            </span>
                            {group.required_skills.map((s) => (
                              <SkillChip key={s} name={s} required />
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {(group.counts.pending ?? 0) > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setBulkRejectRole(group)}
                        >
                          Bulk reject pending ({group.counts.pending ?? 0})
                        </Button>
                      ) : null}
                    </div>
                    <ProgressBar value={group.filled_count} max={group.slots} />
                  </Card>

                  {group.applications.length === 0 ? (
                    <Card className="p-6 text-center text-sm text-text-muted">
                      No {statusFilter === "all" ? "" : `${statusFilter} `}applications for{" "}
                      {group.role_title}.
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {group.applications.map((app) => (
                        <Card key={app.id} className="space-y-4 p-5">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <Avatar
                                name={app.applicant.full_name}
                                src={app.applicant.avatar_url}
                                size="md"
                              />
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openProfileDrawer(app.applicant.username)}
                                    className="text-left text-base font-semibold text-text-primary hover:text-accent-text hover:underline"
                                  >
                                    {app.applicant.full_name}
                                  </button>
                                  <span className="font-mono text-xs text-text-muted">
                                    @{app.applicant.username}
                                  </span>
                                  <StatusPill status={app.status} />
                                </div>
                                {app.applicant.headline ? (
                                  <p className="text-sm text-text-secondary">
                                    {app.applicant.headline}
                                  </p>
                                ) : null}
                                <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-text-muted">
                                  <span className="inline-flex items-center gap-1 capitalize">
                                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                                    {app.applicant.experience_level}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3" aria-hidden="true" />
                                    {app.applicant.availability_hours_per_week} hrs/wk
                                  </span>
                                  {app.applicant.location ? (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="h-3 w-3" aria-hidden="true" />
                                      {app.applicant.location}
                                    </span>
                                  ) : null}
                                  <span>
                                    Applied {new Date(app.created_at).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => openProfileDrawer(app.applicant.username)}
                              >
                                View profile
                              </Button>
                              {app.status === "pending" ? (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyAction}
                                    onClick={() => {
                                      setRejectNote("");
                                      setRejectTarget(app);
                                    }}
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    Reject
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busyAction}
                                    onClick={() => setAcceptTarget(app)}
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Accept
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </div>

                          <p className="rounded-lg border border-border bg-bg p-3.5 text-sm leading-relaxed text-text-secondary">
                            {app.message}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {app.skill_match.required_total > 0 ? (
                                <span className="mr-1 inline-flex items-center gap-1 font-mono text-xs text-accent-text">
                                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                                  {app.skill_match.required_matched}/
                                  {app.skill_match.required_total} required
                                </span>
                              ) : null}
                              {app.skill_match.matched_required_skills.map((s) => (
                                <SkillChip key={`req-${s}`} name={s} matched required />
                              ))}
                              {app.skill_match.matched_nice_skills.map((s) => (
                                <SkillChip key={`nice-${s}`} name={s} matched />
                              ))}
                              {app.applicant.skills
                                .filter(
                                  (s) =>
                                    !app.skill_match.matched_required_skills.includes(s) &&
                                    !app.skill_match.matched_nice_skills.includes(s),
                                )
                                .slice(0, 5)
                                .map((s) => (
                                  <SkillChip key={`other-${s}`} name={s} />
                                ))}
                            </div>

                            {app.portfolio_item ? (
                              <div className="text-xs text-text-secondary">
                                Highlighted work:{" "}
                                <span className="font-medium text-text-primary">
                                  {app.portfolio_item.title}
                                </span>
                                {app.portfolio_item.project_url ||
                                app.portfolio_item.repository_url ? (
                                  <a
                                    href={
                                      app.portfolio_item.project_url ??
                                      app.portfolio_item.repository_url ??
                                      "#"
                                    }
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ml-1.5 inline-flex items-center gap-1 text-accent-text hover:underline"
                                  >
                                    Open
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </Card>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Side Drawer: full creator public profile without leaving page */}
      <Drawer
        open={drawerUsername !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDrawerUsername(null);
            setDrawerProfile(null);
          }
        }}
        title={drawerProfile ? drawerProfile.full_name : "Applicant Profile"}
        description={drawerUsername ? `@${drawerUsername}` : undefined}
        side="right"
      >
        {drawerLoading ? (
          <p className="py-8 text-sm text-text-muted">Loading creator profile...</p>
        ) : !drawerProfile ? (
          <InlineAlert
            tone="warning"
            title="Profile unavailable"
            description="Could not load public profile preview."
          />
        ) : (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <Avatar name={drawerProfile.full_name} src={drawerProfile.avatar_url} size="lg" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-text-primary">
                  {drawerProfile.full_name}
                </p>
                {drawerProfile.headline ? (
                  <p className="text-sm text-text-secondary">{drawerProfile.headline}</p>
                ) : null}
                <p className="font-mono text-xs text-text-muted">
                  {drawerProfile.experience_level} · {drawerProfile.availability_hours_per_week}{" "}
                  hrs/wk
                  {drawerProfile.location ? ` · ${drawerProfile.location}` : ""}
                </p>
              </div>
            </div>

            {drawerProfile.bio ? (
              <div className="space-y-1">
                <h3 className="font-mono text-xs uppercase tracking-wider text-text-muted">Bio</h3>
                <p className="whitespace-pre-line text-sm text-text-secondary">
                  {drawerProfile.bio}
                </p>
              </div>
            ) : null}

            <div className="space-y-2">
              <h3 className="font-mono text-xs uppercase tracking-wider text-text-muted">
                Verified Skills
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {drawerProfile.skills.length === 0 ? (
                  <span className="text-xs text-text-muted">No skills added.</span>
                ) : (
                  drawerProfile.skills.map((skill) => (
                    <SkillChip key={skill.id} name={skill.name} proficiency={skill.proficiency} />
                  ))
                )}
              </div>
            </div>

            {drawerProfile.portfolio_items.length > 0 ? (
              <div className="space-y-2">
                <h3 className="font-mono text-xs uppercase tracking-wider text-text-muted">
                  Portfolio
                </h3>
                <div className="space-y-2">
                  {drawerProfile.portfolio_items.map((item) => (
                    <Card key={item.id} className="space-y-1 p-3.5">
                      <p className="text-sm font-semibold text-text-primary">{item.title}</p>
                      {item.description ? (
                        <p className="text-xs text-text-secondary">{item.description}</p>
                      ) : null}
                    </Card>
                  ))}
                </div>
              </div>
            ) : null}

            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={`/u/${drawerProfile.username}`}>Open full profile page</Link>
            </Button>
          </div>
        )}
      </Drawer>

      {/* Accept Confirmation */}
      <ConfirmDialog
        open={acceptTarget !== null}
        onOpenChange={(open) => {
          if (!open) setAcceptTarget(null);
        }}
        title="Accept applicant onto team?"
        description={
          acceptTarget
            ? `Reserve 1 slot in "${acceptTarget.role_title}" for ${acceptTarget.applicant.full_name} and grant immediate project team membership.`
            : ""
        }
        confirmLabel="Accept & add to team"
        loading={busyAction}
        onConfirm={() => void handleConfirmAccept()}
      />

      {/* Reject Dialog with Optional Note */}
      <Dialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline application</DialogTitle>
            <DialogDescription>
              {rejectTarget
                ? `Decline ${rejectTarget.applicant.full_name}'s application for ${rejectTarget.role_title}.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmReject(e)} className="mt-4 space-y-4">
            <Textarea
              label="Feedback note (optional)"
              placeholder="Share constructive feedback (visible to the applicant)..."
              rows={3}
              maxLength={500}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRejectTarget(null)}
                disabled={busyAction}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" loading={busyAction}>
                Reject application
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Reject Confirmation */}
      <Dialog
        open={bulkRejectRole !== null}
        onOpenChange={(open) => {
          if (!open) setBulkRejectRole(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk reject pending applications</DialogTitle>
            <DialogDescription>
              {bulkRejectRole
                ? `Decline all ${bulkRejectRole.counts.pending ?? 0} pending application(s) for "${bulkRejectRole.role_title}". Applicants will be notified.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmBulkReject(e)} className="mt-4 space-y-4">
            <Textarea
              label="Note sent to declined applicants (optional)"
              placeholder="e.g. We have filled all available seats for this milestone."
              rows={3}
              maxLength={500}
              value={bulkRejectNote}
              onChange={(e) => setBulkRejectNote(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setBulkRejectRole(null)}
                disabled={busyAction}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" loading={busyAction}>
                Reject all pending
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

export default ProjectApplicationsManagePage;
