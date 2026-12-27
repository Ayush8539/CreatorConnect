import { Kanban, List, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { TaskCard } from "@/shared/components/ui/Card";
import {
  CommentThread,
  KanbanColumn,
  KanbanMoveMenu,
  MarkdownEditor,
} from "@/shared/components/ui/Composites";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { SortableTable, Timeline, type TableColumn } from "@/shared/components/ui/DataDisplay";
import { Drawer } from "@/shared/components/ui/Drawer";
import { EmptyState, InlineAlert } from "@/shared/components/ui/Feedback";
import { Input, SelectField, SwitchField } from "@/shared/components/ui/Inputs";
import { SafeMarkdown } from "@/shared/components/ui/SafeMarkdown";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { ApiRequestError } from "@/shared/lib/api";

import type {
  TaskPriority,
  TaskStatus,
  WorkspaceMemberSummary,
  WorkspaceMilestone,
  WorkspaceTask,
  WorkspaceTaskDetail,
} from "../types";
import {
  createWorkspaceTask,
  deleteWorkspaceTask,
  fetchTaskDetail,
  fetchWorkspaceTasks,
  moveWorkspaceTask,
  postTaskComment,
  updateWorkspaceTask,
} from "../workspaceApi";

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];

const UNASSIGNED = "__unassigned__";
const NO_MILESTONE = "__none__";
const ALL_FILTER = "__all__";

interface WorkspaceTasksTabProps {
  projectId: string;
  members: WorkspaceMemberSummary[];
  milestones: WorkspaceMilestone[];
  isReadOnly: boolean;
  selectedTaskIdFromParent?: string | null;
  onClearSelectedTaskFromParent?: () => void;
  onTasksMutated: () => void;
}

