import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  Check,
  ExternalLink,
  FolderKanban,
  GripVertical,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { useAuthStore, VerificationBanner } from "@/features/auth";
import {
  checkUsernameAvailability,
  CompletenessRing,
  createPortfolioItem,
  deletePortfolioItem,
  fetchCompletedProjectsForPrefill,
  fetchMyProfile,
  removeAvatar,
  reorderPortfolioItems,
  replaceMySkills,
  searchSkillsCatalog,
  SkillsEditor,
  SUGGESTED_INTERESTS,
  updateMyProfile,
  updatePortfolioItem,
  uploadAvatar,
  uploadPortfolioImage,
  type CompletedProjectPrefill,
  type EditableUserSkill,
  type ExperienceLevel,
  type MyProfile,
  type PortfolioItem,
  type SkillCatalogItem,
} from "@/features/profile";
import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { FileUpload } from "@/shared/components/ui/FileUpload";
import { IconButton } from "@/shared/components/ui/IconButton";
import { Input, SliderField, SwitchField, Textarea } from "@/shared/components/ui/Inputs";
import { Tabs } from "@/shared/components/ui/Navigation";
import { Skeleton, SkeletonCard } from "@/shared/components/ui/Skeleton";
import { ApiRequestError } from "@/shared/lib/api";
import { cn } from "@/shared/lib/cn";

