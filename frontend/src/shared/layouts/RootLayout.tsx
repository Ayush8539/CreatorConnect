import { Link, Outlet } from "react-router-dom";

import { Logo } from "@/shared/components/Logo";
import { ThemeToggle } from "@/shared/components/ui/ThemeToggle";

export function RootLayout() {
  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="CreatorConnect home">
            <Logo size="sm" />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
