import {
  CheckCircle2,
  ExternalLink,
  Flag,
  FolderGit2,
  GitMerge,
  LayoutDashboard,
  Plus,
  ScrollText,
  Search,
  ShieldAlert,
  Tags,
  Users,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  createAdminSkill,
  getAdminOverview,
  getAdminSkillsCatalog,
  listAdminAuditLogs,
  listAdminProjects,
  listAdminReports,
  listAdminUsers,
  mergeAdminSkills,
  performModerationAction,
  reviewAdminSkillRequest,
  updateAdminProjectStatus,
  updateAdminSkill,
  updateAdminUserStatus,
  type AdminAuditLogItem,
  type AdminOverviewStats,
  type AdminProjectItem,
  type AdminReportItem,
  type AdminSkillCatalogResponse,
  type AdminUserItem,
  type ModerationActionType,
  type WeeklyMetricPoint,
} from "@/features/admin";
import { useAuthStore } from "@/features/auth";
import { Badge, StatusPill, type SemanticStatus } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { EmptyState, InlineAlert, Spinner } from "@/shared/components/ui/Feedback";
import { Input, SelectField, Textarea } from "@/shared/components/ui/Inputs";
import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";

const ADMIN_TABS = ["overview", "reports", "users", "projects", "skills", "audit"] as const;
type AdminTab = (typeof ADMIN_TABS)[number];

const SKILL_CATEGORY_OPTIONS = [
  { value: "frontend", label: "Frontend" },
  { value: "backend", label: "Backend" },
  { value: "mobile", label: "Mobile" },
  { value: "data", label: "Data & AI" },
  { value: "design", label: "Design" },
  { value: "devops", label: "DevOps" },
  { value: "product", label: "Product" },
  { value: "other", label: "Other" },
];

