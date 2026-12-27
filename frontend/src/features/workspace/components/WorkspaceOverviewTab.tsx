import { CheckSquare, ExternalLink, Flag, FolderGit2, Globe, Megaphone, Plus } from "lucide-react";
import { Link } from "react-router-dom";

import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { StatTile, Timeline } from "@/shared/components/ui/DataDisplay";
import { ProgressBar } from "@/shared/components/ui/Feedback";

import type { WorkspaceOverview, WorkspaceTabId } from "../types";

interface WorkspaceOverviewTabProps {
  overview: WorkspaceOverview;
  onNavigateTab: (tab: WorkspaceTabId) => void;
  onQuickAddTask: () => void;
  onSelectTask: (taskId: string) => void;
}

export function WorkspaceOverviewTab({
  overview,
  onNavigateTab,
  onQuickAddTask,
  onSelectTask,
}: WorkspaceOverviewTabProps) {
  const completionPct =
    overview.total_tasks > 0 ? Math.round((overview.done_tasks / overview.total_tasks) * 100) : 0;

  return (
    <div className="space-y-6">
      {overview.pinned_announcement ? (
        <Card className="border-accent-text/40 bg-accent-soft/30 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge tone="lime">
                  <Megaphone className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  Pinned Announcement
                </Badge>
                <span className="text-xs text-text-muted">
                  by {overview.pinned_announcement.author_name}
                </span>
              </div>
              <p className="text-sm font-semibold text-text-primary">
                {overview.pinned_announcement.title}
              </p>
              <p className="line-clamp-2 text-xs text-text-secondary">
                {overview.pinned_announcement.body}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onNavigateTab("discussions")}
            >
              Read thread
            </Button>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Tasks Completed"
          value={`${overview.done_tasks} / ${overview.total_tasks}`}
          hint={`${completionPct}% overall progress`}
          accent
        />
        <StatTile
          label="My Open Tasks"
          value={overview.my_tasks.length}
          hint="Assigned directly to you"
        />
        <StatTile
          label="Team Collaborators"
          value={overview.members.length}
          hint="Active workspace members"
        />
        <StatTile
          label="Unread Threads"
          value={overview.unread_discussions_count}
          hint="Discussions awaiting review"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-text-primary">Delivery Progress</h3>
                <p className="text-xs text-text-secondary">
                  {overview.done_tasks} of {overview.total_tasks} workspace tasks marked done
                </p>
              </div>
              {!overview.tasks_read_only ? (
                <Button type="button" size="sm" onClick={onQuickAddTask}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add task
                </Button>
              ) : null}
            </div>
            <ProgressBar value={overview.done_tasks} max={Math.max(1, overview.total_tasks)} />
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-semibold text-text-primary">
                <CheckSquare className="h-4 w-4 text-accent-text" aria-hidden="true" />
                Assigned to me ({overview.my_tasks.length})
              </h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab("tasks")}
              >
                Open board
              </Button>
            </div>
            {overview.my_tasks.length === 0 ? (
              <p className="text-sm text-text-muted">
                No open tasks assigned to you right now. Pick up a card from the Kanban board.
              </p>
            ) : (
              <ul className="space-y-2">
                {overview.my_tasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTask(task.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">
                          {task.title}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-text-muted">
                          {task.priority.toUpperCase()}
                          {task.due_date ? ` · Due ${task.due_date}` : ""}
                          {task.is_overdue ? " (Overdue)" : ""}
                        </p>
                      </div>
                      <Badge
                        tone={
                          task.status === "done"
                            ? "success"
                            : task.status === "in_progress"
                              ? "info"
                              : task.status === "review"
                                ? "warning"
                                : "neutral"
                        }
                        className="capitalize"
                      >
                        {task.status.replace("_", " ")}
                      </Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-4 p-5">
            <h3 className="text-base font-semibold text-text-primary">Recent Activity</h3>
            {overview.recent_activity.length === 0 ? (
              <p className="text-sm text-text-muted">No workspace activity logged yet.</p>
            ) : (
              <Timeline
                events={overview.recent_activity.map((ev) => ({
                  id: ev.id,
                  timestamp: new Date(ev.created_at).toLocaleString(),
                  title: ev.summary,
                  detail: ev.actor_name ? `by ${ev.actor_name}` : undefined,
                }))}
              />
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card className="space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <Flag className="h-4 w-4 text-accent-text" aria-hidden="true" />
                Upcoming Milestone
              </h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab("milestones")}
              >
                All milestones
              </Button>
            </div>
            {overview.upcoming_milestone ? (
              <div className="space-y-2.5 rounded-lg border border-border bg-bg p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-text-primary">
                    {overview.upcoming_milestone.title}
                  </p>
                  {overview.upcoming_milestone.is_overdue ? (
                    <Badge tone="danger">Overdue</Badge>
                  ) : null}
                </div>
                {overview.upcoming_milestone.due_date ? (
                  <p className="font-mono text-xs text-text-muted">
                    Due {overview.upcoming_milestone.due_date}
                  </p>
                ) : null}
                <ProgressBar
                  value={overview.upcoming_milestone.done_tasks}
                  max={Math.max(1, overview.upcoming_milestone.total_tasks)}
                />
                <p className="font-mono text-xs text-text-muted">
                  {overview.upcoming_milestone.done_tasks}/{overview.upcoming_milestone.total_tasks}{" "}
                  linked tasks done
                </p>
              </div>
            ) : (
              <p className="text-sm text-text-muted">No open milestones scheduled yet.</p>
            )}
          </Card>

          <Card className="space-y-3 p-5">
            <h3 className="text-sm font-semibold text-text-primary">Project Links &amp; Brief</h3>
            <p className="text-xs leading-relaxed text-text-secondary">{overview.summary}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {overview.repository_url ? (
                <Button asChild size="sm" variant="outline">
                  <a href={overview.repository_url} target="_blank" rel="noopener noreferrer">
                    <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Repository
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
              {overview.website_url ? (
                <Button asChild size="sm" variant="outline">
                  <a href={overview.website_url} target="_blank" rel="noopener noreferrer">
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    Website
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
              <Button asChild size="sm" variant="ghost">
                <Link to={`/projects/${overview.project_slug}`}>Public listing</Link>
              </Button>
            </div>
          </Card>

          <Card className="space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-text-primary">
                Team ({overview.members.length})
              </h3>
              <Button type="button" size="sm" variant="ghost" onClick={() => onNavigateTab("team")}>
                View all
              </Button>
            </div>
            <ul className="space-y-2">
              {overview.members.slice(0, 6).map((m) => (
                <li key={m.user_id} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 truncate">
                    <Avatar name={m.full_name} src={m.avatar_url} size="xs" />
                    <span className="truncate font-medium text-text-primary">{m.full_name}</span>
                  </span>
                  <Badge tone={m.is_owner ? "lime" : "neutral"}>
                    {m.role_title ?? (m.is_owner ? "Owner" : "Member")}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
