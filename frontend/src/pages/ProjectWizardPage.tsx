import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FolderKanban,
  LayoutDashboard,
  Lock,
  Pencil,
  Plus,
  Rocket,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { useAuthStore, VerificationBanner } from "@/features/auth";
import {
  searchSkillsCatalog,
  type ExperienceLevel,
  type SkillCatalogItem,
} from "@/features/profile";
import {
  addProjectRole,
  createProjectDraft,
  deleteProjectRole,
  fetchProjectDetail,
  PROJECT_CATEGORIES,
  PROJECT_DURATION_OPTIONS,
  PROJECT_STAGE_OPTIONS,
  publishProject,
  toggleRoleRecruiting,
  updateProject,
  updateProjectRole,
  uploadProjectCover,
  type ProjectDetail,
  type ProjectRoleItem,
  type ProjectStage,
  type RoleSkillInput,
} from "@/features/projects";
import { Badge, SkillChip, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card, ProjectCover } from "@/shared/components/ui/Card";
import { MarkdownEditor } from "@/shared/components/ui/Composites";
import { InlineAlert, ProgressBar } from "@/shared/components/ui/Feedback";
import { FileUpload } from "@/shared/components/ui/FileUpload";
import { Input, SliderField, SwitchField, Textarea } from "@/shared/components/ui/Inputs";
import { Stepper } from "@/shared/components/ui/Navigation";
import { SafeMarkdown } from "@/shared/components/ui/SafeMarkdown";
import { Skeleton } from "@/shared/components/ui/Skeleton";
import { SkillTagInput, type SkillOption } from "@/shared/components/ui/SkillTagInput";
import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";
import { cn } from "@/shared/lib/cn";

const WIZARD_STEPS = ["Basics", "Details", "Roles", "Logistics", "Review"];

interface LocalDraftRole {
  localId: string;
  title: string;
  description: string;
  slots: number;
  experience_level: ExperienceLevel;
  requiredSkills: SkillOption[];
  niceSkills: SkillOption[];
}

function buildSnapshotSignature(state: {
  title: string;
  summary: string;
  category: string;
  stage: ProjectStage;
  description: string;
  tags: string[];
  coverUrl: string | null;
  isRemote: boolean;
  location: string;
  expectedDuration: string;
  weeklyHours: number;
  repositoryUrl: string;
  websiteUrl: string;
}): string {
  return JSON.stringify(state);
}

