import {
  Bookmark,
  Briefcase,
  Compass,
  FolderKanban,
  Home,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Send,
  Settings,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

import { AccountMenu, useAuthStore } from "@/features/auth";
import { NotificationBellPopover } from "@/features/notifications";
import { Logo } from "@/shared/components/Logo";
import { Drawer } from "@/shared/components/ui/Drawer";
import { IconButton } from "@/shared/components/ui/IconButton";
import { ThemeToggle } from "@/shared/components/ui/ThemeToggle";
import { cn } from "@/shared/lib/cn";
import { useUiStore } from "@/shared/lib/uiStore";

export interface AppNavItem {
  id: string;
  label: string;
  to: string;
  icon: ReactNode;
  active?: boolean;
  group?: string;
  onClick?: () => void;
}

interface AppLayoutProps {
  title: string;
  description?: string;
  primaryAction?: ReactNode;
  banner?: ReactNode;
  navItems?: AppNavItem[];
  unreadCount?: number;
  userLabel?: string;
  hideHeader?: boolean;
  onOpenCommandPalette?: () => void;
  children: ReactNode;
}

const DEFAULT_APP_NAV: AppNavItem[] = [
  {
    id: "home",
    label: "Dashboard",
    to: "/dashboard",
    group: "Workspace",
    icon: <Home className="h-4 w-4" />,
  },
  {
    id: "discover",
    label: "Explore Projects",
    to: "/projects",
    group: "Workspace",
    icon: <Compass className="h-4 w-4" />,
  },
  {
    id: "saved",
    label: "Saved",
    to: "/saved",
    group: "Workspace",
    icon: <Bookmark className="h-4 w-4" />,
  },
  {
    id: "my-projects",
    label: "My Projects",
    to: "/my-projects",
    group: "Collaborate",
    icon: <FolderKanban className="h-4 w-4" />,
  },
  {
    id: "applications",
    label: "Applications",
    to: "/applications",
    group: "Collaborate",
    icon: <Send className="h-4 w-4" />,
  },
  {
    id: "invitations",
    label: "Invitations",
    to: "/invitations",
    group: "Collaborate",
    icon: <Mail className="h-4 w-4" />,
  },
  {
    id: "people",
    label: "People",
    to: "/people",
    group: "Account",
    icon: <Users className="h-4 w-4" />,
  },
  {
    id: "profile",
    label: "Edit Profile",
    to: "/settings/profile",
    group: "Account",
    icon: <Briefcase className="h-4 w-4" />,
  },
  {
    id: "settings",
    label: "Settings",
    to: "/settings/security",
    group: "Account",
    icon: <Settings className="h-4 w-4" />,
  },
];

function groupNavItems(items: AppNavItem[]): { label?: string; items: AppNavItem[] }[] {
  const hasGroups = items.some((item) => Boolean(item.group));
  if (!hasGroups) return [{ items }];
  const buckets = new Map<string, AppNavItem[]>();
  for (const item of items) {
    const key = item.group ?? "";
    const existing = buckets.get(key);
    if (existing) {
      existing.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }
  return Array.from(buckets.entries()).map(([label, list]) => ({
    label: label || undefined,
    items: list,
  }));
}

export function AppLayout({
  title,
  description,
  primaryAction,
  banner,
  navItems,
  unreadCount = 0,
  userLabel = "Rohan S.",
  hideHeader = false,
  onOpenCommandPalette,
  children,
}: AppLayoutProps) {
  const { pathname } = useLocation();
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const authUser = useAuthStore((s) => s.user);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const displayUserLabel = authUser?.profile.full_name || userLabel;
  const openPalette = onOpenCommandPalette ?? (() => setCommandPaletteOpen(true));

  const resolvedNavItems =
    navItems ??
    DEFAULT_APP_NAV.map((item) => ({
      ...item,
      active:
        item.to === "/my-projects"
          ? pathname.startsWith("/my-projects") ||
            pathname.startsWith("/projects/new") ||
            pathname.includes("/edit") ||
            pathname.includes("/manage")
          : pathname === item.to || pathname.startsWith(`${item.to}/`),
    }));

  const navGroups = groupNavItems(resolvedNavItems);

  return (
    <div className="flex min-h-screen bg-bg text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Skip to content
      </a>
      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden shrink-0 flex-col border-r border-border bg-surface/60 transition-[width] duration-200 md:flex",
          collapsed ? "w-[72px]" : "w-60",
        )}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Link to="/" aria-label="CreatorConnect home" className="overflow-hidden">
            <Logo showWordmark={!collapsed} size="sm" />
          </Link>
          <IconButton
            size="sm"
            variant="ghost"
            label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={toggleSidebar}
            icon={
              collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )
            }
          />
        </div>

        <nav aria-label="App navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {navGroups.map((group, groupIndex) => (
            <div key={group.label ?? groupIndex} className="space-y-1">
              {group.label && !collapsed ? (
                <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-text-muted">
                  {group.label}
                </p>
              ) : null}
              {group.items.map((item) =>
                item.onClick ? (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={cn(
                      "relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                      item.active
                        ? "bg-surface font-medium text-text-primary shadow-sm ring-1 ring-border"
                        : "text-text-secondary hover:bg-surface-muted/80 hover:text-text-primary",
                    )}
                  >
                    <span className={cn("shrink-0", item.active ? "text-accent-text" : "")}>
                      {item.icon}
                    </span>
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </button>
                ) : (
                  <Link
                    key={item.id}
                    to={item.to}
                    className={cn(
                      "relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                      item.active
                        ? "bg-surface font-medium text-text-primary shadow-sm ring-1 ring-border"
                        : "text-text-secondary hover:bg-surface-muted/80 hover:text-text-primary",
                    )}
                  >
                    <span className={cn("shrink-0", item.active ? "text-accent-text" : "")}>
                      {item.icon}
                    </span>
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                ),
              )}
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border/70 bg-bg/85 px-4 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-2">
            <IconButton
              size="sm"
              className="md:hidden"
              label="Open navigation drawer"
              icon={<Menu className="h-4 w-4" />}
              onClick={() => setMobileNavOpen(true)}
            />
            <button
              type="button"
              onClick={openPalette}
              className="inline-flex h-9 items-center gap-2.5 rounded-full border border-border bg-surface px-3.5 text-xs text-text-muted transition-colors hover:border-border-strong hover:text-text-primary"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Search projects, people...</span>
              <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <NotificationBellPopover fallbackUnreadCount={unreadCount} />
            <ThemeToggle />
            <AccountMenu fallbackLabel={displayUserLabel} />
          </div>
        </header>

        {banner}

        <main
          id="main-content"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-8 sm:py-10"
        >
          {hideHeader ? null : (
            <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-[-0.03em] text-text-primary sm:text-3xl">
                  {title}
                </h1>
                {description ? (
                  <p className="max-w-2xl text-sm text-text-secondary">{description}</p>
                ) : null}
              </div>
              {primaryAction ? <div className="shrink-0">{primaryAction}</div> : null}
            </header>
          )}
          {children}
        </main>
      </div>

      <Drawer
        open={mobileNavOpen}
        onOpenChange={setMobileNavOpen}
        side="left"
        title="CreatorConnect"
      >
        <nav aria-label="Mobile app navigation" className="space-y-1">
          {resolvedNavItems.map((item) =>
            item.onClick ? (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onClick?.();
                  setMobileNavOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium",
                  item.active
                    ? "bg-accent-soft text-accent-text"
                    : "text-text-secondary hover:bg-surface-muted",
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ) : (
              <Link
                key={item.id}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium",
                  item.active
                    ? "bg-accent-soft text-accent-text"
                    : "text-text-secondary hover:bg-surface-muted",
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            ),
          )}
        </nav>
      </Drawer>
    </div>
  );
}
