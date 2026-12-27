import {
  Bell,
  Bookmark,
  Briefcase,
  Compass,
  FolderKanban,
  Home,
  Info,
  Mail,
  Moon,
  Plus,
  Send,
  Settings,
  ShieldAlert,
  Sun,
  Users,
} from "lucide-react";
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";

import { useAuthStore } from "@/features/auth";
import { CommandPalette, type CommandItem } from "@/shared/components/ui/CommandPalette";
import { useThemeStore } from "@/shared/lib/themeStore";
import { useUiStore } from "@/shared/lib/uiStore";

export function GlobalCommandPalette() {
  const navigate = useNavigate();
  const open = useUiStore((s) => s.commandPaletteOpen);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const resolved = useThemeStore((s) => s.resolved);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: "nav-projects",
        label: "Explore projects",
        group: "Discover",
        icon: <Compass className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => navigate("/projects"),
      },
      {
        id: "nav-people",
        label: "People directory",
        group: "Discover",
        icon: <Users className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => navigate("/people"),
      },
    ];

    if (authStatus === "authenticated") {
      base.unshift(
        {
          id: "nav-dashboard",
          label: "Dashboard",
          group: "App",
          icon: <Home className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/dashboard"),
        },
        {
          id: "action-new-project",
          label: "Create new project",
          group: "Action",
          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/projects/new"),
        },
      );
      base.push(
        {
          id: "nav-my-projects",
          label: "My projects",
          group: "App",
          icon: <FolderKanban className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/my-projects"),
        },
        {
          id: "nav-saved",
          label: "Saved projects",
          group: "App",
          icon: <Bookmark className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/saved"),
        },
        {
          id: "nav-applications",
          label: "My applications",
          group: "App",
          icon: <Send className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/applications"),
        },
        {
          id: "nav-invitations",
          label: "Invitations",
          group: "App",
          icon: <Mail className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/invitations"),
        },
        {
          id: "nav-notifications",
          label: "Notifications inbox",
          group: "App",
          icon: <Bell className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/notifications"),
        },
        {
          id: "nav-settings-profile",
          label: "Edit profile",
          group: "Settings",
          icon: <Briefcase className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/settings/profile"),
        },
        {
          id: "nav-settings-notifications",
          label: "Notification preferences",
          group: "Settings",
          icon: <Bell className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/settings/notifications"),
        },
        {
          id: "nav-settings-security",
          label: "Account, security & sessions",
          group: "Settings",
          icon: <Settings className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/settings/security"),
        },
      );
      if (user?.role === "admin") {
        base.push({
          id: "nav-admin",
          label: "Admin & moderation console",
          group: "Admin",
          icon: <ShieldAlert className="h-4 w-4" aria-hidden="true" />,
          onSelect: () => navigate("/admin/dashboard"),
        });
      }
    }

    base.push(
      {
        id: "action-theme",
        label: resolved === "dark" ? "Switch to light mode" : "Switch to dark mode",
        group: "Appearance",
        icon:
          resolved === "dark" ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          ),
        onSelect: () => toggleTheme(),
      },
      {
        id: "nav-about",
        label: "About CreatorConnect",
        group: "Info",
        icon: <Info className="h-4 w-4" aria-hidden="true" />,
        onSelect: () => navigate("/about"),
      },
    );

    return base;
  }, [authStatus, navigate, resolved, toggleTheme, user?.role]);

  return <CommandPalette open={open} onOpenChange={setOpen} items={items} />;
}