export function WorkspaceTasksTab({
  projectId,
  members,
  milestones,
  isReadOnly,
  selectedTaskIdFromParent,
  onClearSelectedTaskFromParent,
  onTasksMutated,
}: WorkspaceTasksTabProps) {
  const [tasks, setTasks] = useState<WorkspaceTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"board" | "list">("board");

  // Filters
  const [search, setSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>(ALL_FILTER);
  const [priorityFilter, setPriorityFilter] = useState<string>(ALL_FILTER);
  const [milestoneFilter, setMilestoneFilter] = useState<string>(ALL_FILTER);
  const [myTasksOnly, setMyTasksOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Quick-add input per column
  const [quickTitles, setQuickTitles] = useState<Record<TaskStatus, string>>({
    todo: "",
    in_progress: "",
    review: "",
    done: "",
  });
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  // Task Detail Drawer
  const [drawerTask, setDrawerTask] = useState<WorkspaceTaskDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editAssignee, setEditAssignee] = useState<string>(UNASSIGNED);
  const [editMilestone, setEditMilestone] = useState<string>(NO_MILESTONE);
  const [editDueDate, setEditDueDate] = useState<string>("");
  const [savingTask, setSavingTask] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchWorkspaceTasks(projectId, {
        assignee_id: assigneeFilter === ALL_FILTER ? undefined : assigneeFilter,
        priority: priorityFilter === ALL_FILTER ? undefined : (priorityFilter as TaskPriority),
        milestone_id: milestoneFilter === ALL_FILTER ? undefined : milestoneFilter,
        overdue: overdueOnly || undefined,
        my_tasks: myTasksOnly || undefined,
        q: search.trim() || undefined,
      });
      setTasks(res.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load workspace tasks.");
    } finally {
      setLoading(false);
    }
  }, [
    projectId,
    assigneeFilter,
    priorityFilter,
    milestoneFilter,
    overdueOnly,
    myTasksOnly,
    search,
  ]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const openTaskDrawer = useCallback(async (taskId: string) => {
    setDrawerLoading(true);
    try {
      const detail = await fetchTaskDetail(taskId);
      setDrawerTask(detail);
      setEditTitle(detail.title);
      setEditDescription(detail.description ?? "");
      setEditPriority(detail.priority);
      setEditAssignee(detail.assignee?.user_id ?? UNASSIGNED);
      setEditMilestone(detail.milestone_id ?? NO_MILESTONE);
      setEditDueDate(detail.due_date ?? "");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open task details.");
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTaskIdFromParent) {
      void openTaskDrawer(selectedTaskIdFromParent);
      onClearSelectedTaskFromParent?.();
    }
  }, [selectedTaskIdFromParent, openTaskDrawer, onClearSelectedTaskFromParent]);

  const tasksByColumn = useMemo(() => {
    const grouped: Record<TaskStatus, WorkspaceTask[]> = {
      todo: [],
      in_progress: [],
      review: [],
      done: [],
    };
    for (const t of tasks) {
      grouped[t.status].push(t);
    }
    for (const col of Object.keys(grouped) as TaskStatus[]) {
      grouped[col].sort((a, b) => a.position - b.position);
    }
    return grouped;
  }, [tasks]);

  const handleQuickAdd = async (columnId: TaskStatus, e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitles[columnId].trim();
    if (!title || isReadOnly) return;
    try {
      await createWorkspaceTask(projectId, { title, status: columnId });
      setQuickTitles((prev) => ({ ...prev, [columnId]: "" }));
      await loadTasks();
      onTasksMutated();
      toast.success("Task added.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not create task.");
    }
  };

  const handleOptimisticMove = async (
    taskId: string,
    targetStatus: TaskStatus,
    targetIndex?: number,
  ) => {
    if (isReadOnly) return;
    const previousTasks = tasks;
    const movingTask = tasks.find((t) => t.id === taskId);
    if (!movingTask) return;

    const remaining = tasks.filter((t) => t.id !== taskId);
    const targetColTasks = remaining
      .filter((t) => t.status === targetStatus)
      .sort((a, b) => a.position - b.position);
    const clampedIndex =
      targetIndex === undefined
        ? targetColTasks.length
        : Math.max(0, Math.min(targetIndex, targetColTasks.length));

    const prevPos = targetColTasks[clampedIndex - 1]?.position;
    const nextPos = targetColTasks[clampedIndex]?.position;
    const optimisticPosition =
      prevPos !== undefined && nextPos !== undefined
        ? (prevPos + nextPos) / 2
        : prevPos !== undefined
          ? prevPos + 1000
          : nextPos !== undefined
            ? nextPos / 2
            : 1000;

    const optimisticTask: WorkspaceTask = {
      ...movingTask,
      status: targetStatus,
      position: optimisticPosition,
    };

    setTasks([...remaining, optimisticTask]);
    if (drawerTask && drawerTask.id === taskId) {
      setDrawerTask((prev) => (prev ? { ...prev, status: targetStatus } : prev));
    }

    try {
      const updated = await moveWorkspaceTask(taskId, {
        status: targetStatus,
        target_index: clampedIndex,
      });
      setTasks((curr) => curr.map((item) => (item.id === updated.id ? updated : item)));
      onTasksMutated();
    } catch (err) {
      // Exact state rollback on server failure
      setTasks(previousTasks);
      if (drawerTask && drawerTask.id === taskId) {
        setDrawerTask((prev) => (prev ? { ...prev, status: movingTask.status } : prev));
      }
      toast.error(
        err instanceof ApiRequestError
          ? `Could not move task: ${err.message}`
          : "Move failed and was reverted.",
      );
    }
  };

  const handleSaveTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!drawerTask || isReadOnly || !editTitle.trim()) return;
    setSavingTask(true);
    try {
      const updated = await updateWorkspaceTask(drawerTask.id, {
        title: editTitle.trim(),
        description: editDescription,
        priority: editPriority,
        assignee_id: editAssignee === UNASSIGNED ? null : editAssignee,
        clear_assignee: editAssignee === UNASSIGNED,
        milestone_id: editMilestone === NO_MILESTONE ? null : editMilestone,
        clear_milestone: editMilestone === NO_MILESTONE,
        due_date: editDueDate || null,
        clear_due_date: !editDueDate,
      });
      setDrawerTask(updated);
      await loadTasks();
      onTasksMutated();
      toast.success("Task updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not save changes.");
    } finally {
      setSavingTask(false);
    }
  };

  const handlePostComment = async (text: string) => {
    if (!drawerTask || isReadOnly) return;
    try {
      const updated = await postTaskComment(drawerTask.id, text);
      setDrawerTask(updated);
      await loadTasks();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not post comment.");
    }
  };

  const handleDeleteTask = async () => {
    if (!drawerTask || isReadOnly) return;
    setSavingTask(true);
    try {
      await deleteWorkspaceTask(drawerTask.id);
      toast.info(`Deleted "${drawerTask.title}".`);
      setConfirmDeleteOpen(false);
      setDrawerTask(null);
      await loadTasks();
      onTasksMutated();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not delete task.");
    } finally {
      setSavingTask(false);
    }
  };

  const tableColumns: TableColumn<WorkspaceTask>[] = [
    {
      key: "title",
      label: "Task",
      sortable: true,
      render: (row) => (
        <button
          type="button"
          onClick={() => void openTaskDrawer(row.id)}
          className="text-left font-medium text-text-primary hover:text-accent-text hover:underline"
        >
          {row.title}
        </button>
      ),
    },
    {
      key: "status",
      label: "Column",
      sortable: true,
      render: (row) => (
        <Badge tone={row.status === "done" ? "success" : "neutral"}>
          {COLUMNS.find((c) => c.id === row.status)?.label ?? row.status}
        </Badge>
      ),
    },
    {
      key: "priority",
      label: "Priority",
      sortable: true,
      render: (row) => (
        <Badge
          tone={
            row.priority === "urgent" ? "danger" : row.priority === "high" ? "warning" : "neutral"
          }
          className="uppercase"
        >
          {row.priority}
        </Badge>
      ),
    },
    {
      key: "assignee",
      label: "Assignee",
      render: (row) => row.assignee?.full_name ?? "Unassigned",
    },
    {
      key: "due_date",
      label: "Due",
      sortable: true,
      render: (row) =>
        row.due_date ? (
          <span className={row.is_overdue ? "font-medium text-status-danger" : ""}>
            {row.due_date}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "id",
      label: "Move",
      render: (row) =>
        isReadOnly ? (
          "—"
        ) : (
          <KanbanMoveMenu
            columns={COLUMNS}
            currentColumn={row.status}
            onMove={(target) => void handleOptimisticMove(row.id, target as TaskStatus)}
          />
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {isReadOnly ? (
        <InlineAlert
          tone="info"
          title="Completed workspace tasks are read-only"
          description="You can inspect tasks, filters, and discussions, while task editing is locked."
        />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-bg p-3.5">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search workspace tasks"
              className="flex h-11 w-full rounded-md border border-border bg-surface pl-9 pr-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text"
            />
          </div>

          <SelectField
            value={assigneeFilter}
            onValueChange={setAssigneeFilter}
            options={[
              { value: ALL_FILTER, label: "All assignees" },
              ...members.map((m) => ({ value: m.user_id, label: m.full_name })),
            ]}
          />

          <SelectField
            value={priorityFilter}
            onValueChange={setPriorityFilter}
            options={[
              { value: ALL_FILTER, label: "All priorities" },
              { value: "urgent", label: "Urgent" },
              { value: "high", label: "High" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ]}
          />

          <SelectField
            value={milestoneFilter}
            onValueChange={setMilestoneFilter}
            options={[
              { value: ALL_FILTER, label: "All milestones" },
              ...milestones.map((m) => ({ value: m.id, label: m.title })),
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <SwitchField label="My tasks" checked={myTasksOnly} onCheckedChange={setMyTasksOnly} />
          <SwitchField label="Overdue" checked={overdueOnly} onCheckedChange={setOverdueOnly} />
          <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
            <Button
              type="button"
              size="sm"
              variant={viewMode === "board" ? "primary" : "ghost"}
              onClick={() => setViewMode("board")}
            >
              <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
              Board
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === "list" ? "primary" : "ghost"}
              onClick={() => setViewMode("list")}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              List
            </Button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : viewMode === "list" ? (
        tasks.length === 0 ? (
          <EmptyState
            icon={<List className="h-5 w-5" />}
            title="No tasks match current filters"
            description="Adjust filters or add tasks from the Kanban board."
          />
        ) : (
          <SortableTable columns={tableColumns} rows={tasks} />
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((column) => {
            const colTasks = tasksByColumn[column.id];
            return (
              <div
                key={column.id}
                onDragOver={(e) => {
                  if (!isReadOnly) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = draggedTaskId || e.dataTransfer.getData("text/plain");
                  if (droppedId) {
                    void handleOptimisticMove(droppedId, column.id, colTasks.length);
                  }
                  setDraggedTaskId(null);
                }}
              >
                <KanbanColumn title={column.label} count={colTasks.length}>
                  {colTasks.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-text-muted">
                      No tasks in {column.label.toLowerCase()}
                    </p>
                  ) : (
                    colTasks.map((task, idx) => (
                      <div
                        key={task.id}
                        onDragOver={(e) => {
                          if (!isReadOnly) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          const droppedId = draggedTaskId || e.dataTransfer.getData("text/plain");
                          if (droppedId && droppedId !== task.id) {
                            void handleOptimisticMove(droppedId, column.id, idx);
                          }
                          setDraggedTaskId(null);
                        }}
                      >
                        <TaskCard
                          title={task.title}
                          priority={task.priority}
                          assigneeName={task.assignee?.full_name}
                          assigneeAvatarUrl={task.assignee?.avatar_url}
                          dueDate={task.due_date ?? undefined}
                          overdue={task.is_overdue}
                          milestone={task.milestone_title ?? undefined}
                          commentCount={task.comment_count}
                          onOpen={() => void openTaskDrawer(task.id)}
                          draggable={!isReadOnly}
                          onDragStart={(e) => {
                            setDraggedTaskId(task.id);
                            e.dataTransfer.setData("text/plain", task.id);
                          }}
                          actions={
                            !isReadOnly ? (
                              <KanbanMoveMenu
                                columns={COLUMNS}
                                currentColumn={task.status}
                                onMove={(nextCol) =>
                                  void handleOptimisticMove(task.id, nextCol as TaskStatus)
                                }
                              />
                            ) : undefined
                          }
                        />
                      </div>
                    ))
                  )}

                  {!isReadOnly ? (
                    <form
                      onSubmit={(e) => void handleQuickAdd(column.id, e)}
                      className="flex gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        value={quickTitles[column.id]}
                        onChange={(e) =>
                          setQuickTitles((prev) => ({
                            ...prev,
                            [column.id]: e.target.value,
                          }))
                        }
                        placeholder={`Add to ${column.label}...`}
                        aria-label={`Quick add to ${column.label}`}
                        className="h-9 flex-1 rounded-md border border-border bg-surface px-2.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-text"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="secondary"
                        disabled={!quickTitles[column.id].trim()}
                        aria-label={`Create task in ${column.label}`}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </form>
                  ) : null}
                </KanbanColumn>
              </div>
            );
          })}
        </div>
      )}

      <Drawer
        open={drawerTask !== null || drawerLoading}
        onOpenChange={(open) => {
          if (!open) setDrawerTask(null);
        }}
        title={drawerTask ? drawerTask.title : "Task Details"}
        description={drawerTask ? `Created by ${drawerTask.creator_name}` : undefined}
        side="right"
      >
        {drawerLoading || !drawerTask ? (
          <p className="py-8 text-sm text-text-muted">Loading task details...</p>
        ) : (
          <div className="space-y-6">
            {isReadOnly ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Badge tone="outline" className="uppercase">
                    {drawerTask.priority}
                  </Badge>
                  <Badge tone="neutral">{drawerTask.status}</Badge>
                </div>
                {drawerTask.description ? (
                  <SafeMarkdown content={drawerTask.description} />
                ) : (
                  <p className="text-sm text-text-muted">No description provided.</p>
                )}
              </div>
            ) : (
              <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-4">
                <Input
                  label="Title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={160}
                />

                <div className="grid grid-cols-2 gap-3">
                  <SelectField
                    label="Status"
                    value={drawerTask.status}
                    onValueChange={(nextStatus) =>
                      void handleOptimisticMove(drawerTask.id, nextStatus as TaskStatus)
                    }
                    options={COLUMNS.map((c) => ({ value: c.id, label: c.label }))}
                  />
                  <SelectField
                    label="Priority"
                    value={editPriority}
                    onValueChange={(v) => setEditPriority(v as TaskPriority)}
                    options={[
                      { value: "low", label: "Low" },
                      { value: "medium", label: "Medium" },
                      { value: "high", label: "High" },
                      { value: "urgent", label: "Urgent" },
                    ]}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <SelectField
                    label="Assignee"
                    value={editAssignee}
                    onValueChange={setEditAssignee}
                    options={[
                      { value: UNASSIGNED, label: "Unassigned" },
                      ...members.map((m) => ({ value: m.user_id, label: m.full_name })),
                    ]}
                  />
                  <SelectField
                    label="Milestone"
                    value={editMilestone}
                    onValueChange={setEditMilestone}
                    options={[
                      { value: NO_MILESTONE, label: "No milestone" },
                      ...milestones.map((m) => ({ value: m.id, label: m.title })),
                    ]}
                  />
                </div>

                <Input
                  label="Due date"
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                />

                <MarkdownEditor
                  label="Description"
                  value={editDescription}
                  onChange={setEditDescription}
                  maxLength={4000}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {drawerTask.can_delete ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => setConfirmDeleteOpen(true)}
                      disabled={savingTask}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" size="sm" loading={savingTask}>
                    Save task
                  </Button>
                </div>
              </form>
            )}

            <div className="border-t border-border pt-4">
              <h3 className="mb-3 text-sm font-semibold text-text-primary">
                Comments ({drawerTask.comments.length})
              </h3>
              <CommentThread
                comments={drawerTask.comments.map((c) => ({
                  id: c.id,
                  author: c.author_name,
                  timestamp: new Date(c.created_at).toLocaleString(),
                  body: c.body,
                }))}
                onSubmit={isReadOnly ? undefined : (text) => void handlePostComment(text)}
              />
            </div>

            {drawerTask.activity.length > 0 ? (
              <div className="border-t border-border pt-4">
                <h3 className="mb-3 text-sm font-semibold text-text-primary">Task History</h3>
                <Timeline
                  events={drawerTask.activity.map((ev) => ({
                    id: ev.id,
                    timestamp: new Date(ev.created_at).toLocaleString(),
                    title: ev.summary,
                    detail: ev.actor_name ?? undefined,
                  }))}
                />
              </div>
            ) : null}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete task?"
        description={
          drawerTask ? `Permanently delete "${drawerTask.title}" and its comment thread?` : ""
        }
        confirmLabel="Delete task"
        destructive
        loading={savingTask}
        onConfirm={() => void handleDeleteTask()}
      />
    </div>
  );
}
