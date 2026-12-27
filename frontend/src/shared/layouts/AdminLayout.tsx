import { Flag, FolderGit2, LayoutDashboard, ScrollText, Tags, Users } from "lucide-react";
import type { ReactNode } from "react";

import { AppLayout, type AppNavItem } from "@/shared/layouts/AppLayout";

const ADMIN_NAV: AppNavItem[] = [
  {
    id: "admin-dashboard",
    label: "Admin Overview",
    to: "/admin/dashboard",
    icon: <LayoutDashboard className="h-4 w-4" />,
    active: true,
  },
  {
    id: "admin-reports",
    label: "Reports Queue",
    to: "/admin/reports",
    icon: <Flag className="h-4 w-4" />,
  },
  { id: "admin-users", label: "Users", to: "/admin/users", icon: <Users className="h-4 w-4" /> },
  {
    id: "admin-projects",
    label: "Projects",
    to: "/admin/projects",
    icon: <FolderGit2 className="h-4 w-4" />,
  },
  {
    id: "admin-skills",
    label: "Skills Catalog",
    to: "/admin/skills",
    icon: <Tags className="h-4 w-4" />,
  },
  {
    id: "admin-audit",
    label: "Audit Log",
    to: "/admin/audit",
    icon: <ScrollText className="h-4 w-4" />,
  },
];

interface AdminLayoutProps {
  title: string;
  description?: string;
  primaryAction?: ReactNode;
  children: ReactNode;
}

export function AdminLayout({ title, description, primaryAction, children }: AdminLayoutProps) {
  return (
    <AppLayout
      title={title}
      description={description}
      primaryAction={primaryAction}
      navItems={ADMIN_NAV}
      unreadCount={0}
    >
      {children}
    </AppLayout>
  );
}
