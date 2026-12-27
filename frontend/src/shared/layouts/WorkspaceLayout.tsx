import type { ReactNode } from "react";

import { AvatarStack, type AvatarItem } from "@/shared/components/ui/Avatar";
import { StatusPill } from "@/shared/components/ui/Badge";
import { cn } from "@/shared/lib/cn";

export interface WorkspaceTabItem {
  id: string;
  label: string;
  unread?: boolean;
}

interface WorkspaceLayoutProps {
  projectTitle: string;
  status: "open" | "in_progress" | "completed" | "archived";
  members: AvatarItem[];
  tabs: WorkspaceTabItem[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  actions?: ReactNode;
  children: ReactNode;
}

export function WorkspaceLayout({
  projectTitle,
  status,
  members,
  tabs,
  activeTab,
  onTabChange,
  actions,
  children,
}: WorkspaceLayoutProps) {
  return (
    <div className="rounded-window border border-border bg-surface shadow-halo">
      <div className="border-b border-border px-5 pt-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold tracking-tight">{projectTitle}</h2>
            <StatusPill status={status} />
          </div>
          <div className="flex items-center gap-3">
            <AvatarStack items={members} max={4} />
            {actions}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Workspace sections"
          className="mt-5 flex gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  "relative inline-flex items-center gap-2 whitespace-nowrap px-3.5 py-2.5 text-sm font-medium transition-colors",
                  isActive ? "text-text-primary" : "text-text-muted hover:text-text-primary",
                )}
              >
                <span>{tab.label}</span>
                {tab.unread ? (
                  <span
                    aria-label="Unread activity"
                    className="h-1.5 w-1.5 rounded-full bg-accent"
                  />
                ) : null}
                {isActive ? (
                  <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent-text" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5">{children}</div>
    </div>
  );
}
