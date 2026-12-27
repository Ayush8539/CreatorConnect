import {
  Activity,
  BellRing,
  FolderKanban,
  Home,
  Inbox,
  LayoutGrid,
  MousePointerClick,
  Palette,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar, AvatarStack } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip, StatusPill } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { ApplicationCard, PersonCard, ProjectCard, TaskCard } from "@/shared/components/ui/Card";
import { CommandPalette, type CommandItem } from "@/shared/components/ui/CommandPalette";
import {
  CommentThread,
  FilterBar,
  KanbanColumn,
  KanbanMoveMenu,
  MarkdownEditor,
  NotificationListItem,
  RoleCard,
} from "@/shared/components/ui/Composites";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import {
  Accordion,
  KeyValueList,
  Pagination,
  SortableTable,
  StatTile,
  Timeline,
  type TableColumn,
} from "@/shared/components/ui/DataDisplay";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/Dialog";
import { Drawer } from "@/shared/components/ui/Drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/DropdownMenu";
import {
  Banner,
  EmptyState,
  ErrorState,
  InlineAlert,
  ProgressBar,
  Spinner,
} from "@/shared/components/ui/Feedback";
import { FileUpload } from "@/shared/components/ui/FileUpload";
import { IconButton } from "@/shared/components/ui/IconButton";
import {
  CheckboxField,
  DatePicker,
  Input,
  PasswordInput,
  RadioGroupField,
  SearchableCombobox,
  SelectField,
  SliderField,
  SwitchField,
  Textarea,
} from "@/shared/components/ui/Inputs";
import { Breadcrumbs, Stepper } from "@/shared/components/ui/Navigation";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipProvider,
} from "@/shared/components/ui/Overlays";
import {
  SkeletonCard,
  SkeletonProfile,
  SkeletonRow,
  SkeletonTable,
} from "@/shared/components/ui/Skeleton";
import { SkillTagInput, type SkillOption } from "@/shared/components/ui/SkillTagInput";
import { ThemeToggle } from "@/shared/components/ui/ThemeToggle";
import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";
import { WorkspaceLayout } from "@/shared/layouts/WorkspaceLayout";
import { cn } from "@/shared/lib/cn";
import { useThemeStore } from "@/shared/lib/themeStore";

type GallerySectionId = "tokens" | "actions" | "inputs" | "feedback" | "cards" | "workspace";

const GALLERY_SECTIONS: { id: GallerySectionId; label: string; hint: string }[] = [
  { id: "tokens", label: "01 · Tokens", hint: "Colors, contrast & type" },
  { id: "actions", label: "02 · Actions", hint: "Buttons, dialogs & menus" },
  { id: "inputs", label: "03 · Inputs", hint: "Forms, skills & sliders" },
  { id: "feedback", label: "04 · Feedback", hint: "Alerts, loaders & empty states" },
  { id: "cards", label: "05 · Cards & Data", hint: "Cards, tables & badges" },
  { id: "workspace", label: "06 · Workspace", hint: "Kanban, roles & layouts" },
];

const SAMPLE_SKILLS: SkillOption[] = [
  { id: "react", name: "React", category: "Frontend" },
  { id: "ts", name: "TypeScript", category: "Frontend" },
  { id: "fastapi", name: "FastAPI", category: "Backend" },
  { id: "postgres", name: "PostgreSQL", category: "Data" },
  { id: "figma", name: "Figma", category: "Design" },
  { id: "tailwind", name: "Tailwind CSS", category: "Frontend" },
];

interface SampleRow {
  id: string;
  project: string;
  role: string;
  status: "open" | "in_progress" | "completed";
  slots: string;
}

const SAMPLE_ROWS: SampleRow[] = [
  { id: "1", project: "Campus Pantry", role: "Frontend Engineer", status: "open", slots: "1 / 2" },
  {
    id: "2",
    project: "StudySync",
    role: "Product Designer",
    status: "in_progress",
    slots: "1 / 1",
  },
  { id: "3", project: "OpenAudit", role: "Backend Lead", status: "completed", slots: "2 / 2" },
];

