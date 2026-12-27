import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Logo } from "@/shared/components/Logo";
import { ThemeToggle } from "@/shared/components/ui/ThemeToggle";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-screen bg-bg text-text-primary lg:grid-cols-2">
      <div className="cc-warm-hero-panel relative hidden flex-col justify-between overflow-hidden border-r border-border p-10 text-[#141414] lg:flex dark:text-[#f6f3ee]">
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <g fill="none" stroke="rgba(255, 255, 255, 0.8)" strokeWidth="0.45">
            <line x1="62" y1="0" x2="48" y2="48" />
            <line x1="48" y1="48" x2="100" y2="38" />
            <line x1="48" y1="48" x2="66" y2="100" />
            <line x1="0" y1="74" x2="54" y2="66" />
          </g>
        </svg>
        <div className="relative z-10">
          <Link to="/" aria-label="CreatorConnect home">
            <Logo />
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-5">
          <span className="inline-flex rounded-md border border-[#141414]/25 bg-white/50 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-widest text-[#141414] backdrop-blur-sm dark:border-white/30 dark:bg-black/25 dark:text-[#f6f3ee]">
            CreatorConnect
          </span>
          <p className="text-3xl font-normal leading-tight tracking-[-0.025em]">
            Post a project with open roles, see which skills overlap on each application, and move
            accepted teammates straight into one shared workspace.
          </p>
          <p className="text-sm text-[#3d352c] dark:text-[#e5ded3]">
            Built for side projects, hackathons, and student teams.
          </p>
        </div>

        <p className="relative z-10 font-mono text-xs text-[#3d352c] dark:text-[#e5ded3]">
          Free to use · Private team workspaces
        </p>
      </div>

      <div className="flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link to="/" className="lg:hidden">
            <Logo size="sm" />
          </Link>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>

        <div className="mx-auto w-full max-w-md py-10">
          <div className="mb-8 space-y-2">
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            <p className="text-sm text-text-secondary">{subtitle}</p>
          </div>
          {children}
        </div>

        <p className="text-center font-mono text-xs text-text-muted">
          HTTP-only session cookies · No ad trackers
        </p>
      </div>
    </div>
  );
}