export function ProjectWizardPage() {
  const { id: routeProjectId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [loading, setLoading] = useState(Boolean(routeProjectId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [catalog, setCatalog] = useState<SkillCatalogItem[]>([]);
  const [step, setStep] = useState(0);

  // Project fields
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [stage, setStage] = useState<ProjectStage>("idea");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);

  const [isRemote, setIsRemote] = useState(true);
  const [location, setLocation] = useState("");
  const [expectedDuration, setExpectedDuration] = useState("1-2 months");
  const [weeklyHours, setWeeklyHours] = useState(8);
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");

  // Save state
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const lastSavedSignatureRef = useRef<string>("");
  const loadedProjectIdRef = useRef<string | null>(null);

  // Role form state
  const [localRoles, setLocalRoles] = useState<LocalDraftRole[]>([]);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editingFilledCount, setEditingFilledCount] = useState(0);
  const [roleTitle, setRoleTitle] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [roleSlots, setRoleSlots] = useState(1);
  const [roleExperience, setRoleExperience] = useState<ExperienceLevel>("intermediate");
  const [roleReqSkills, setRoleReqSkills] = useState<SkillOption[]>([]);
  const [roleNiceSkills, setRoleNiceSkills] = useState<SkillOption[]>([]);
  const [savingRole, setSavingRole] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  const applyServerProject = useCallback((data: ProjectDetail) => {
    loadedProjectIdRef.current = data.id;
    setProject(data);
    setTitle(data.title);
    setSummary(data.summary);
    setCategory(data.category);
    setStage((data.stage as ProjectStage) || "idea");
    setDescription(data.description);
    setTags(data.tags);
    setCoverUrl(data.cover_image_url);
    setIsRemote(data.is_remote);
    setLocation(data.location ?? "");
    setExpectedDuration(data.expected_duration ?? "1-2 months");
    setWeeklyHours(data.weekly_commitment_hours ?? 8);
    setRepositoryUrl(data.repository_url ?? "");
    setWebsiteUrl(data.website_url ?? "");
    lastSavedSignatureRef.current = buildSnapshotSignature({
      title: data.title,
      summary: data.summary,
      category: data.category,
      stage: (data.stage as ProjectStage) || "idea",
      description: data.description,
      tags: data.tags,
      coverUrl: data.cover_image_url,
      isRemote: data.is_remote,
      location: data.location ?? "",
      expectedDuration: data.expected_duration ?? "1-2 months",
      weeklyHours: data.weekly_commitment_hours ?? 8,
      repositoryUrl: data.repository_url ?? "",
      websiteUrl: data.website_url ?? "",
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    searchSkillsCatalog()
      .then((res) => {
        if (!cancelled) setCatalog(res.items);
      })
      .catch(() => {
        // Non-fatal; skills search handles empty list cleanly
      });

    if (routeProjectId && loadedProjectIdRef.current !== routeProjectId) {
      setLoading(true);
      setLoadError(null);
      fetchProjectDetail(routeProjectId)
        .then((data) => {
          if (cancelled) return;
          if (!data.is_owner) {
            setLoadError("Only the project owner can edit this project.");
            return;
          }
          applyServerProject(data);
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadError(err instanceof Error ? err.message : "Could not load project.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [routeProjectId, applyServerProject]);

  const skillOptions: SkillOption[] = useMemo(
    () => catalog.map((item) => ({ id: item.id, name: item.name, category: item.category })),
    [catalog],
  );

  const niceSkillCatalog = useMemo(() => {
    const reqIds = new Set(roleReqSkills.map((s) => s.id));
    return skillOptions.filter((s) => !reqIds.has(s.id));
  }, [skillOptions, roleReqSkills]);

  const currentSnapshot = useMemo(
    () =>
      buildSnapshotSignature({
        title,
        summary,
        category,
        stage,
        description,
        tags,
        coverUrl,
        isRemote,
        location,
        expectedDuration,
        weeklyHours,
        repositoryUrl,
        websiteUrl,
      }),
    [
      title,
      summary,
      category,
      stage,
      description,
      tags,
      coverUrl,
      isRemote,
      location,
      expectedDuration,
      weeklyHours,
      repositoryUrl,
      websiteUrl,
    ],
  );

  const basicsValid = title.trim().length >= 5 && summary.trim().length >= 20;
  const isCompletedLocked = project?.status === "completed";

  const persistSnapshot = useCallback(
    async (opts?: {
      silent?: boolean;
      redirectOnCreate?: boolean;
    }): Promise<ProjectDetail | null> => {
      if (isCompletedLocked) return project;
      if (!basicsValid) {
        if (!opts?.silent) {
          setActionError("Enter a title (min 5 chars) and summary (min 20 chars) before saving.");
        }
        return null;
      }

      setActionError(null);
      setSaveState("saving");
      try {
        let saved: ProjectDetail;
        if (!project) {
          saved = await createProjectDraft({
            title: title.trim(),
            summary: summary.trim(),
            category,
            stage,
            description,
            tags,
            cover_image_url: coverUrl,
            is_remote: isRemote,
            location: location.trim() || null,
            expected_duration: expectedDuration.trim() || null,
            weekly_commitment_hours: weeklyHours,
            repository_url: repositoryUrl.trim() || null,
            website_url: websiteUrl.trim() || null,
            roles: localRoles.map((r) => ({
              title: r.title,
              description: r.description,
              slots: r.slots,
              experience_level: r.experience_level,
              skills: [
                ...r.requiredSkills.map((s) => ({
                  skill_id: s.id,
                  importance: "required" as const,
                })),
                ...r.niceSkills.map((s) => ({
                  skill_id: s.id,
                  importance: "nice_to_have" as const,
                })),
              ],
            })),
          });
          setLocalRoles([]);
          loadedProjectIdRef.current = saved.id;
          setProject(saved);
          lastSavedSignatureRef.current = currentSnapshot;
          if (opts?.redirectOnCreate !== false) {
            navigate(`/projects/${saved.id}/edit`, { replace: true });
          }
        } else {
          saved = await updateProject(project.id, {
            title: title.trim(),
            summary: summary.trim(),
            category,
            stage,
            description,
            tags,
            cover_image_url: coverUrl,
            is_remote: isRemote,
            location: location.trim() || null,
            expected_duration: expectedDuration.trim() || null,
            weekly_commitment_hours: weeklyHours,
            repository_url: repositoryUrl.trim() || null,
            website_url: websiteUrl.trim() || null,
          });
          setProject(saved);
          lastSavedSignatureRef.current = currentSnapshot;
        }
        setSaveState("saved");
        setLastSavedAt(
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
        return saved;
      } catch (err) {
        setSaveState("error");
        const msg = err instanceof Error ? err.message : "Could not save draft changes.";
        setActionError(msg);
        if (!opts?.silent) toast.error(msg);
        return null;
      }
    },
    [
      isCompletedLocked,
      project,
      basicsValid,
      title,
      summary,
      category,
      stage,
      description,
      tags,
      coverUrl,
      isRemote,
      location,
      expectedDuration,
      weeklyHours,
      repositoryUrl,
      websiteUrl,
      localRoles,
      currentSnapshot,
      navigate,
    ],
  );

  // Background debounced timer autosave once draft exists on server
  useEffect(() => {
    if (!project || isCompletedLocked || !basicsValid) return;
    if (currentSnapshot === lastSavedSignatureRef.current) return;

    const timer = window.setTimeout(() => {
      void persistSnapshot({ silent: true, redirectOnCreate: false });
    }, 1600);

    return () => window.clearTimeout(timer);
  }, [project, isCompletedLocked, basicsValid, currentSnapshot, persistSnapshot]);

  const handleGoToStep = async (nextStep: number) => {
    if (nextStep < 0 || nextStep >= WIZARD_STEPS.length) return;
    if (nextStep > 0 && !project && !basicsValid) {
      setActionError("Complete Basics (title >= 5 chars and summary >= 20 chars) first.");
      return;
    }
    if (
      !isCompletedLocked &&
      basicsValid &&
      (!project || currentSnapshot !== lastSavedSignatureRef.current)
    ) {
      const saved = await persistSnapshot({ silent: true, redirectOnCreate: true });
      if (!saved && !project) return;
    }
    setStep(nextStep);
  };

  const handleCoverUpload = async (file: File | null) => {
    if (!file) {
      setCoverUrl(null);
      return;
    }
    setUploadingCover(true);
    try {
      const uploaded = await uploadProjectCover(file);
      setCoverUrl(uploaded.url);
      toast.success("Cover image uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload cover image.");
    } finally {
      setUploadingCover(false);
    }
  };

  const addTag = () => {
    const cleaned = tagInput.trim().toLowerCase();
    if (!cleaned || tags.includes(cleaned) || tags.length >= 10) return;
    setTags((prev) => [...prev, cleaned]);
    setTagInput("");
  };

  const handleTagKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag();
    }
  };

  const resetRoleForm = () => {
    setEditingRoleId(null);
    setEditingFilledCount(0);
    setRoleTitle("");
    setRoleDescription("");
    setRoleSlots(1);
    setRoleExperience("intermediate");
    setRoleReqSkills([]);
    setRoleNiceSkills([]);
    setRoleError(null);
  };

  const startEditRole = (role: ProjectRoleItem) => {
    setEditingRoleId(role.id);
    setEditingFilledCount(role.filled_count);
    setRoleTitle(role.title);
    setRoleDescription(role.description);
    setRoleSlots(role.slots);
    setRoleExperience((role.experience_level as ExperienceLevel) || "intermediate");
    setRoleReqSkills(
      role.skills
        .filter((s) => s.importance === "required")
        .map((s) => ({ id: s.skill_id, name: s.name, category: s.category })),
    );
    setRoleNiceSkills(
      role.skills
        .filter((s) => s.importance !== "required")
        .map((s) => ({ id: s.skill_id, name: s.name, category: s.category })),
    );
    setRoleError(null);
  };

  const handleSaveRole = async () => {
    setRoleError(null);
    if (roleTitle.trim().length < 2) {
      setRoleError("Role title must be at least 2 characters.");
      return;
    }
    if (roleSlots < Math.max(1, editingFilledCount)) {
      setRoleError(`Slots cannot be below ${editingFilledCount} already-filled collaborator(s).`);
      return;
    }
    if (roleReqSkills.length < 1) {
      setRoleError("Add at least 1 required skill for this role.");
      return;
    }

    const combinedSkills: RoleSkillInput[] = [
      ...roleReqSkills.map((s) => ({ skill_id: s.id, importance: "required" as const })),
      ...roleNiceSkills.map((s) => ({ skill_id: s.id, importance: "nice_to_have" as const })),
    ];

    if (!project) {
      const targetId = editingRoleId ?? `local-${Date.now()}`;
      setLocalRoles((prev) => {
        const entry: LocalDraftRole = {
          localId: targetId,
          title: roleTitle.trim(),
          description: roleDescription.trim(),
          slots: roleSlots,
          experience_level: roleExperience,
          requiredSkills: roleReqSkills,
          niceSkills: roleNiceSkills,
        };
        if (editingRoleId) {
          return prev.map((item) => (item.localId === editingRoleId ? entry : item));
        }
        return [...prev, entry];
      });
      resetRoleForm();
      return;
    }

    setSavingRole(true);
    try {
      const updated = editingRoleId
        ? await updateProjectRole(project.id, editingRoleId, {
            title: roleTitle.trim(),
            description: roleDescription.trim(),
            slots: roleSlots,
            experience_level: roleExperience,
            skills: combinedSkills,
          })
        : await addProjectRole(project.id, {
            title: roleTitle.trim(),
            description: roleDescription.trim(),
            slots: roleSlots,
            experience_level: roleExperience,
            skills: combinedSkills,
          });
      setProject(updated);
      toast.success(editingRoleId ? "Role updated." : "Collaborator role added.");
      resetRoleForm();
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Could not save role.");
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (roleId: string) => {
    if (!project) {
      setLocalRoles((prev) => prev.filter((item) => item.localId !== roleId));
      return;
    }
    try {
      const updated = await deleteProjectRole(project.id, roleId);
      setProject(updated);
      if (editingRoleId === roleId) resetRoleForm();
      toast.success("Role removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete role.");
    }
  };

  const handleToggleRoleRecruiting = async (role: ProjectRoleItem) => {
    if (!project) return;
    try {
      const updated = await toggleRoleRecruiting(project.id, role.id, !role.is_open);
      setProject(updated);
      toast.success(
        role.is_open ? `Closed recruiting for ${role.title}.` : `Reopened ${role.title}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update recruiting status.");
    }
  };

  const handlePublish = async () => {
    setActionError(null);
    const saved = await persistSnapshot({ silent: false, redirectOnCreate: false });
    const targetProject = saved ?? project;
    if (!targetProject) return;

    setPublishing(true);
    try {
      const published = await publishProject(targetProject.id);
      toast.success(`"${published.title}" is now live and recruiting!`);
      navigate(`/projects/${published.slug}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not publish project.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
  };

  const navItems: AppNavItem[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      to: "/dashboard",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: "projects",
      label: "My Projects",
      to: "/my-projects",
      icon: <FolderKanban className="h-4 w-4" />,
      active: true,
    },
    {
      id: "profile",
      label: "Edit Profile",
      to: "/settings/profile",
      icon: <Briefcase className="h-4 w-4" />,
    },
    {
      id: "people",
      label: "People",
      to: "/people",
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: "security",
      label: "Security",
      to: "/settings/security",
      icon: <ShieldCheck className="h-4 w-4" />,
    },
  ];

  const rolesList = project?.roles ?? [];
  const totalRoleCount = project ? rolesList.length : localRoles.length;

  return (
    <AppLayout
      title={project ? `Edit: ${project.title}` : "Create a Project"}
      description="Outline your idea, define open collaborator roles, and publish when ready."
      navItems={navItems}
      userLabel={user ? `@${user.profile.username}` : "Account"}
      unreadCount={0}
      banner={<VerificationBanner />}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-text-muted" role="status">
            {saveState === "saving"
              ? "Saving draft..."
              : saveState === "saved" && lastSavedAt
                ? `Saved ${lastSavedAt}`
                : saveState === "error"
                  ? "Save failed"
                  : project
                    ? "Autosave active"
                    : "Draft not yet saved"}
          </span>
          {!isCompletedLocked ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={saveState === "saving"}
              onClick={() => void persistSnapshot({ silent: false })}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Save draft
            </Button>
          ) : null}
          {project ? (
            <Button asChild variant="secondary" size="sm">
              <Link to={`/projects/${project.id}/manage`}>Manage</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm">
            <Link to="/my-projects">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              My projects
            </Link>
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full rounded-[20px]" />
          <Skeleton className="h-72 w-full rounded-[20px]" />
        </div>
      ) : loadError ? (
        <InlineAlert tone="danger" title="Unable to open editor" description={loadError} />
      ) : (
        <div className="space-y-6">
          {isCompletedLocked ? (
            <InlineAlert
              tone="warning"
              title="Project marked completed"
              description="Completed projects are archived for portfolio showcase and cannot be modified."
              action={
                <Link to={`/projects/${project?.slug}`} className="text-xs font-medium underline">
                  View public page
                </Link>
              }
            />
          ) : null}

          {actionError ? (
            <InlineAlert tone="danger" title="Save error" description={actionError} />
          ) : null}

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Stepper steps={WIZARD_STEPS} currentStep={step} />
              {project ? <StatusPill status={project.status} /> : null}
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
            <aside className="space-y-2">
              {WIZARD_STEPS.map((label, idx) => {
                const active = idx === step;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => void handleGoToStep(idx)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors",
                      active
                        ? "border-accent bg-accent-soft font-medium text-text-primary"
                        : "border-border bg-surface text-text-secondary hover:bg-surface-muted",
                    )}
                  >
                    <span>
                      {idx + 1}. {label}
                    </span>
                    {idx === 2 ? (
                      <Badge tone={totalRoleCount > 0 ? "lime" : "neutral"}>{totalRoleCount}</Badge>
                    ) : null}
                  </button>
                );
              })}

              {project ? (
                <Card className="mt-4 space-y-2 p-4">
                  <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                    Publish status
                  </p>
                  {project.can_publish ? (
                    <p className="text-xs text-status-success">
                      Ready to publish and accept applications.
                    </p>
                  ) : project.status === "draft" ? (
                    <p className="text-xs text-text-secondary">
                      {project.publish_missing_items.length} item(s) remaining before launch.
                    </p>
                  ) : (
                    <p className="text-xs text-text-secondary">
                      Live at{" "}
                      <Link
                        to={`/projects/${project.slug}`}
                        className="font-medium text-text-primary underline"
                      >
                        /projects/{project.slug}
                      </Link>
                    </p>
                  )}
                </Card>
              ) : null}
            </aside>

            <Card className="space-y-6 p-6">
              {step === 0 ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                      1. Project Basics
                    </h2>
                    <p className="text-sm text-text-secondary">
                      Start with a clear title, crisp pitch summary, and development stage.
                    </p>
                  </div>

                  <Input
                    label="Project title"
                    required
                    disabled={isCompletedLocked}
                    maxLength={100}
                    placeholder="e.g. Campus Study Rooms Live Finder"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    hint={`${title.trim().length}/100 characters (minimum 5)`}
                  />

                  <Textarea
                    label="One-line pitch summary"
                    required
                    disabled={isCompletedLocked}
                    rows={3}
                    maxLength={200}
                    placeholder="One crisp sentence explaining what you are building and why it matters."
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    hint={`${summary.trim().length}/200 characters (minimum 20)`}
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="project-category" className="block text-sm font-medium">
                        Category
                      </label>
                      <select
                        id="project-category"
                        disabled={isCompletedLocked}
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="flex h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
                      >
                        {PROJECT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="project-stage" className="block text-sm font-medium">
                        Current stage
                      </label>
                      <select
                        id="project-stage"
                        disabled={isCompletedLocked}
                        value={stage}
                        onChange={(e) => setStage(e.target.value as ProjectStage)}
                        className="flex h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
                      >
                        {PROJECT_STAGE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                      2. Story, Markdown Overview & Tags
                    </h2>
                    <p className="text-sm text-text-secondary">
                      Add a cover banner, full problem statement (at least 100 chars), and topic
                      tags.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {coverUrl ? (
                      <div className="space-y-2">
                        <img
                          src={coverUrl}
                          alt="Project cover preview"
                          className="h-44 w-full rounded-[16px] border border-border object-cover"
                        />
                        {!isCompletedLocked ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setCoverUrl(null)}
                          >
                            Remove cover image
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {!isCompletedLocked ? (
                      <FileUpload
                        label={
                          uploadingCover
                            ? "Uploading cover image..."
                            : "Cover image (PNG, JPG, WebP · max 2 MB)"
                        }
                        cropSquare={false}
                        onFileSelect={(file) => void handleCoverUpload(file)}
                      />
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <MarkdownEditor
                      label="Full description (Markdown supported · min 100 chars to publish)"
                      value={description}
                      onChange={(val) => {
                        if (!isCompletedLocked) setDescription(val);
                      }}
                      maxLength={8000}
                    />
                    <p className="text-xs text-text-muted">
                      {description.trim().length}/8000 characters{" "}
                      {description.trim().length < 100
                        ? `(${100 - description.trim().length} more needed to publish)`
                        : "— meets publish length requirement"}
                    </p>
                  </div>

                  <div className="space-y-2 border-t border-border pt-4">
                    <label htmlFor="project-tags-input" className="block text-sm font-medium">
                      Tags ({tags.length}/10)
                    </label>
                    <div className="flex gap-2">
                      <Input
                        id="project-tags-input"
                        disabled={isCompletedLocked || tags.length >= 10}
                        placeholder="Add topic tag (e.g. react, campus, accessibility)"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={handleTagKeyDown}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isCompletedLocked || !tagInput.trim() || tags.length >= 10}
                        onClick={addTag}
                      >
                        Add tag
                      </Button>
                    </div>
                    {tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {tags.map((tag) => (
                          <Badge key={tag} tone="neutral" className="gap-1.5 pr-1.5">
                            <span>#{tag}</span>
                            {!isCompletedLocked ? (
                              <button
                                type="button"
                                aria-label={`Remove tag ${tag}`}
                                onClick={() =>
                                  setTags((prev) => prev.filter((item) => item !== tag))
                                }
                                className="rounded-full p-0.5 hover:bg-surface"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ) : null}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                      3. Open Collaborator Roles ({totalRoleCount}/8)
                    </h2>
                    <p className="text-sm text-text-secondary">
                      Define at least 1 role with at least 1 required skill before publishing.
                    </p>
                  </div>

                  {project && rolesList.length > 0 ? (
                    <div className="space-y-3">
                      {rolesList.map((role) => (
                        <div
                          key={role.id}
                          className="space-y-3 rounded-[16px] border border-border bg-bg/50 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-semibold text-text-primary">
                                  {role.title}
                                </h3>
                                <Badge tone={role.is_open ? "lime" : "neutral"}>
                                  {role.is_open ? "Open" : "Paused"}
                                </Badge>
                                <Badge tone="neutral">{role.experience_level}</Badge>
                              </div>
                              {role.description ? (
                                <p className="mt-1 text-sm text-text-secondary">
                                  {role.description}
                                </p>
                              ) : null}
                            </div>
                            <span className="font-mono text-xs text-text-muted">
                              {role.filled_count} / {role.slots} filled
                            </span>
                          </div>
                          <ProgressBar value={role.filled_count} max={role.slots} />
                          <div className="flex flex-wrap gap-1.5">
                            {role.skills.map((s) => (
                              <SkillChip
                                key={s.id}
                                name={s.name}
                                required={s.importance === "required"}
                              />
                            ))}
                          </div>
                          {!isCompletedLocked ? (
                            <div className="flex flex-wrap gap-2 pt-1">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => startEditRole(role)}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit role
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => void handleToggleRoleRecruiting(role)}
                              >
                                {role.is_open ? "Pause recruiting" : "Reopen recruiting"}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={role.filled_count > 0}
                                onClick={() => void handleDeleteRole(role.id)}
                                title={
                                  role.filled_count > 0
                                    ? "Roles with accepted members cannot be deleted"
                                    : "Delete role"
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Delete
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!project && localRoles.length > 0 ? (
                    <div className="space-y-3">
                      {localRoles.map((role) => (
                        <div
                          key={role.localId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border bg-bg/50 p-4"
                        >
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-text-primary">
                              {role.title} · {role.slots} slot(s)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {role.requiredSkills.map((s) => (
                                <SkillChip key={s.id} name={s.name} required />
                              ))}
                              {role.niceSkills.map((s) => (
                                <SkillChip key={s.id} name={s.name} />
                              ))}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleDeleteRole(role.localId)}
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!isCompletedLocked && (totalRoleCount < 8 || editingRoleId) ? (
                    <div className="space-y-4 rounded-[16px] border border-border bg-surface p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-text-primary">
                          {editingRoleId ? "Edit Collaborator Role" : "Add Collaborator Role"}
                        </h3>
                        {editingRoleId ? (
                          <Button type="button" variant="ghost" size="sm" onClick={resetRoleForm}>
                            Cancel edit
                          </Button>
                        ) : null}
                      </div>

                      {roleError ? (
                        <InlineAlert
                          tone="danger"
                          title="Role validation"
                          description={roleError}
                        />
                      ) : null}

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <Input
                            label="Role title"
                            placeholder="e.g. Frontend Engineer, UI Designer"
                            value={roleTitle}
                            maxLength={80}
                            onChange={(e) => setRoleTitle(e.target.value)}
                          />
                        </div>
                        <Input
                          label="Open slots"
                          type="number"
                          min={Math.max(1, editingFilledCount)}
                          max={20}
                          value={roleSlots}
                          onChange={(e) => setRoleSlots(Number(e.target.value) || 1)}
                          hint={
                            editingFilledCount > 0
                              ? `${editingFilledCount} already filled (min floor)`
                              : undefined
                          }
                        />
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label htmlFor="role-exp-level" className="block text-sm font-medium">
                            Experience level
                          </label>
                          <select
                            id="role-exp-level"
                            value={roleExperience}
                            onChange={(e) => setRoleExperience(e.target.value as ExperienceLevel)}
                            className="flex h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
                          >
                            <option value="beginner">Beginner</option>
                            <option value="intermediate">Intermediate</option>
                            <option value="advanced">Advanced</option>
                          </select>
                        </div>
                        <Textarea
                          label="Role expectations"
                          rows={2}
                          maxLength={2000}
                          placeholder="What will this collaborator own each week?"
                          value={roleDescription}
                          onChange={(e) => setRoleDescription(e.target.value)}
                        />
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <SkillTagInput
                          label="Required skills (min 1 to publish)"
                          catalog={skillOptions}
                          selected={roleReqSkills}
                          maxTags={12}
                          placeholder="Search required skills..."
                          onChange={setRoleReqSkills}
                        />
                        <SkillTagInput
                          label="Nice-to-have skills (optional)"
                          catalog={niceSkillCatalog}
                          selected={roleNiceSkills}
                          maxTags={8}
                          placeholder="Search bonus skills..."
                          onChange={setRoleNiceSkills}
                        />
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        loading={savingRole}
                        onClick={() => void handleSaveRole()}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        {editingRoleId ? "Save role changes" : "Add role"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                      4. Collaboration Logistics & Links
                    </h2>
                    <p className="text-sm text-text-secondary">
                      Help candidates understand expected pace, location, and external links.
                    </p>
                  </div>

                  <SwitchField
                    label="Remote collaboration"
                    description="Collaborators can contribute from anywhere asynchronously."
                    checked={isRemote}
                    disabled={isCompletedLocked}
                    onCheckedChange={setIsRemote}
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label={isRemote ? "Location / timezone (optional)" : "Campus or city"}
                      disabled={isCompletedLocked}
                      placeholder="Austin, TX · CST"
                      maxLength={80}
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                    <div className="space-y-1.5">
                      <label htmlFor="expected-duration" className="block text-sm font-medium">
                        Expected duration
                      </label>
                      <select
                        id="expected-duration"
                        disabled={isCompletedLocked}
                        value={expectedDuration}
                        onChange={(e) => setExpectedDuration(e.target.value)}
                        className="flex h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
                      >
                        {PROJECT_DURATION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className={cn(isCompletedLocked && "pointer-events-none opacity-60")}>
                    <SliderField
                      label="Weekly commitment per collaborator"
                      value={weeklyHours}
                      min={1}
                      max={40}
                      unit=" hrs/wk"
                      onChange={setWeeklyHours}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Repository URL (optional)"
                      disabled={isCompletedLocked}
                      placeholder="https://github.com/team/project"
                      value={repositoryUrl}
                      onChange={(e) => setRepositoryUrl(e.target.value)}
                    />
                    <Input
                      label="Website or prototype URL (optional)"
                      disabled={isCompletedLocked}
                      placeholder="https://demo.creatorconnect.app"
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                    />
                  </div>
                </div>
              ) : null}

              {step === 4 ? (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                      5. Review & Publish
                    </h2>
                    <p className="text-sm text-text-secondary">
                      Verify your completeness checklist and preview how collaborators see your
                      page.
                    </p>
                  </div>

                  {!user?.is_verified ? (
                    <InlineAlert
                      tone="warning"
                      title="Email verification required"
                      description="You can save drafts anytime, but you must verify your email address before publishing to the public directory."
                    />
                  ) : null}

                  <Card className="space-y-3 bg-bg/50 p-4">
                    <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                      Publish Readiness Checklist
                    </p>
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-center gap-2">
                        {title.trim().length >= 5 && summary.trim().length >= 20 ? (
                          <CheckCircle2 className="h-4 w-4 text-status-success" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-status-warning" />
                        )}
                        <span>Title (5+ chars) & pitch summary (20+ chars)</span>
                      </li>
                      <li className="flex items-center gap-2">
                        {description.trim().length >= 100 ? (
                          <CheckCircle2 className="h-4 w-4 text-status-success" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-status-warning" />
                        )}
                        <span>
                          Full project overview ({description.trim().length}/100 min chars)
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        {(project?.roles ?? []).some((r) =>
                          r.skills.some((s) => s.importance === "required"),
                        ) ? (
                          <CheckCircle2 className="h-4 w-4 text-status-success" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-status-warning" />
                        )}
                        <span>At least 1 collaborator role with 1+ required skill</span>
                      </li>
                      <li className="flex items-center gap-2">
                        {user?.is_verified ? (
                          <CheckCircle2 className="h-4 w-4 text-status-success" />
                        ) : (
                          <Lock className="h-4 w-4 text-status-warning" />
                        )}
                        <span>Verified creator email</span>
                      </li>
                    </ul>
                    {project?.publish_missing_items.length ? (
                      <div className="pt-2 text-xs text-status-danger">
                        {project.publish_missing_items.map((item) => (
                          <p key={item}>• {item}</p>
                        ))}
                      </div>
                    ) : null}
                  </Card>

                  <div className="space-y-4 rounded-[20px] border border-border bg-surface p-5">
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt={title}
                        className="h-44 w-full rounded-[14px] object-cover"
                      />
                    ) : (
                      <ProjectCover title={category} />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={project?.status ?? "draft"} />
                      <Badge tone="neutral">{category}</Badge>
                      <Badge tone="neutral">{stage}</Badge>
                    </div>
                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-text-primary">
                        {title || "Untitled project"}
                      </h3>
                      <p className="mt-1 text-sm text-text-secondary">{summary}</p>
                    </div>
                    <div className="border-t border-border pt-4">
                      <SafeMarkdown content={description} />
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={step === 0}
                  onClick={() => void handleGoToStep(step - 1)}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Previous
                </Button>

                {step < WIZARD_STEPS.length - 1 ? (
                  <Button type="button" onClick={() => void handleGoToStep(step + 1)}>
                    Continue
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : project?.status === "draft" || !project ? (
                  <Button
                    type="button"
                    loading={publishing}
                    disabled={
                      !user?.is_verified ||
                      !basicsValid ||
                      description.trim().length < 100 ||
                      (project ? !project.can_publish : localRoles.length === 0)
                    }
                    onClick={() => void handlePublish()}
                  >
                    <Rocket className="h-4 w-4" aria-hidden="true" />
                    Publish project
                  </Button>
                ) : (
                  <Button asChild>
                    <Link to={`/projects/${project.slug}`}>
                      View live project
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default ProjectWizardPage;