const TABLE_COLUMNS: TableColumn<SampleRow>[] = [
  { key: "project", label: "Project", sortable: true },
  { key: "role", label: "Role", sortable: true },
  {
    key: "status",
    label: "Status",
    render: (row) => <StatusPill status={row.status} />,
  },
  {
    key: "slots",
    label: "Filled",
    render: (row) => <span className="font-mono text-xs">{row.slots}</span>,
  },
];

export function DesignSystemPage() {
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const resolvedTheme = useThemeStore((s) => s.resolved);

  const [activeSection, setActiveSection] = useState<GallerySectionId>("tokens");
  const [commandOpen, setCommandOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showBanner, setShowBanner] = useState(true);

  const [inputVal, setInputVal] = useState("Campus Meal Tracker");
  const [bioVal, setBioVal] = useState(
    "Building collaborative campus tools with FastAPI and React.",
  );
  const [passwordVal, setPasswordVal] = useState("CreatorConnect2026");
  const [selectVal, setSelectVal] = useState("intermediate");
  const [comboVal, setComboVal] = useState("react");
  const [selectedSkills, setSelectedSkills] = useState<SkillOption[]>([
    SAMPLE_SKILLS[0]!,
    SAMPLE_SKILLS[2]!,
  ]);
  const [checked, setChecked] = useState(true);
  const [radioVal, setRadioVal] = useState("both");
  const [openToCollab, setOpenToCollab] = useState(true);
  const [hours, setHours] = useState(12);
  const [bookmarked, setBookmarked] = useState(false);
  const [page, setPage] = useState(1);
  const [workspaceTab, setWorkspaceTab] = useState("tasks");
  const [markdown, setMarkdown] = useState(
    "# Project Goals\n- Ship MVP in 4 weeks\n- Weekly demos",
  );
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState([
    { id: "remote", label: "Remote only" },
    { id: "skill-react", label: "Skill: React" },
  ]);
  const [kanbanTasks, setKanbanTasks] = useState([
    {
      id: "t1",
      title: "Wire PostgreSQL row lock on accept",
      col: "todo",
      priority: "urgent" as const,
    },
    {
      id: "t2",
      title: "Design role card slots badge",
      col: "in_progress",
      priority: "high" as const,
    },
    { id: "t3", title: "Review auth cookie specs", col: "review", priority: "medium" as const },
  ]);
  const [comments, setComments] = useState([
    {
      id: "c1",
      author: "Meera Patel",
      timestamp: "2h ago",
      body: "Updated the mobile filter drawer spacing to 16px.",
    },
  ]);

  const galleryNavItems: AppNavItem[] = [
    {
      id: "tokens",
      label: "01 · Tokens",
      to: "/design-system",
      icon: <Palette className="h-4 w-4" />,
      active: activeSection === "tokens",
      onClick: () => setActiveSection("tokens"),
    },
    {
      id: "actions",
      label: "02 · Actions",
      to: "/design-system",
      icon: <MousePointerClick className="h-4 w-4" />,
      active: activeSection === "actions",
      onClick: () => setActiveSection("actions"),
    },
    {
      id: "inputs",
      label: "03 · Inputs",
      to: "/design-system",
      icon: <SlidersHorizontal className="h-4 w-4" />,
      active: activeSection === "inputs",
      onClick: () => setActiveSection("inputs"),
    },
    {
      id: "feedback",
      label: "04 · Feedback",
      to: "/design-system",
      icon: <BellRing className="h-4 w-4" />,
      active: activeSection === "feedback",
      onClick: () => setActiveSection("feedback"),
    },
    {
      id: "cards",
      label: "05 · Cards & Data",
      to: "/design-system",
      icon: <LayoutGrid className="h-4 w-4" />,
      active: activeSection === "cards",
      onClick: () => setActiveSection("cards"),
    },
    {
      id: "workspace",
      label: "06 · Workspace",
      to: "/design-system",
      icon: <FolderKanban className="h-4 w-4" />,
      active: activeSection === "workspace",
      onClick: () => setActiveSection("workspace"),
    },
    {
      id: "landing",
      label: "Landing Page",
      to: "/",
      icon: <Home className="h-4 w-4" />,
    },
    {
      id: "status",
      label: "System Status",
      to: "/status",
      icon: <Activity className="h-4 w-4" />,
    },
  ];

  const commands: CommandItem[] = [
    ...GALLERY_SECTIONS.map((s) => ({
      id: `jump-${s.id}`,
      label: s.label,
      group: "Section",
      hint: s.hint,
      onSelect: () => setActiveSection(s.id),
    })),
    {
      id: "toggle-theme",
      label: `Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`,
      group: "Appearance",
      onSelect: toggleTheme,
    },
  ];

  const moveKanbanTask = (taskId: string, targetCol: string) => {
    setKanbanTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, col: targetCol } : t)));
    toast.success("Task column updated");
  };

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-bg text-text-primary">
        {showBanner ? (
          <Banner
            tone="info"
            message="Component Gallery (Phase 2) — Pick a category from the sidebar or tabs below."
            onDismiss={() => setShowBanner(false)}
          />
        ) : null}

        <AppLayout
          title="Component Gallery"
          description="Reference overview of CreatorConnect design tokens, components, and layouts."
          navItems={galleryNavItems}
          userLabel="Gallery"
          unreadCount={0}
          onOpenCommandPalette={() => setCommandOpen(true)}
          primaryAction={
            <div className="flex flex-wrap items-center gap-2">
              <ThemeToggle />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCommandOpen(true)}
              >
                Command Palette (Ctrl+K)
              </Button>
            </div>
          }
        >
          {/* Category Tab Bar */}
          <div
            role="tablist"
            aria-label="Gallery categories"
            className="mb-8 flex flex-wrap gap-2 border-b border-border pb-4"
          >
            {GALLERY_SECTIONS.map((sec) => {
              const active = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveSection(sec.id)}
                  className={cn(
                    "rounded-full border px-4 py-2 text-xs font-medium transition-colors",
                    active
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-border bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary",
                  )}
                >
                  {sec.label}
                </button>
              );
            })}
          </div>

          {activeSection === "tokens" ? (
            <section aria-labelledby="gallery-tokens" className="space-y-8">
              <div>
                <h2 id="gallery-tokens" className="text-xl font-bold tracking-tight">
                  01 · Tokens &amp; Typography
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Design palette with hairline 1px borders and ≥ 4.5:1 WCAG AA text contrast.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { name: "Background", swatch: "bg-bg border-border", hex: "#FAFAF7 / #0B0C09" },
                  { name: "Surface", swatch: "bg-surface border-border", hex: "#FFFFFF / #12130F" },
                  { name: "Accent (Lime)", swatch: "bg-accent border-transparent", hex: "#C8F04D" },
                  {
                    name: "Hover Tint",
                    swatch: "bg-surface-muted border-border",
                    hex: "#EEEFE7 / #1B1C16",
                  },
                ].map((token) => (
                  <div
                    key={token.name}
                    className="rounded-[20px] border border-border bg-surface p-4"
                  >
                    <div className={`h-14 rounded-md border ${token.swatch}`} />
                    <p className="mt-3 text-sm font-semibold">{token.name}</p>
                    <p className="font-mono text-xs text-text-muted">{token.hex}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-window border border-border bg-surface p-6 shadow-halo">
                <p className="font-mono text-xs text-text-muted">Geist Sans · Tracking -4%</p>
                <p className="cc-headline-section mt-2">
                  Build software projects with the right{" "}
                  <span className="text-accent-text">collaborators.</span>
                </p>
                <p className="mt-3 max-w-xl text-base text-text-secondary">
                  Supporting copy uses warm muted grey, while monospace handles IDs and timestamps
                  like <code className="font-mono text-xs">PRJ-042 · 2026-12-04</code>.
                </p>
              </div>
            </section>
          ) : null}

          {activeSection === "actions" ? (
            <section aria-labelledby="gallery-actions" className="space-y-8">
              <div>
                <h2 id="gallery-actions" className="text-xl font-bold tracking-tight">
                  02 · Actions &amp; Overlays
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Pill buttons with loading/disabled states, menus, dialogs, drawers, and popovers.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-[20px] border border-border bg-surface p-6">
                <Button variant="primary">Primary Lime</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="destructive">Destructive</Button>
                <Button variant="link">Link Action</Button>
                <Button variant="primary" loading>
                  Saving
                </Button>
                <Button variant="primary" disabled>
                  Disabled
                </Button>
                <IconButton label="New idea" icon={<Sparkles className="h-4 w-4" />} />
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-[20px] border border-border bg-surface p-6">
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="secondary" size="sm">
                      Open Dialog
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Project Modal Window</DialogTitle>
                      <DialogDescription>
                        Reuses the hero product-window panel styling with an 8px outer halo.
                      </DialogDescription>
                    </DialogHeader>
                  </DialogContent>
                </Dialog>

                <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(true)}>
                  Open Profile Drawer
                </Button>

                <Button variant="outline" size="sm" onClick={() => setConfirmOpen(true)}>
                  Confirm Removal
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      Dropdown Menu
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuLabel>Role actions</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => toast.info("Editing role")}>
                      Edit role slots
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => toast.error("Role closed")}>
                      Close recruiting
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm">
                      Notification Popover
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent>
                    <NotificationListItem
                      title="Aarav applied to Frontend Engineer"
                      body="Matches 4 of 4 required skills."
                      timeAgo="5m ago"
                      unread
                    />
                  </PopoverContent>
                </Popover>

                <HoverCard>
                  <HoverCardTrigger asChild>
                    <Button variant="ghost" size="sm">
                      Hover Profile Preview
                    </Button>
                  </HoverCardTrigger>
                  <HoverCardContent>
                    <div className="flex items-center gap-3">
                      <Avatar name="Meera Patel" />
                      <div>
                        <p className="text-sm font-semibold">Meera Patel</p>
                        <p className="text-xs text-text-secondary">Product Designer · 15h/wk</p>
                      </div>
                    </div>
                  </HoverCardContent>
                </HoverCard>

                <Tooltip content="Accessible tooltip hint">
                  <Button variant="ghost" size="sm">
                    Tooltip
                  </Button>
                </Tooltip>
              </div>
            </section>
          ) : null}

          {activeSection === "inputs" ? (
            <section aria-labelledby="gallery-inputs" className="space-y-8">
              <div>
                <h2 id="gallery-inputs" className="text-xl font-bold tracking-tight">
                  03 · Inputs &amp; Form Controls
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Validated inputs, password strength meter, skill autocomplete, and file crop
                  preview.
                </p>
              </div>

              <div className="grid gap-6 rounded-[20px] border border-border bg-surface p-6 md:grid-cols-2">
                <Input
                  label="Project title"
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  hint="5 to 100 characters"
                />
                <Input
                  label="Username (error state)"
                  defaultValue="admin"
                  error="Reserved username cannot be used."
                />
                <PasswordInput
                  label="Password with strength meter"
                  value={passwordVal}
                  onChange={(e) => setPasswordVal(e.target.value)}
                />
                <SelectField
                  label="Experience level"
                  value={selectVal}
                  onValueChange={setSelectVal}
                  options={[
                    { value: "beginner", label: "Beginner" },
                    { value: "intermediate", label: "Intermediate" },
                    { value: "advanced", label: "Advanced" },
                  ]}
                />
                <SearchableCombobox
                  label="Primary framework (searchable)"
                  options={SAMPLE_SKILLS.map((s) => ({ value: s.id, label: s.name }))}
                  value={comboVal}
                  onChange={setComboVal}
                />
                <DatePicker label="Milestone due date" defaultValue="2026-12-20" />
                <div className="md:col-span-2">
                  <SkillTagInput
                    label="Required skills (multi-select autocomplete)"
                    catalog={SAMPLE_SKILLS}
                    selected={selectedSkills}
                    onChange={setSelectedSkills}
                  />
                </div>
                <div className="md:col-span-2">
                  <Textarea
                    label="Bio"
                    value={bioVal}
                    onChange={(e) => setBioVal(e.target.value)}
                    maxLength={240}
                  />
                </div>
                <div className="space-y-4">
                  <CheckboxField
                    label="Remote collaboration allowed"
                    checked={checked}
                    onCheckedChange={setChecked}
                  />
                  <SwitchField
                    label="Open to collaborate"
                    description="Appear in people search and accept invitations"
                    checked={openToCollab}
                    onCheckedChange={setOpenToCollab}
                  />
                </div>
                <div className="space-y-4">
                  <RadioGroupField
                    label="Goal"
                    value={radioVal}
                    onValueChange={setRadioVal}
                    options={[
                      { value: "find", label: "I want to find projects" },
                      { value: "host", label: "I want to find teammates" },
                      { value: "both", label: "Both" },
                    ]}
                  />
                  <SliderField label="Weekly availability" value={hours} onChange={setHours} />
                </div>
                <div className="md:col-span-2">
                  <FileUpload label="Avatar upload & square crop preview" />
                </div>
              </div>
            </section>
          ) : null}

          {activeSection === "feedback" ? (
            <section aria-labelledby="gallery-feedback" className="space-y-8">
              <div>
                <h2 id="gallery-feedback" className="text-xl font-bold tracking-tight">
                  04 · Feedback, Empty &amp; Loading States
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Every data view handles loading skeletons, empty guidance, error retry, and inline
                  feedback.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <InlineAlert
                  tone="success"
                  title="Project published"
                  description="Visible in public discovery."
                />
                <InlineAlert
                  tone="warning"
                  title="Verify your email"
                  description="Verify your inbox before publishing or applying."
                />
                <InlineAlert
                  tone="info"
                  title="Draft autosaved"
                  description="Saved 3 seconds ago."
                />
                <InlineAlert
                  tone="danger"
                  title="Role slot full"
                  description="Another accept filled the final slot first."
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 rounded-[20px] border border-border bg-surface p-6">
                <div className="w-64">
                  <ProgressBar label="Profile completeness" value={75} showValue />
                </div>
                <Spinner />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => toast.success("Saved profile changes")}
                >
                  Trigger Sonner Toast
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <EmptyState
                  icon={<Inbox className="h-5 w-5" />}
                  title="No applications yet"
                  description="Browse open projects matching your skills and send your first application."
                  actionLabel="Browse open projects"
                  onAction={() => toast.info("Marketplace opens in Phase 7")}
                />
                <ErrorState
                  description="We could not reach the API server. Check your connection and try again."
                  onRetry={() => toast.info("Retrying request...")}
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <SkeletonCard />
                <div className="space-y-3">
                  <SkeletonProfile />
                  <SkeletonRow />
                  <SkeletonTable rows={2} />
                </div>
              </div>
            </section>
          ) : null}

          {activeSection === "cards" ? (
            <section aria-labelledby="gallery-display" className="space-y-8">
              <div>
                <h2 id="gallery-display" className="text-xl font-bold tracking-tight">
                  05 · Domain Cards, Tables &amp; Badges
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Consistent semantic status pills, cards, sortable tables, timelines, and
                  navigation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-[20px] border border-border bg-surface p-5">
                <Badge tone="lime">Featured</Badge>
                <StatusPill status="pending" />
                <StatusPill status="accepted" />
                <StatusPill status="rejected" />
                <StatusPill status="withdrawn" />
                <StatusPill status="draft" />
                <StatusPill status="open" />
                <StatusPill status="in_progress" />
                <StatusPill status="completed" />
                <StatusPill status="archived" />
                <SkillChip name="React" proficiency={4} matched />
                <SkillChip name="PostgreSQL" proficiency={3} required />
                <AvatarStack
                  items={[
                    { id: "1", name: "Rohan Sharma" },
                    { id: "2", name: "Meera Patel" },
                    { id: "3", name: "Aarav Verma" },
                    { id: "4", name: "Devika Nair" },
                    { id: "5", name: "Kabir Gill" },
                  ]}
                />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <StatTile label="Active projects" value={4} hint="+1 this week" accent />
                <StatTile label="Open roles" value={12} hint="Across 5 teams" />
                <StatTile label="Tasks completed" value="84%" hint="Milestone 2 on track" />
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <ProjectCard
                  title="Campus Pantry Network"
                  summary="Connect student kitchens with local food co-ops using live pickup slots."
                  category="Civic Tech"
                  status="open"
                  skills={["React", "TypeScript", "FastAPI", "PostgreSQL", "Figma"]}
                  openRolesCount={2}
                  ownerName="Rohan Sharma"
                  postedAt="2d ago"
                  matchedCount={3}
                  bookmarked={bookmarked}
                  onBookmarkToggle={() => setBookmarked((b) => !b)}
                />
                <PersonCard
                  name="Meera Patel"
                  headline="Product designer specializing in accessible interfaces and design systems."
                  location="Bengaluru · Remote"
                  availabilityHours={15}
                  skills={["Figma", "Design Systems", "React", "Accessibility"]}
                  onInvite={() => toast.success("Invitation preview triggered")}
                />
              </div>

              <ApplicationCard
                applicantName="Aarav Verma"
                headline="3rd-year CS student · TypeScript & FastAPI"
                roleTitle="Backend Engineer"
                status="pending"
                matchedSkills={["FastAPI", "PostgreSQL"]}
                appliedAt="3h ago"
                message="Built two REST services with Alembic and PostgreSQL row locks; available 12 hrs/week."
                onAccept={() => toast.success("Accepted Aarav (demo)")}
                onReject={() => toast.info("Rejected Aarav (demo)")}
              />

              <SortableTable columns={TABLE_COLUMNS} rows={SAMPLE_ROWS} />

              <div className="grid gap-6 md:grid-cols-2">
                <Timeline
                  events={[
                    { id: "e1", timestamp: "10:15 UTC", title: "Rohan published Campus Pantry" },
                    {
                      id: "e2",
                      timestamp: "11:40 UTC",
                      title: "Aarav applied for Backend Engineer",
                    },
                    {
                      id: "e3",
                      timestamp: "14:05 UTC",
                      title: "Rohan accepted Aarav (1/1 filled)",
                    },
                  ]}
                />
                <div className="space-y-4">
                  <KeyValueList
                    items={[
                      { label: "Commitment", value: "10–15 hrs/week" },
                      { label: "Location", value: "Remote" },
                      { label: "Duration", value: "8 weeks" },
                    ]}
                  />
                  <Stepper
                    steps={["Basics", "Details", "Roles", "Logistics", "Review"]}
                    currentStep={2}
                  />
                  <Breadcrumbs
                    items={[{ label: "Projects", href: "#cards" }, { label: "Campus Pantry" }]}
                  />
                  <Pagination page={page} totalPages={4} onPageChange={setPage} />
                </div>
              </div>

              <Accordion
                items={[
                  {
                    id: "a1",
                    question: "How are role slots protected against double-accept?",
                    answer:
                      "Accepting acquires a database row lock on the role inside one atomic transaction.",
                  },
                  {
                    id: "a2",
                    question: "Is AI required to search or match?",
                    answer:
                      "No. Phases 0–17 work cleanly with full-text search, filters, and rule-based overlap.",
                  },
                ]}
              />
            </section>
          ) : null}

          {activeSection === "workspace" ? (
            <section aria-labelledby="gallery-composites" className="space-y-8">
              <div>
                <h2 id="gallery-composites" className="text-xl font-bold tracking-tight">
                  06 · Workspace Composites &amp; 5 Layout Shells
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Kanban board with keyboard moves, role capacity cards, markdown editor, and layout
                  architecture.
                </p>
              </div>

              <WorkspaceLayout
                projectTitle="Campus Pantry Network"
                status="in_progress"
                members={[
                  { id: "1", name: "Rohan Sharma" },
                  { id: "2", name: "Meera Patel" },
                  { id: "3", name: "Aarav Verma" },
                ]}
                tabs={[
                  { id: "tasks", label: "Tasks", unread: true },
                  { id: "milestones", label: "Milestones" },
                  { id: "discussions", label: "Discussions" },
                  { id: "team", label: "Team" },
                ]}
                activeTab={workspaceTab}
                onTabChange={setWorkspaceTab}
              >
                <div className="grid gap-4 md:grid-cols-3">
                  {(
                    [
                      { id: "todo", label: "To do" },
                      { id: "in_progress", label: "In progress" },
                      { id: "review", label: "Review" },
                    ] as const
                  ).map((col) => {
                    const items = kanbanTasks.filter((t) => t.col === col.id);
                    return (
                      <KanbanColumn key={col.id} title={col.label} count={items.length}>
                        {items.map((task) => (
                          <TaskCard
                            key={task.id}
                            title={task.title}
                            priority={task.priority}
                            assigneeName="Aarav Verma"
                            dueDate="Dec 12"
                            milestone="M1"
                            commentCount={2}
                            actions={
                              <KanbanMoveMenu
                                columns={[
                                  { id: "todo", label: "To do" },
                                  { id: "in_progress", label: "In progress" },
                                  { id: "review", label: "Review" },
                                ]}
                                currentColumn={task.col}
                                onMove={(target) => moveKanbanTask(task.id, target)}
                              />
                            }
                          />
                        ))}
                      </KanbanColumn>
                    );
                  })}
                </div>
              </WorkspaceLayout>

              <div className="grid gap-5 lg:grid-cols-2">
                <RoleCard
                  title="Product Designer"
                  description="Own the volunteer flow, onboarding cards, and accessibility checks."
                  filled={1}
                  slots={2}
                  requiredSkills={["Figma", "Accessibility"]}
                  niceToHaveSkills={["Tailwind CSS"]}
                  onApply={() => toast.info("Application flow starts in Phase 8")}
                />
                <FilterBar
                  search={search}
                  onSearchChange={setSearch}
                  activeFilters={filters}
                  onRemoveFilter={(id) => setFilters((prev) => prev.filter((f) => f.id !== id))}
                  onClearAll={() => setFilters([])}
                />
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <MarkdownEditor value={markdown} onChange={setMarkdown} />
                <CommentThread
                  comments={comments}
                  onSubmit={(text) =>
                    setComments((prev) => [
                      ...prev,
                      {
                        id: String(prev.length + 1),
                        author: "Rohan Sharma",
                        timestamp: "Just now",
                        body: text,
                      },
                    ])
                  }
                />
              </div>

              <div className="space-y-3">
                <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                  5 Layout Shells (Section 2.3)
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    {
                      name: "MarketingLayout",
                      desc: "Sticky blur header, landing sections, live status footer",
                    },
                    { name: "AppLayout", desc: "Collapsible sidebar, Ctrl+K bar, mobile drawer" },
                    {
                      name: "AuthLayout",
                      desc: "Split highlight panel with centered form card",
                    },
                    {
                      name: "WorkspaceLayout",
                      desc: "Project header, avatar stack, unread tab bar",
                    },
                    { name: "AdminLayout", desc: "Role-guarded moderation & audit navigation" },
                  ].map((layout) => (
                    <div
                      key={layout.name}
                      className="rounded-lg border border-border bg-surface p-4"
                    >
                      <p className="font-mono text-xs font-semibold text-accent-text">
                        {layout.name}
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">{layout.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : null}
        </AppLayout>

        <Drawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          title="Meera Patel · Profile Preview"
          description="Side drawer preview without leaving the current page."
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Avatar name="Meera Patel" size="lg" />
              <div>
                <p className="font-semibold">Meera Patel</p>
                <p className="text-sm text-text-secondary">Product &amp; UI Designer</p>
              </div>
            </div>
            <p className="text-sm text-text-secondary">
              Specializes in accessible web applications, typography systems, and product teams.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <SkillChip name="Figma" proficiency={5} matched />
              <SkillChip name="Design Systems" proficiency={4} />
              <SkillChip name="React" proficiency={3} />
            </div>
          </div>
        </Drawer>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Remove Aarav from the project?"
          description="Their open tasks will become unassigned and the Backend Engineer role slot will reopen."
          confirmLabel="Remove member"
          destructive
          onConfirm={() => {
            setConfirmOpen(false);
            toast.success("Confirmation pattern verified");
          }}
        />

        <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} items={commands} />
      </div>
    </TooltipProvider>
  );
}

export default DesignSystemPage;
