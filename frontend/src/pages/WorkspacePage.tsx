import { ExternalLink, Lock } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { useDocumentMeta } from "@/features/profile";
import {
  fetchWorkspaceDiscussions,
  fetchWorkspaceMilestones,
  fetchWorkspaceOverview,
  WorkspaceDiscussionsTab,
  WorkspaceMilestonesTab,
  WorkspaceOverviewTab,
  WorkspaceTasksTab,
  WorkspaceTeamTab,
  WorkspaceSettingsTab,
  type WorkspaceDiscussionSummary,
  type WorkspaceMilestone,
  type WorkspaceOverview,
  type WorkspaceTabId,
} from "@/features/workspace";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { EmptyState } from "@/shared/components/ui/Feedback";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { AppLayout } from "@/shared/layouts/AppLayout";
import { WorkspaceLayout, type WorkspaceTabItem } from "@/shared/layouts/WorkspaceLayout";

const VALID_TABS = new Set<WorkspaceTabId>([
  "overview",
  "tasks",
  "milestones",
  "discussions",
  "team",
  "settings",
]);

export function WorkspacePage() {
  const { projectId = "", tab: routeTab } = useParams<{ projectId: string; tab?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialTabCandidate = (routeTab ?? searchParams.get("tab") ?? "overview") as WorkspaceTabId;
  const activeTab: WorkspaceTabId = VALID_TABS.has(initialTabCandidate)
    ? initialTabCandidate
    : "overview";

  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [milestones, setMilestones] = useState<WorkspaceMilestone[]>([]);
  const [discussions, setDiscussions] = useState<WorkspaceDiscussionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundOrPrivate, setNotFoundOrPrivate] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useDocumentMeta({
    title: overview ? `${overview.project_title} · Workspace` : "Team Workspace — CreatorConnect",
    description: "Private team workspace for tasks, milestones, and discussions.",
  });

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setNotFoundOrPrivate(false);
      try {
        const [ov, msList, discList] = await Promise.all([
          fetchWorkspaceOverview(projectId),
          fetchWorkspaceMilestones(projectId),
          fetchWorkspaceDiscussions(projectId),
        ]);
        setOverview(ov);
        setMilestones(msList);
        setDiscussions(discList.items);
      } catch {
        setNotFoundOrPrivate(true);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const handleTabChange = (nextTabId: string) => {
    navigate(
      nextTabId === "overview" ? `/workspace/${projectId}` : `/workspace/${projectId}/${nextTabId}`,
    );
  };

  if (loading) {
    return (
      <AppLayout title="Team Workspace" description="Loading private team workspace...">
        <Skeleton className="h-96 w-full rounded-window" />
      </AppLayout>
    );
  }

  if (notFoundOrPrivate || !overview) {
    return (
      <AppLayout title="Workspace Unavailable" description="Private team access required.">
        <Card className="p-8">
          <EmptyState
            icon={<Lock className="h-5 w-5" />}
            title="Workspace not found or restricted"
            description="Only accepted collaborators and the project owner can access this private workspace."
            actionLabel="Back to My Projects"
            onAction={() => navigate("/my-projects")}
          />
        </Card>
      </AppLayout>
    );
  }

  const resolvedTab: WorkspaceTabId =
    activeTab === "settings" && !overview.viewer_is_owner ? "overview" : activeTab;

  const tabs: WorkspaceTabItem[] = [
    { id: "overview", label: "Overview" },
    { id: "tasks", label: `Tasks (${overview.total_tasks})` },
    { id: "milestones", label: `Milestones (${milestones.length})` },
    {
      id: "discussions",
      label: "Discussions",
      unread: overview.unread_discussions_count > 0,
    },
    { id: "team", label: `Team (${overview.members.length})` },
    ...(overview.viewer_is_owner ? [{ id: "settings", label: "Settings" }] : []),
  ];

  return (
    <AppLayout
      title={overview.project_title}
      description="Private project workspace."
      primaryAction={
        <Button asChild size="sm" variant="secondary">
          <Link to={`/projects/${overview.project_slug}`}>
            Public listing
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      <WorkspaceLayout
        projectTitle={overview.project_title}
        status={overview.project_status}
        members={overview.members.map((m) => ({
          id: m.user_id,
          name: m.full_name,
          src: m.avatar_url,
        }))}
        tabs={tabs}
        activeTab={resolvedTab}
        onTabChange={handleTabChange}
      >
        {resolvedTab === "overview" ? (
          <WorkspaceOverviewTab
            overview={overview}
            onNavigateTab={(t) => handleTabChange(t)}
            onQuickAddTask={() => handleTabChange("tasks")}
            onSelectTask={(tid) => {
              setSelectedTaskId(tid);
              handleTabChange("tasks");
            }}
          />
        ) : resolvedTab === "tasks" ? (
          <WorkspaceTasksTab
            projectId={overview.project_id}
            members={overview.members}
            milestones={milestones}
            isReadOnly={overview.tasks_read_only}
            selectedTaskIdFromParent={selectedTaskId}
            onClearSelectedTaskFromParent={() => setSelectedTaskId(null)}
            onTasksMutated={() => void loadAll(true)}
          />
        ) : resolvedTab === "milestones" ? (
          <WorkspaceMilestonesTab
            projectId={overview.project_id}
            milestones={milestones}
            isReadOnly={overview.tasks_read_only}
            onRefresh={() => void loadAll(true)}
          />
        ) : resolvedTab === "discussions" ? (
          <WorkspaceDiscussionsTab
            projectId={overview.project_id}
            discussions={discussions}
            discussionsLocked={overview.discussions_locked}
            viewerIsOwner={overview.viewer_is_owner}
            onRefresh={() => void loadAll(true)}
          />
        ) : resolvedTab === "team" ? (
          <WorkspaceTeamTab
            projectId={overview.project_id}
            projectTitle={overview.project_title}
            members={overview.members}
            viewerIsOwner={overview.viewer_is_owner}
            onRefresh={() => void loadAll(true)}
          />
        ) : (
          <WorkspaceSettingsTab overview={overview} onRefresh={() => void loadAll(true)} />
        )}
      </WorkspaceLayout>
    </AppLayout>
  );
}

export default WorkspacePage;