function WeeklyBarChart({ title, data }: { title: string; data: WeeklyMetricPoint[] }) {
  const maxVal = Math.max(1, ...data.map((p) => p.count));
  return (
    <Card className="space-y-3">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <div className="flex h-32 items-end gap-2" role="img" aria-label={title}>
        {data.map((pt) => {
          const pct = Math.max(6, Math.round((pt.count / maxVal) * 100));
          return (
            <div key={pt.week_start} className="flex flex-1 flex-col items-center gap-1">
              <span className="font-mono text-[10px] text-text-muted">{pt.count}</span>
              <div
                className="w-full rounded-t-md bg-accent transition-all"
                style={{ height: `${pt.count === 0 ? 4 : pct}%` }}
                title={`${pt.week_start}: ${pt.count}`}
              />
              <span className="font-mono text-[9px] text-text-muted">{pt.week_start.slice(5)}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function AdminPage() {
  const { tab: rawTab = "overview" } = useParams<{ tab?: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const normalizedTab = rawTab === "dashboard" ? "overview" : rawTab;
  const activeTab: AdminTab = ADMIN_TABS.includes(normalizedTab as AdminTab)
    ? (normalizedTab as AdminTab)
    : "overview";

  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [reportStatus, setReportStatus] = useState("open");
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [projects, setProjects] = useState<AdminProjectItem[]>([]);
  const [projectQuery, setProjectQuery] = useState("");
  const [catalog, setCatalog] = useState<AdminSkillCatalogResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Moderation dialog
  const [activeReport, setActiveReport] = useState<AdminReportItem | null>(null);
  const [modAction, setModAction] = useState<ModerationActionType>("dismiss");
  const [modReason, setModReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);

  // Skill forms
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillCategory, setNewSkillCategory] = useState("frontend");
  const [mergeSource, setMergeSource] = useState("");
  const [mergeTarget, setMergeTarget] = useState("");

  const loadTabData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === "overview") {
        setOverview(await getAdminOverview());
      } else if (activeTab === "reports") {
        const res = await listAdminReports({
          status: reportStatus === "__all__" ? undefined : reportStatus,
        });
        setReports(res.items);
      } else if (activeTab === "users") {
        const res = await listAdminUsers({ q: userQuery.trim() || undefined });
        setUsers(res.items);
      } else if (activeTab === "projects") {
        const res = await listAdminProjects({ q: projectQuery.trim() || undefined });
        setProjects(res.items);
      } else if (activeTab === "skills") {
        const res = await getAdminSkillsCatalog();
        setCatalog(res);
      } else {
        const res = await listAdminAuditLogs();
        setAuditLogs(res.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, reportStatus, userQuery, projectQuery]);

  useEffect(() => {
    if (user?.role === "admin") {
      void loadTabData();
    }
  }, [user, loadTabData]);

  const navItems: AppNavItem[] = [
    {
      id: "admin-overview",
      label: "Overview",
      to: "/admin/overview",
      icon: <LayoutDashboard className="h-4 w-4" />,
      active: activeTab === "overview",
    },
    {
      id: "admin-reports",
      label: "Reports Queue",
      to: "/admin/reports",
      icon: <Flag className="h-4 w-4" />,
      active: activeTab === "reports",
    },
    {
      id: "admin-users",
      label: "Users",
      to: "/admin/users",
      icon: <Users className="h-4 w-4" />,
      active: activeTab === "users",
    },
    {
      id: "admin-projects",
      label: "Projects",
      to: "/admin/projects",
      icon: <FolderGit2 className="h-4 w-4" />,
      active: activeTab === "projects",
    },
    {
      id: "admin-skills",
      label: "Skills Catalog",
      to: "/admin/skills",
      icon: <Tags className="h-4 w-4" />,
      active: activeTab === "skills",
    },
    {
      id: "admin-audit",
      label: "Audit Log",
      to: "/admin/audit",
      icon: <ScrollText className="h-4 w-4" />,
      active: activeTab === "audit",
    },
  ];

  if (user?.role !== "admin") {
    return (
      <AppLayout title="Admin Console" description="Restricted moderation area.">
        <InlineAlert
          tone="danger"
          title="Administrator access required"
          description="Your account does not have permission to view moderation queues or platform administration controls."
        />
        <div className="mt-4">
          <Button variant="secondary" size="sm" onClick={() => navigate("/dashboard")}>
            Back to dashboard
          </Button>
        </div>
      </AppLayout>
    );
  }

  const handleModerationSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeReport) return;
    if (modReason.trim().length < 3) {
      toast.error("Please enter a short moderation reason.");
      return;
    }
    setSubmittingAction(true);
    try {
      const res = await performModerationAction(activeReport.id, {
        action: modAction,
        reason: modReason.trim(),
        notify_reporter: true,
      });
      toast.success(res.message);
      setActiveReport(null);
      setModReason("");
      await loadTabData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleAddSkill = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    try {
      await createAdminSkill({ name: newSkillName.trim(), category: newSkillCategory });
      toast.success(`Added skill "${newSkillName.trim()}".`);
      setNewSkillName("");
      await loadTabData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add skill.");
    }
  };

  const handleMergeSkills = async (e: FormEvent) => {
    e.preventDefault();
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) {
      toast.error("Select two different skills to merge.");
      return;
    }
    try {
      await mergeAdminSkills({ source_skill_id: mergeSource, target_skill_id: mergeTarget });
      toast.success("Skills merged successfully.");
      setMergeSource("");
      setMergeTarget("");
      await loadTabData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not merge skills.");
    }
  };

  return (
    <AppLayout
      title="Admin & Moderation"
      description="Platform metrics, report queue, catalog curation, and append-only audit log."
      navItems={navItems}
    >
      {error ? (
        <InlineAlert tone="danger" title="Error loading admin data" description={error} />
      ) : loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" label="Loading admin console" />
        </div>
      ) : activeTab === "overview" && overview ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs text-text-muted">Total Users</p>
              <p className="mt-1 text-2xl font-bold">{overview.total_users}</p>
              <p className="text-xs text-text-secondary">{overview.active_users} active</p>
            </Card>
            <Card>
              <p className="text-xs text-text-muted">Open Reports</p>
              <p className="mt-1 text-2xl font-bold">{overview.open_reports}</p>
              <Link to="/admin/reports" className="text-xs text-accent-text hover:underline">
                Review queue
              </Link>
            </Card>
            <Card>
              <p className="text-xs text-text-muted">Applications</p>
              <p className="mt-1 text-2xl font-bold">{overview.total_applications}</p>
              <p className="text-xs text-text-secondary">
                {overview.accepted_teams} active/shipped teams
              </p>
            </Card>
            <Card>
              <p className="text-xs text-text-muted">Pending Skill Requests</p>
              <p className="mt-1 text-2xl font-bold">{overview.pending_skill_requests}</p>
              <Link to="/admin/skills" className="text-xs text-accent-text hover:underline">
                Review catalog
              </Link>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold">Projects by status</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(overview.projects_by_status).map(([st, count]) => (
                <Badge key={st} tone="neutral">
                  {st}: <span className="font-mono font-semibold">{count}</span>
                </Badge>
              ))}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <WeeklyBarChart title="Signups per week" data={overview.weekly_signups} />
            <WeeklyBarChart title="Projects per week" data={overview.weekly_projects} />
            <WeeklyBarChart title="Applications per week" data={overview.weekly_applications} />
          </div>
        </div>
      ) : activeTab === "reports" ? (
        <div className="space-y-4">
          <div className="max-w-xs">
            <SelectField
              label="Filter by status"
              value={reportStatus}
              onValueChange={setReportStatus}
              options={[
                { value: "open", label: "Open" },
                { value: "resolved", label: "Resolved" },
                { value: "dismissed", label: "Dismissed" },
                { value: "__all__", label: "All statuses" },
              ]}
            />
          </div>

          {reports.length === 0 ? (
            <EmptyState
              icon={<Flag className="h-6 w-6" />}
              title="No reports matching filter"
              description="Submitted safety reports will appear here for moderation review."
            />
          ) : (
            <div className="space-y-3">
              {reports.map((rep) => (
                <Card key={rep.id} className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="warning">{rep.target_type}</Badge>
                        <Badge tone="danger">{rep.reason}</Badge>
                        <Badge tone={rep.status === "open" ? "info" : "neutral"}>
                          {rep.status}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-sm font-medium text-text-primary">
                        {rep.target_summary}
                      </p>
                      <p className="text-xs text-text-muted">
                        Reported by @{rep.reporter_username} ·{" "}
                        {new Date(rep.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {rep.target_link ? (
                        <Button asChild size="sm" variant="ghost">
                          <Link to={rep.target_link}>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            View
                          </Link>
                        </Button>
                      ) : null}
                      {rep.status === "open" || rep.status === "reviewing" ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setActiveReport(rep);
                            setModAction("dismiss");
                            setModReason("");
                          }}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          Take action
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {rep.details ? (
                    <p className="rounded-lg bg-surface-muted/60 p-2.5 text-xs text-text-secondary">
                      {rep.details}
                    </p>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === "users" ? (
        <div className="space-y-4">
          <form
            className="flex max-w-md items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadTabData();
            }}
          >
            <div className="flex-1">
              <Input
                label="Search users"
                placeholder="Email, name, or @username"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Button>
          </form>

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/40 text-xs text-text-muted">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary">{u.full_name}</p>
                      <p className="text-xs text-text-muted">
                        @{u.username} · {u.email}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.role === "admin" ? "lime" : "neutral"}>{u.role}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.is_active ? "success" : "danger"}>
                        {u.is_active ? "Active" : "Deactivated"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== user.id ? (
                        <Button
                          size="sm"
                          variant={u.is_active ? "destructive" : "secondary"}
                          onClick={async () => {
                            try {
                              await updateAdminUserStatus(u.id, {
                                is_active: !u.is_active,
                                reason: u.is_active
                                  ? "Admin deactivated from user table"
                                  : "Admin reactivated from user table",
                              });
                              toast.success(
                                u.is_active ? "User deactivated." : "User reactivated.",
                              );
                              await loadTabData();
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Failed.");
                            }
                          }}
                        >
                          {u.is_active ? "Deactivate" : "Reactivate"}
                        </Button>
                      ) : (
                        <span className="text-xs text-text-muted">You</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      ) : activeTab === "projects" ? (
        <div className="space-y-4">
          <form
            className="flex max-w-md items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadTabData();
            }}
          >
            <div className="flex-1">
              <Input
                label="Search projects"
                placeholder="Title, slug, or owner"
                value={projectQuery}
                onChange={(e) => setProjectQuery(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Button>
          </form>

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/40 text-xs text-text-muted">
                <tr>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <Link
                        to={`/projects/${p.slug}`}
                        className="font-medium text-text-primary hover:underline"
                      >
                        {p.title}
                      </Link>
                      <p className="text-xs text-text-muted">{p.category}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">@{p.owner_username}</td>
                    <td className="px-4 py-3">
                      {p.is_deleted ? (
                        <Badge tone="danger">Deactivated</Badge>
                      ) : (
                        <StatusPill status={p.status as SemanticStatus} />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={p.is_deleted ? "secondary" : "destructive"}
                        onClick={async () => {
                          try {
                            await updateAdminProjectStatus(p.id, {
                              action: p.is_deleted ? "restore" : "deactivate",
                              reason: p.is_deleted
                                ? "Restored by administrator"
                                : "Deactivated by administrator",
                            });
                            toast.success(
                              p.is_deleted ? "Project restored." : "Project deactivated.",
                            );
                            await loadTabData();
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Failed.");
                          }
                        }}
                      >
                        {p.is_deleted ? "Restore" : "Deactivate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      ) : activeTab === "skills" && catalog ? (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3">
              <h2 className="text-sm font-semibold">Add skill</h2>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => void handleAddSkill(e)}
              >
                <div className="min-w-[160px] flex-1">
                  <Input
                    label="Skill name"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    placeholder="e.g. Rust"
                  />
                </div>
                <div className="w-40">
                  <SelectField
                    label="Category"
                    value={newSkillCategory}
                    onValueChange={setNewSkillCategory}
                    options={SKILL_CATEGORY_OPTIONS}
                  />
                </div>
                <Button type="submit" size="sm">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add
                </Button>
              </form>
            </Card>

            <Card className="space-y-3">
              <h2 className="text-sm font-semibold">Merge duplicate skills</h2>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => void handleMergeSkills(e)}
              >
                <div className="min-w-[140px] flex-1">
                  <SelectField
                    label="Duplicate (deactivate)"
                    value={mergeSource || "__none__"}
                    onValueChange={(v) => setMergeSource(v === "__none__" ? "" : v)}
                    options={[
                      { value: "__none__", label: "Choose skill..." },
                      ...catalog.skills
                        .filter((s) => s.is_active)
                        .map((s) => ({ value: s.id, label: s.name })),
                    ]}
                  />
                </div>
                <div className="min-w-[140px] flex-1">
                  <SelectField
                    label="Keep (target)"
                    value={mergeTarget || "__none__"}
                    onValueChange={(v) => setMergeTarget(v === "__none__" ? "" : v)}
                    options={[
                      { value: "__none__", label: "Choose skill..." },
                      ...catalog.skills
                        .filter((s) => s.is_active)
                        .map((s) => ({ value: s.id, label: s.name })),
                    ]}
                  />
                </div>
                <Button type="submit" size="sm" variant="secondary">
                  <GitMerge className="h-4 w-4" aria-hidden="true" />
                  Merge
                </Button>
              </form>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold">User skill suggestions</h2>
            {catalog.skill_requests.filter((r) => r.status === "pending").length === 0 ? (
              <p className="text-xs text-text-muted">No pending skill requests.</p>
            ) : (
              <div className="divide-y divide-border">
                {catalog.skill_requests
                  .filter((r) => r.status === "pending")
                  .map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {req.name} <Badge tone="neutral">{req.category}</Badge>
                        </p>
                        <p className="text-xs text-text-muted">
                          Requested by @{req.requester_username}
                          {req.notes ? ` · ${req.notes}` : ""}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={async () => {
                            await reviewAdminSkillRequest(req.id, { decision: "approve" });
                            toast.success(`Approved "${req.name}".`);
                            await loadTabData();
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await reviewAdminSkillRequest(req.id, { decision: "reject" });
                            toast.success(`Declined "${req.name}".`);
                            await loadTabData();
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Decline
                        </Button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </Card>

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/40 text-xs text-text-muted">
                <tr>
                  <th className="px-4 py-3">Skill</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {catalog.skills.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{s.name}</p>
                      {s.aliases.length > 0 ? (
                        <p className="text-[11px] text-text-muted">
                          Aliases: {s.aliases.join(", ")}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-xs">{s.category}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{s.usage_count}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={s.is_active ? "success" : "neutral"}>
                        {s.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await updateAdminSkill(s.id, { is_active: !s.is_active });
                          await loadTabData();
                        }}
                      >
                        {s.is_active ? "Deactivate" : "Enable"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-muted/40 text-xs text-text-muted">
              <tr>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{log.action}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {log.actor_username ? `@${log.actor_username}` : "system"}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-text-muted">{log.target_type ?? "-"}</td>
                  <td className="px-4 py-2.5 text-xs text-text-secondary">
                    {String(log.metadata.reason ?? "")}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-text-muted">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={activeReport !== null} onOpenChange={(open) => !open && setActiveReport(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve report</DialogTitle>
            <DialogDescription>{activeReport?.target_summary}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void handleModerationSubmit(e)}>
            <SelectField
              label="Moderation action"
              value={modAction}
              onValueChange={(val) => setModAction(val as ModerationActionType)}
              options={[
                { value: "dismiss", label: "Dismiss report" },
                { value: "warn_user", label: "Warn user (send notification)" },
                { value: "hide_content", label: "Hide reported content" },
                { value: "deactivate_project", label: "Deactivate project" },
                { value: "deactivate_user", label: "Deactivate user (revoke sessions)" },
              ]}
            />
            <Textarea
              label="Reason (recorded in audit log)"
              required
              minLength={3}
              maxLength={500}
              value={modReason}
              onChange={(e) => setModReason(e.target.value)}
              placeholder="Explain the moderation decision clearly..."
              rows={3}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setActiveReport(null)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingAction}>
                {submittingAction ? "Saving..." : "Apply action"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

export default AdminPage;