export function ProfileSettingsPage() {
  const refreshAuthUser = useAuthStore((s) => s.refreshUser);

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [catalog, setCatalog] = useState<SkillCatalogItem[]>([]);
  const [completedProjects, setCompletedProjects] = useState<CompletedProjectPrefill[]>([]);

  // Basic profile fields
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string | null;
  }>({ checking: false });
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("beginner");
  const [availabilityHours, setAvailabilityHours] = useState(10);
  const [openToCollaborate, setOpenToCollaborate] = useState(true);
  const [interests, setInterests] = useState<string[]>([]);
  const [links, setLinks] = useState({
    website: "",
    github: "",
    linkedin: "",
    dribbble: "",
    behance: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Skills tab state
  const [editableSkills, setEditableSkills] = useState<EditableUserSkill[]>([]);
  const [savingSkills, setSavingSkills] = useState(false);

  // Portfolio tab state
  const [portfolioTitle, setPortfolioTitle] = useState("");
  const [portfolioDescription, setPortfolioDescription] = useState("");
  const [portfolioProjectUrl, setPortfolioProjectUrl] = useState("");
  const [portfolioRepoUrl, setPortfolioRepoUrl] = useState("");
  const [portfolioTagsRaw, setPortfolioTagsRaw] = useState("");
  const [portfolioImages, setPortfolioImages] = useState<string[]>([]);
  const [linkedProjectId, setLinkedProjectId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [savingPortfolio, setSavingPortfolio] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PortfolioItem | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const syncFromProfile = useCallback((prof: MyProfile) => {
    setProfile(prof);
    setFullName(prof.full_name);
    setUsername(prof.username);
    setHeadline(prof.headline ?? "");
    setBio(prof.bio ?? "");
    setLocation(prof.location ?? "");
    setExperienceLevel(prof.experience_level);
    setAvailabilityHours(prof.availability_hours_per_week);
    setOpenToCollaborate(prof.open_to_collaborate);
    setInterests(prof.interests);
    setLinks({
      website: prof.links.website ?? "",
      github: prof.links.github ?? "",
      linkedin: prof.links.linkedin ?? "",
      dribbble: prof.links.dribbble ?? "",
      behance: prof.links.behance ?? "",
    });
    setEditableSkills(
      prof.skills.map((s) => ({
        skill_id: s.skill_id,
        name: s.name,
        category: s.category,
        proficiency: s.proficiency,
        years_experience: Number(s.years_experience),
      })),
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchMyProfile(), searchSkillsCatalog(), fetchCompletedProjectsForPrefill()])
      .then(([prof, cat, completed]) => {
        if (cancelled) return;
        syncFromProfile(prof);
        setCatalog(cat.items);
        setCompletedProjects(completed);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Could not load profile.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [syncFromProfile]);

  useEffect(() => {
    if (!profile) return;
    const candidate = username.trim().toLowerCase();
    if (!candidate || candidate === profile.username) {
      setUsernameStatus({ checking: false });
      return;
    }

    setUsernameStatus({ checking: true });
    const timer = window.setTimeout(() => {
      checkUsernameAvailability(candidate)
        .then((res) =>
          setUsernameStatus({ checking: false, available: res.available, reason: res.reason }),
        )
        .catch(() => setUsernameStatus({ checking: false }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [username, profile]);

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileError(null);
    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        full_name: fullName.trim(),
        username: username.trim().toLowerCase(),
        headline: headline.trim() || null,
        bio: bio.trim() || null,
        location: location.trim() || null,
        experience_level: experienceLevel,
        availability_hours_per_week: availabilityHours,
        open_to_collaborate: openToCollaborate,
        interests,
        links: {
          website: links.website.trim() || null,
          github: links.github.trim() || null,
          linkedin: links.linkedin.trim() || null,
          dribbble: links.dribbble.trim() || null,
          behance: links.behance.trim() || null,
        },
      });
      syncFromProfile(updated);
      await refreshAuthUser();
      toast.success("Profile changes saved.");
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setProfileError(err.details?.[0]?.message ?? err.message);
      } else {
        setProfileError("Could not save profile.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    try {
      await uploadAvatar(file);
      const updated = await fetchMyProfile();
      syncFromProfile(updated);
      await refreshAuthUser();
      toast.success("Profile avatar updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload avatar.");
    }
  };

  const handleRemoveAvatar = async () => {
    try {
      const updated = await removeAvatar();
      syncFromProfile(updated);
      await refreshAuthUser();
      toast.success("Avatar removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove avatar.");
    }
  };

  const handleSaveSkills = async () => {
    setSavingSkills(true);
    try {
      const updated = await replaceMySkills(
        editableSkills.map((s) => ({
          skill_id: s.skill_id,
          proficiency: s.proficiency,
          years_experience: s.years_experience,
        })),
      );
      syncFromProfile(updated);
      await refreshAuthUser();
      toast.success("Skills updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save skills.");
    } finally {
      setSavingSkills(false);
    }
  };

  const resetPortfolioForm = () => {
    setPortfolioTitle("");
    setPortfolioDescription("");
    setPortfolioProjectUrl("");
    setPortfolioRepoUrl("");
    setPortfolioTagsRaw("");
    setPortfolioImages([]);
    setLinkedProjectId(null);
    setEditingItemId(null);
  };

  const handleUploadPortfolioImage = async (file: File | null) => {
    if (!file || portfolioImages.length >= 4) return;
    try {
      const uploaded = await uploadPortfolioImage(file);
      setPortfolioImages((prev) => [...prev, uploaded.url]);
      toast.success("Portfolio image uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed.");
    }
  };

  const handleSavePortfolioItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (portfolioTitle.trim().length < 2) {
      toast.error("Enter a portfolio title (at least 2 characters).");
      return;
    }

    setSavingPortfolio(true);
    const payload = {
      title: portfolioTitle.trim(),
      description: portfolioDescription.trim() || null,
      project_url: portfolioProjectUrl.trim() || null,
      repository_url: portfolioRepoUrl.trim() || null,
      image_urls: portfolioImages,
      tags: portfolioTagsRaw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      linked_project_id: linkedProjectId,
    };

    try {
      if (editingItemId) {
        await updatePortfolioItem(editingItemId, payload);
        toast.success("Portfolio item updated.");
      } else {
        await createPortfolioItem(payload);
        toast.success("Portfolio item added.");
      }
      resetPortfolioForm();
      const updated = await fetchMyProfile();
      syncFromProfile(updated);
      await refreshAuthUser();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save portfolio item.");
    } finally {
      setSavingPortfolio(false);
    }
  };

  const handleReorderByIndices = async (fromIndex: number, toIndex: number) => {
    if (!profile) return;
    const list = [...profile.portfolio_items];
    if (toIndex < 0 || toIndex >= list.length) return;
    const [moved] = list.splice(fromIndex, 1);
    if (!moved) return;
    list.splice(toIndex, 0, moved);
    setProfile({ ...profile, portfolio_items: list });
    try {
      const next = await reorderPortfolioItems(list.map((i) => i.id));
      setProfile((prev) => (prev ? { ...prev, portfolio_items: next } : prev));
    } catch {
      toast.error("Could not reorder portfolio items.");
    }
  };

  const handleConfirmDeletePortfolio = async () => {
    if (!deleteTarget) return;
    try {
      await deletePortfolioItem(deleteTarget.id);
      setDeleteTarget(null);
      const updated = await fetchMyProfile();
      syncFromProfile(updated);
      await refreshAuthUser();
      toast.success("Portfolio item removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove portfolio item.");
    }
  };

  const handlePrefillProject = (project: CompletedProjectPrefill) => {
    setEditingItemId(null);
    setLinkedProjectId(project.id);
    setPortfolioTitle(project.title);
    setPortfolioDescription(project.summary);
    setPortfolioProjectUrl(project.website_url ?? "");
    setPortfolioRepoUrl(project.repository_url ?? "");
    setPortfolioTagsRaw(project.tags.join(", "));
    toast.info(`Pre-filled details from "${project.title}".`);
  };

  const navItems: AppNavItem[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      to: "/dashboard",
      icon: <UserCheck className="h-4 w-4" />,
    },
    {
      id: "projects",
      label: "My Projects",
      to: "/my-projects",
      icon: <FolderKanban className="h-4 w-4" />,
    },
    {
      id: "profile",
      label: "Edit Profile",
      to: "/settings/profile",
      icon: <Briefcase className="h-4 w-4" />,
      active: true,
    },
    {
      id: "people",
      label: "People",
      to: "/people",
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: "security",
      label: "Account & Security",
      to: "/settings/security",
      icon: <ShieldCheck className="h-4 w-4" />,
    },
  ];

  if (loading || !profile) {
    return (
      <AppLayout
        title="Profile & Portfolio"
        description="Edit your public profile, skills, and portfolio projects."
        navItems={navItems}
        unreadCount={0}
      >
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <SkeletonCard />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout
      title="Profile & Portfolio"
      description="Tune how project leads and potential collaborators discover your work."
      navItems={navItems}
      userLabel={`@${profile.username}`}
      unreadCount={0}
      banner={<VerificationBanner />}
      primaryAction={
        <Button asChild variant="secondary" size="sm">
          <Link to={`/u/${profile.username}`}>
            View public profile
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div>
          <Tabs
            tabs={[
              {
                id: "profile",
                label: "Profile Details",
                content: (
                  <Card className="space-y-6">
                    {profileError ? <InlineAlert tone="danger" title={profileError} /> : null}

                    <div className="flex flex-wrap items-center gap-5 border-b border-border pb-6">
                      <Avatar
                        name={fullName || profile.full_name}
                        src={profile.avatar_url}
                        size="lg"
                      />
                      <div className="flex-1 space-y-2">
                        <FileUpload
                          label="Profile avatar (JPG/PNG/WebP ≤ 2 MB)"
                          cropSquare={true}
                          onFileSelect={(file) => void handleAvatarUpload(file)}
                        />
                        {profile.avatar_url ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleRemoveAvatar()}
                          >
                            Remove current photo
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <form
                      noValidate
                      onSubmit={(e) => void handleSaveProfile(e)}
                      className="space-y-5"
                    >
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Input
                          label="Full name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                        />
                        <div className="space-y-1">
                          <Input
                            label="Username"
                            value={username}
                            disabled={!profile.can_change_username}
                            onChange={(e) => setUsername(e.target.value.toLowerCase())}
                            hint={
                              !profile.can_change_username && profile.username_next_change_at
                                ? `Locked until ${new Date(profile.username_next_change_at).toLocaleDateString()}`
                                : usernameStatus.checking
                                  ? "Checking availability..."
                                  : usernameStatus.available === true
                                    ? "Available!"
                                    : usernameStatus.available === false
                                      ? (usernameStatus.reason ?? "Unavailable")
                                      : "Public share URL: /u/" + username
                            }
                          />
                        </div>
                      </div>

                      <Input
                        label="Headline"
                        maxLength={100}
                        placeholder="Frontend & Design Systems Engineer"
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                      />

                      <Textarea
                        label="Bio"
                        rows={4}
                        maxLength={1000}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Share what you build, how you collaborate, and recent wins."
                      />

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Input
                          label="Location"
                          maxLength={80}
                          placeholder="London, UK · Remote"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                        />
                        <div className="space-y-1.5">
                          <label htmlFor="exp-level" className="block text-sm font-medium">
                            Experience level
                          </label>
                          <select
                            id="exp-level"
                            value={experienceLevel}
                            onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                            className="flex h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary"
                          >
                            <option value="beginner">Beginner</option>
                            <option value="intermediate">Intermediate</option>
                            <option value="advanced">Advanced</option>
                          </select>
                        </div>
                      </div>

                      <SliderField
                        label="Weekly availability"
                        value={availabilityHours}
                        min={1}
                        max={40}
                        unit=" hrs/wk"
                        onChange={setAvailabilityHours}
                      />

                      <SwitchField
                        label="Open to collaborate"
                        description="Appear in People Directory and allow direct project invitations."
                        checked={openToCollaborate}
                        onCheckedChange={setOpenToCollaborate}
                      />

                      <div className="space-y-2">
                        <span className="block text-sm font-medium">
                          Interests ({interests.length}/10)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {SUGGESTED_INTERESTS.map((label) => {
                            const active = interests.some(
                              (item) => item.toLowerCase() === label.toLowerCase(),
                            );
                            return (
                              <button
                                key={label}
                                type="button"
                                onClick={() =>
                                  setInterests((prev) =>
                                    active
                                      ? prev.filter((x) => x.toLowerCase() !== label.toLowerCase())
                                      : prev.length < 10
                                        ? [...prev, label]
                                        : prev,
                                  )
                                }
                                className={cn(
                                  "rounded-full border px-3 py-1 text-xs font-medium",
                                  active
                                    ? "border-accent bg-accent text-accent-fg"
                                    : "border-border bg-surface text-text-secondary",
                                )}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-3 border-t border-border pt-4">
                        <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                          External links
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input
                            label="Website"
                            placeholder="https://yoursite.dev"
                            value={links.website}
                            onChange={(e) => setLinks((l) => ({ ...l, website: e.target.value }))}
                          />
                          <Input
                            label="GitHub"
                            placeholder="https://github.com/handle"
                            value={links.github}
                            onChange={(e) => setLinks((l) => ({ ...l, github: e.target.value }))}
                          />
                          <Input
                            label="LinkedIn"
                            placeholder="https://linkedin.com/in/handle"
                            value={links.linkedin}
                            onChange={(e) => setLinks((l) => ({ ...l, linkedin: e.target.value }))}
                          />
                          <Input
                            label="Dribbble / Behance"
                            placeholder="https://dribbble.com/handle"
                            value={links.dribbble}
                            onChange={(e) => setLinks((l) => ({ ...l, dribbble: e.target.value }))}
                          />
                        </div>
                      </div>

                      <Button type="submit" variant="primary" loading={savingProfile}>
                        Save profile details
                      </Button>
                    </form>
                  </Card>
                ),
              },
              {
                id: "skills",
                label: `Skills (${profile.skills.length})`,
                content: (
                  <Card className="space-y-6">
                    <SkillsEditor
                      catalog={catalog}
                      value={editableSkills}
                      onChange={setEditableSkills}
                    />
                    <div className="border-t border-border pt-4">
                      <Button
                        type="button"
                        variant="primary"
                        loading={savingSkills}
                        onClick={() => void handleSaveSkills()}
                      >
                        Save skills ({editableSkills.length})
                      </Button>
                    </div>
                  </Card>
                ),
              },
              {
                id: "portfolio",
                label: `Portfolio (${profile.portfolio_items.length}/12)`,
                content: (
                  <div className="space-y-6">
                    {completedProjects.length > 0 ? (
                      <Card className="space-y-3">
                        <p className="text-sm font-semibold">
                          Add from completed CreatorConnect projects
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {completedProjects.map((proj) => (
                            <Button
                              key={proj.id}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handlePrefillProject(proj)}
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              Pre-fill {proj.title}
                            </Button>
                          ))}
                        </div>
                      </Card>
                    ) : null}

                    <Card className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold">
                          {editingItemId ? "Edit portfolio item" : "Add portfolio item"}
                        </h2>
                        {editingItemId ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={resetPortfolioForm}
                          >
                            Cancel edit
                          </Button>
                        ) : null}
                      </div>

                      <form
                        noValidate
                        onSubmit={(e) => void handleSavePortfolioItem(e)}
                        className="space-y-4"
                      >
                        <Input
                          label="Project title"
                          placeholder="Open Campus Transit Tracker"
                          value={portfolioTitle}
                          onChange={(e) => setPortfolioTitle(e.target.value)}
                        />
                        <Textarea
                          label="Description"
                          maxLength={500}
                          rows={3}
                          value={portfolioDescription}
                          onChange={(e) => setPortfolioDescription(e.target.value)}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input
                            label="Live demo / project URL"
                            placeholder="https://demo.example.dev"
                            value={portfolioProjectUrl}
                            onChange={(e) => setPortfolioProjectUrl(e.target.value)}
                          />
                          <Input
                            label="Repository URL"
                            placeholder="https://github.com/user/repo"
                            value={portfolioRepoUrl}
                            onChange={(e) => setPortfolioRepoUrl(e.target.value)}
                          />
                        </div>
                        <Input
                          label="Skills / tags (comma separated)"
                          placeholder="React, TypeScript, PostgreSQL"
                          value={portfolioTagsRaw}
                          onChange={(e) => setPortfolioTagsRaw(e.target.value)}
                        />

                        {portfolioImages.length < 4 ? (
                          <FileUpload
                            label={`Attach showcase image (${portfolioImages.length}/4)`}
                            cropSquare={false}
                            onFileSelect={(file) => void handleUploadPortfolioImage(file)}
                          />
                        ) : null}
                        {portfolioImages.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {portfolioImages.map((imgUrl) => (
                              <div key={imgUrl} className="relative">
                                <img
                                  src={imgUrl}
                                  alt="Portfolio attachment"
                                  className="h-16 w-24 rounded-md border border-border object-cover"
                                />
                                <button
                                  type="button"
                                  aria-label="Remove uploaded image"
                                  onClick={() =>
                                    setPortfolioImages((prev) => prev.filter((u) => u !== imgUrl))
                                  }
                                  className="mt-1 block text-[11px] text-status-danger hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        <Button
                          type="submit"
                          variant="primary"
                          loading={savingPortfolio}
                          disabled={!editingItemId && profile.portfolio_items.length >= 12}
                        >
                          {editingItemId ? "Save portfolio changes" : "Add to portfolio"}
                        </Button>
                      </form>
                    </Card>

                    {profile.portfolio_items.length > 0 ? (
                      <div className="space-y-3">
                        <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                          Showcase order (drag or use arrows)
                        </p>
                        {profile.portfolio_items.map((item, idx) => (
                          <Card
                            key={item.id}
                            className="flex flex-wrap items-start justify-between gap-4"
                          >
                            <div
                              draggable
                              onDragStart={() => setDraggedId(item.id)}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => {
                                if (!draggedId || draggedId === item.id) return;
                                const fromIdx = profile.portfolio_items.findIndex(
                                  (p) => p.id === draggedId,
                                );
                                if (fromIdx !== -1) {
                                  void handleReorderByIndices(fromIdx, idx);
                                }
                                setDraggedId(null);
                              }}
                              className="flex min-w-0 flex-1 items-start gap-3"
                            >
                              <GripVertical
                                className="mt-1 h-4 w-4 shrink-0 cursor-grab text-text-muted"
                                aria-hidden="true"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-semibold text-text-primary">{item.title}</h3>
                                  {item.linked_project_id ? (
                                    <Badge tone="lime">CreatorConnect Build</Badge>
                                  ) : null}
                                </div>
                                {item.description ? (
                                  <p className="text-sm text-text-secondary">{item.description}</p>
                                ) : null}
                                {item.tags.length > 0 ? (
                                  <div className="flex flex-wrap gap-1 pt-1">
                                    {item.tags.map((t) => (
                                      <SkillChip key={t} name={t} />
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={`Move ${item.title} up`}
                                disabled={idx === 0}
                                icon={<ArrowUp className="h-4 w-4" />}
                                onClick={() => void handleReorderByIndices(idx, idx - 1)}
                              />
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={`Move ${item.title} down`}
                                disabled={idx === profile.portfolio_items.length - 1}
                                icon={<ArrowDown className="h-4 w-4" />}
                                onClick={() => void handleReorderByIndices(idx, idx + 1)}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingItemId(item.id);
                                  setPortfolioTitle(item.title);
                                  setPortfolioDescription(item.description ?? "");
                                  setPortfolioProjectUrl(item.project_url ?? "");
                                  setPortfolioRepoUrl(item.repository_url ?? "");
                                  setPortfolioTagsRaw(item.tags.join(", "));
                                  setPortfolioImages(item.image_urls);
                                  setLinkedProjectId(item.linked_project_id);
                                }}
                              >
                                Edit
                              </Button>
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={`Delete ${item.title}`}
                                icon={<Trash2 className="h-4 w-4 text-status-danger" />}
                                onClick={() => setDeleteTarget(item)}
                              />
                            </div>
                          </Card>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ),
              },
            ]}
          />
        </div>

        <aside className="space-y-6">
          <Card>
            <CompletenessRing
              score={profile.profile_completeness}
              nextSteps={profile.completeness_next_steps}
            />
          </Card>

          <Card className="space-y-4">
            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
              Live public preview
            </p>
            <div className="flex items-center gap-3">
              <Avatar name={fullName || profile.full_name} src={profile.avatar_url} size="md" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-text-primary">
                  {fullName || profile.full_name}
                </p>
                <p className="truncate font-mono text-xs text-text-muted">
                  @{username || profile.username}
                </p>
              </div>
            </div>
            <p className="text-sm text-text-secondary">
              {headline || "Add a clear headline so teams know your strength at a glance."}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={openToCollaborate ? "lime" : "neutral"}>
                {openToCollaborate ? (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Open to collaborate
                  </span>
                ) : (
                  "Not seeking projects"
                )}
              </Badge>
              <Badge tone="outline">{availabilityHours} hrs/wk</Badge>
            </div>
            {editableSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
                {editableSkills.slice(0, 5).map((s) => (
                  <SkillChip key={s.skill_id} name={s.name} proficiency={s.proficiency} />
                ))}
              </div>
            ) : null}
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete portfolio item?"
        description={`Remove "${deleteTarget?.title ?? ""}" from your public portfolio showcase?`}
        confirmLabel="Delete item"
        destructive={true}
        onConfirm={() => void handleConfirmDeletePortfolio()}
      />
    </AppLayout>
  );
}

export default ProfileSettingsPage;
