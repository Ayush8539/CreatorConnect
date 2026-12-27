import {
  ArrowLeft,
  Bookmark,
  Calendar,
  ExternalLink,
  Flag,
  FolderGit2,
  FolderKanban,
  Globe,
  LayoutDashboard,
  MapPin,
  Pencil,
  Share2,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { ReportModal } from "@/features/admin";
import { ApplyRoleModal, leaveProject } from "@/features/applications";
import { useAuthStore } from "@/features/auth";
import { useDocumentMeta } from "@/features/profile";
import {
  bookmarkProject,
  fetchProjectDetail,
  unbookmarkProject,
  type ProjectDetail,
  type ProjectRoleItem,
} from "@/features/projects";
import { Avatar, AvatarStack } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card, ProjectCover } from "@/shared/components/ui/Card";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { KeyValueList } from "@/shared/components/ui/DataDisplay";
import { ErrorState, ProgressBar } from "@/shared/components/ui/Feedback";
import { SafeMarkdown } from "@/shared/components/ui/SafeMarkdown";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";

export function ProjectDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const authStatus = useAuthStore((s) => s.status);
  const currentUser = useAuthStore((s) => s.user);
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applyRoleTarget, setApplyRoleTarget] = useState<ProjectRoleItem | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leavingTeam, setLeavingTeam] = useState(false);
  const [reportProjectOpen, setReportProjectOpen] = useState(false);

  const reloadProjectDetail = () => {
    fetchProjectDetail(slug)
      .then((data) => setProject(data))
      .catch(() => undefined);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setApplyRoleTarget(null);
    fetchProjectDetail(slug)
      .then((data) => {
        if (!cancelled) setProject(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Project not found.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useDocumentMeta({
    title: project ? `${project.title} — CreatorConnect` : "Project — CreatorConnect",
    description: project?.summary ?? "Explore collaborator roles and project details.",
    imageUrl: project?.cover_image_url,
  });

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Project link copied to clipboard.");
    } catch {
      toast.info(`Share link: /projects/${project?.slug ?? slug}`);
    }
  };

  const handleApplyClick = (role: ProjectRoleItem) => {
    if (authStatus !== "authenticated") {
      navigate(`/login?next=${encodeURIComponent(`/projects/${project?.slug ?? slug}`)}`);
      return;
    }
    setApplyRoleTarget(role);
  };

  const handleConfirmLeaveTeam = async () => {
    if (!project) return;
    setLeavingTeam(true);
    try {
      await leaveProject(project.id);
      toast.success(`Left the "${project.title}" team.`);
      setLeaveConfirmOpen(false);
      reloadProjectDetail();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not leave project team.");
    } finally {
      setLeavingTeam(false);
    }
  };

  const handleBookmarkToggle = async () => {
    if (!project) return;
    if (authStatus !== "authenticated") {
      navigate(`/login?next=${encodeURIComponent(`/projects/${project.slug}`)}`);
      return;
    }
    const nextState = !project.is_bookmarked;
    setProject({ ...project, is_bookmarked: nextState });
    try {
      if (nextState) {
        await bookmarkProject(project.id);
        toast.success(`Saved "${project.title}" to bookmarks.`);
      } else {
        await unbookmarkProject(project.id);
        toast.info(`Removed "${project.title}" from bookmarks.`);
      }
    } catch (err) {
      setProject((cur) => (cur ? { ...cur, is_bookmarked: !nextState } : cur));
      toast.error(err instanceof Error ? err.message : "Could not update bookmark.");
    }
  };

  if (loading) {
    return (
      <MarketingLayout>
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
          <Skeleton className="h-56 w-full rounded-[20px]" />
          <Skeleton className="h-44 w-full rounded-[20px]" />
        </div>
      </MarketingLayout>
    );
  }

  if (error || !project) {
    return (
      <MarketingLayout>
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <ErrorState
            title="Project unavailable"
            description={error ?? "This project may be an unpublished draft or removed."}
          />
          <div className="mt-6 text-center">
            <Button asChild variant="secondary">
              <Link to="/projects">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to projects
              </Link>
            </Button>
          </div>
        </div>
      </MarketingLayout>
    );
  }

  const openRolesCount = project.roles.filter((r) => r.is_open && r.filled_count < r.slots).length;

  const logisticsItems = [
    {
      label: "Collaboration",
      value: project.is_remote
        ? project.location
          ? `Remote · ${project.location}`
          : "Remote-friendly"
        : project.location || "In-person",
    },
    ...(project.weekly_commitment_hours
      ? [{ label: "Pace", value: `${project.weekly_commitment_hours} hrs / week` }]
      : []),
    ...(project.expected_duration ? [{ label: "Timeline", value: project.expected_duration }] : []),
    {
      label: "Published",
      value: project.published_at ? new Date(project.published_at).toLocaleDateString() : "Draft",
    },
  ];

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 pb-24 sm:px-6 md:pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Projects
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {project.status !== "draft" ? (
              <Button
                type="button"
                variant={project.is_bookmarked ? "primary" : "secondary"}
                size="sm"
                aria-pressed={project.is_bookmarked}
                onClick={() => void handleBookmarkToggle()}
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                {project.is_bookmarked ? "Saved" : "Save"}
              </Button>
            ) : null}
            <Button type="button" variant="secondary" size="sm" onClick={() => void handleShare()}>
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              Share
            </Button>
            {currentUser && !project.is_owner ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setReportProjectOpen(true)}
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Report
              </Button>
            ) : null}
            {project.is_owner ||
            (currentUser && project.members.some((m) => m.user_id === currentUser.id)) ? (
              <Button asChild size="sm" variant="primary">
                <Link to={`/workspace/${project.id}`}>
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Workspace
                </Link>
              </Button>
            ) : null}
            {project.is_owner ? (
              <>
                {project.can_edit ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link to={`/projects/${project.id}/edit`}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit project
                    </Link>
                  </Button>
                ) : null}
                <Button asChild size="sm" variant="secondary">
                  <Link to={`/projects/${project.id}/manage`}>
                    <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                    Owner dashboard
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        </div>

        <Card className="overflow-hidden p-0">
          {project.cover_image_url ? (
            <img
              src={project.cover_image_url}
              alt={`${project.title} cover`}
              className="h-56 w-full object-cover sm:h-72"
            />
          ) : (
            <div className="p-4 pb-0">
              <ProjectCover
                title={project.title}
                category={project.category}
                className="h-48 sm:h-56"
              />
            </div>
          )}

          <div className="space-y-4 p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={project.status} />
              <Badge tone="neutral">{project.category}</Badge>
              <Badge tone="neutral" className="capitalize">
                {project.stage} stage
              </Badge>
              {project.is_remote ? (
                <Badge tone="lime">Remote</Badge>
              ) : project.location ? (
                <Badge tone="neutral">
                  <MapPin className="mr-1 h-3 w-3" aria-hidden="true" />
                  {project.location}
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
                {project.title}
              </h1>
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-text-secondary">
                {project.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
              <Link
                to={`/u/${project.owner.username}`}
                className="flex items-center gap-3 hover:opacity-90"
              >
                <Avatar name={project.owner.full_name} src={project.owner.avatar_url} size="md" />
                <div>
                  <p className="text-sm font-semibold text-text-primary">
                    {project.owner.full_name}
                  </p>
                  <p className="text-xs text-text-muted">
                    @{project.owner.username}
                    {project.owner.headline ? ` · ${project.owner.headline}` : ""}
                  </p>
                </div>
              </Link>

              <div className="flex flex-wrap items-center gap-2">
                {project.repository_url ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={project.repository_url} target="_blank" rel="noopener noreferrer">
                      <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Repository
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}
                {project.website_url ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={project.website_url} target="_blank" rel="noopener noreferrer">
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      Website
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </Card>

        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          <div className="space-y-8">
            <Card className="space-y-4 p-6">
              <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                About this project
              </h2>
              <SafeMarkdown content={project.description} />
            </Card>

            <section id="roles" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                    Open Roles ({openRolesCount} open)
                  </h2>
                  <p className="text-sm text-text-secondary">
                    Review required skills and availability expectations for each seat.
                  </p>
                </div>
              </div>

              {project.roles.length === 0 ? (
                <Card className="p-6 text-sm text-text-muted">
                  No collaborator roles defined on this project yet.
                </Card>
              ) : (
                <div className="space-y-4">
                  {project.roles.map((role) => (
                    <Card key={role.id} className="space-y-4 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-text-primary">
                              {role.title}
                            </h3>
                            <Badge
                              tone={
                                role.is_open && role.filled_count < role.slots ? "lime" : "neutral"
                              }
                            >
                              {role.is_open && role.filled_count < role.slots
                                ? "Recruiting"
                                : "Closed"}
                            </Badge>
                            <Badge tone="neutral" className="capitalize">
                              {role.experience_level}
                            </Badge>
                          </div>
                          {role.description ? (
                            <p className="text-sm text-text-secondary">{role.description}</p>
                          ) : null}
                        </div>

                        <span className="font-mono text-xs tabular-nums text-text-muted">
                          {role.filled_count} / {role.slots} filled
                        </span>
                      </div>

                      <ProgressBar value={role.filled_count} max={role.slots} />

                      {role.skills.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {role.skills.map((s) => (
                            <SkillChip
                              key={s.id}
                              name={s.name}
                              required={s.importance === "required"}
                            />
                          ))}
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        {role.apply_eligible ? (
                          <Button type="button" size="sm" onClick={() => handleApplyClick(role)}>
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            Apply for role
                          </Button>
                        ) : (
                          <Button type="button" variant="secondary" size="sm" disabled>
                            {role.apply_disabled_reason ?? "Unavailable"}
                          </Button>
                        )}
                        <span className="text-xs text-text-muted">
                          Required skills shown with bright dot
                        </span>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-6">
            {project.is_owner && project.applications_by_status ? (
              <Card className="space-y-3 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-text-primary">Owner Snapshot</h2>
                  <Link
                    to={`/projects/${project.id}/applications`}
                    className="text-xs font-medium text-accent-text hover:underline"
                  >
                    Review Applications
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-border bg-bg p-2.5">
                    <span className="text-text-muted">Pending</span>
                    <p className="mt-1 font-mono text-lg font-bold text-text-primary">
                      {project.applications_by_status.pending ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-bg p-2.5">
                    <span className="text-text-muted">Accepted</span>
                    <p className="mt-1 font-mono text-lg font-bold text-text-primary">
                      {project.applications_by_status.accepted ?? 0}
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" variant="secondary" className="w-full">
                  <Link to={`/projects/${project.id}/manage`}>Manage Project & Team</Link>
                </Button>
              </Card>
            ) : null}

            <ApplyRoleModal
              open={applyRoleTarget !== null}
              onOpenChange={(open) => {
                if (!open) setApplyRoleTarget(null);
              }}
              projectId={project.id}
              projectTitle={project.title}
              role={applyRoleTarget}
              onSubmitted={reloadProjectDetail}
            />

            <div className="space-y-2">
              <h2 className="font-mono text-xs uppercase tracking-wider text-text-muted">
                Logistics
              </h2>
              <KeyValueList items={logisticsItems} />
            </div>

            <Card className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                  <Users className="h-4 w-4 text-text-muted" aria-hidden="true" />
                  Team ({project.members.length})
                </h2>
                <AvatarStack
                  items={project.members.map((m) => ({
                    id: m.user_id,
                    name: m.full_name,
                    src: m.avatar_url,
                  }))}
                />
              </div>

              <ul className="space-y-2.5">
                {project.members.map((member) => (
                  <li key={member.user_id}>
                    <Link
                      to={`/u/${member.username}`}
                      className="flex items-center justify-between gap-2 rounded-lg p-1.5 transition-colors hover:bg-surface-muted"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar name={member.full_name} src={member.avatar_url} size="sm" />
                        <div>
                          <p className="text-sm font-medium text-text-primary">
                            {member.full_name}
                          </p>
                          <p className="text-xs text-text-muted">@{member.username}</p>
                        </div>
                      </div>
                      <Badge tone={member.is_owner ? "lime" : "neutral"}>
                        {member.role_title ?? (member.is_owner ? "Owner" : "Member")}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>

              {currentUser &&
              !project.is_owner &&
              project.members.some((m) => m.user_id === currentUser.id) ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => setLeaveConfirmOpen(true)}
                >
                  Leave project team
                </Button>
              ) : null}
            </Card>

            <ConfirmDialog
              open={leaveConfirmOpen}
              onOpenChange={setLeaveConfirmOpen}
              title="Leave project team?"
              description={`Remove yourself from "${project.title}"? Any open tasks assigned to you will be unassigned and your role slot will reopen.`}
              confirmLabel="Leave project"
              destructive
              loading={leavingTeam}
              onConfirm={() => void handleConfirmLeaveTeam()}
            />

            {project.tags.length > 0 ? (
              <Card className="space-y-3 p-5">
                <h2 className="font-mono text-xs uppercase tracking-wider text-text-muted">Tags</h2>
                <div className="flex flex-wrap gap-1.5">
                  {project.tags.map((tag) => (
                    <Badge key={tag} tone="neutral">
                      #{tag}
                    </Badge>
                  ))}
                </div>
              </Card>
            ) : null}

            {project.more_from_owner.length > 0 ? (
              <Card className="space-y-3 p-5">
                <h2 className="font-mono text-xs uppercase tracking-wider text-text-muted">
                  More from {project.owner.full_name}
                </h2>
                <div className="space-y-2.5">
                  {project.more_from_owner.map((other) => (
                    <Link
                      key={other.id}
                      to={`/projects/${other.slug}`}
                      className="block rounded-lg border border-border bg-bg/60 p-3 transition-colors hover:bg-surface-muted"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-text-primary">{other.title}</p>
                        <StatusPill status={other.status} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-text-secondary">
                        {other.summary}
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-text-muted">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        {other.open_roles_count} open role(s)
                      </p>
                    </Link>
                  ))}
                </div>
              </Card>
            ) : null}
          </aside>
        </div>
      </div>

      {/* Mobile sticky quick CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur md:hidden">
        <div>
          <p className="text-xs font-semibold text-text-primary">{project.title}</p>
          <p className="text-[11px] text-text-muted">{openRolesCount} open role(s)</p>
        </div>
        <Button asChild size="sm">
          <a href="#roles">View roles</a>
        </Button>
      </div>
      <ReportModal
        open={reportProjectOpen}
        onOpenChange={setReportProjectOpen}
        targetType="project"
        targetId={project.id}
        targetLabel={project.title}
      />
    </MarketingLayout>
  );
}

export default ProjectDetailPage;
