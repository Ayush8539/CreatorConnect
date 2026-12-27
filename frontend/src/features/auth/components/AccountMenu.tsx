import {
  ChevronDown,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Settings,
  Shield,
  User,
  UserCog,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Avatar } from "@/shared/components/ui/Avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/DropdownMenu";
import { cn } from "@/shared/lib/cn";

import { useAuthStore } from "../authStore";

function formatAccountName(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "Account";
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 2) {
    return cleaned
      .split(/\s+/)
      .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
      .join(" ");
  }
  return cleaned;
}

export interface AccountMenuProps {
  fallbackLabel?: string;
  compactOnMobile?: boolean;
  className?: string;
}

export function AccountMenu({
  fallbackLabel = "Account",
  compactOnMobile = true,
  className,
}: AccountMenuProps) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const [signingOut, setSigningOut] = useState(false);

  const rawName = user?.profile.full_name || fallbackLabel;
  const displayName = formatAccountName(rawName);
  const username = user?.profile.username ?? "";
  const isStaff = user?.role === "admin" || user?.role === "moderator";

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      toast.success("Signed out.");
      navigate("/", { replace: true });
    } catch {
      toast.error("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${displayName}`}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1 pr-2.5 text-sm font-medium text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
            compactOnMobile ? "sm:pr-3" : "pr-3",
            className,
          )}
        >
          <Avatar name={displayName} src={user?.profile.avatar_url} size="xs" />
          <span
            className={cn(
              "max-w-[140px] truncate text-xs font-medium",
              compactOnMobile ? "hidden sm:inline" : "inline",
            )}
          >
            {displayName}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-60 rounded-2xl border border-border bg-surface p-1.5 shadow-popover"
      >
        <div className="flex items-center gap-3 px-2.5 py-2.5">
          <Avatar name={displayName} src={user?.profile.avatar_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-text-primary">{displayName}</p>
            <p className="truncate text-xs text-text-muted">
              {username ? `@${username}` : user?.email || "Signed in"}
            </p>
          </div>
        </div>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem
            onSelect={() => navigate("/dashboard")}
            className="rounded-xl px-2.5 py-2"
          >
            <LayoutDashboard className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Dashboard</span>
          </DropdownMenuItem>
          {username ? (
            <DropdownMenuItem
              onSelect={() => navigate(`/u/${username}`)}
              className="rounded-xl px-2.5 py-2"
            >
              <User className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              <span>View profile</span>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() => navigate("/my-projects")}
            className="rounded-xl px-2.5 py-2"
          >
            <FolderKanban className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>My projects</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem
            onSelect={() => navigate("/settings/profile")}
            className="rounded-xl px-2.5 py-2"
          >
            <UserCog className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Edit profile &amp; skills</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => navigate("/settings/security")}
            className="rounded-xl px-2.5 py-2"
          >
            <Settings className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Settings &amp; security</span>
          </DropdownMenuItem>
          {isStaff ? (
            <DropdownMenuItem
              onSelect={() => navigate("/admin")}
              className="rounded-xl px-2.5 py-2"
            >
              <Shield className="h-4 w-4 text-accent-text" aria-hidden="true" />
              <span>Admin panel</span>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          destructive
          disabled={signingOut}
          onSelect={() => void handleSignOut()}
          className="rounded-xl px-2.5 py-2"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
