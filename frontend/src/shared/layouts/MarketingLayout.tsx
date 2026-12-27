import { Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { useAuthStore } from "@/features/auth/authStore";
import { AccountMenu } from "@/features/auth/components/AccountMenu";
import { Logo } from "@/shared/components/Logo";
import { Button } from "@/shared/components/ui/Button";
import { IconButton } from "@/shared/components/ui/IconButton";
import { SystemStatusDot } from "@/shared/components/ui/SystemStatusDot";
import { ThemeToggle } from "@/shared/components/ui/ThemeToggle";
import { cn } from "@/shared/lib/cn";

interface MarketingLayoutProps {
  children: ReactNode;
  onOpenCommandPalette?: () => void;
}

const NAV_LINKS = [
  { label: "Projects", href: "/projects", isRoute: true },
  { label: "People", href: "/people", isRoute: true },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Features", href: "/#why-different" },
];

export function MarketingLayout({ children }: MarketingLayoutProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const authStatus = useAuthStore((s) => s.status);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Skip to content
      </a>

      <header
        className={cn(
          "sticky top-0 z-40 transition-[background-color,border-color,backdrop-filter] duration-200",
          scrolled
            ? "border-b border-border bg-bg/85 backdrop-blur-md"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="CreatorConnect home" className="shrink-0">
            <Logo />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            {NAV_LINKS.map((item) =>
              item.isRoute ? (
                <Link
                  key={item.label}
                  to={item.href}
                  className="text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  className="text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
                >
                  {item.label}
                </a>
              ),
            )}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            <ThemeToggle />
            {authStatus === "authenticated" ? (
              <AccountMenu />
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">Sign in</Link>
                </Button>
                <Button asChild variant="primary" size="sm">
                  <Link to="/register">Get started</Link>
                </Button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            {authStatus === "authenticated" ? <AccountMenu /> : null}
            <IconButton
              label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              icon={mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              onClick={() => setMobileMenuOpen((v) => !v)}
            />
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-border bg-bg px-4 py-4 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-3">
              {NAV_LINKS.map((item) =>
                item.isRoute ? (
                  <Link
                    key={item.label}
                    to={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="py-1.5 text-sm font-medium text-text-secondary hover:text-text-primary"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="py-1.5 text-sm font-medium text-text-secondary hover:text-text-primary"
                  >
                    {item.label}
                  </a>
                ),
              )}
              <div className="mt-2 flex gap-2 border-t border-border pt-3">
                {authStatus === "authenticated" ? (
                  <Button
                    asChild
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Link to="/dashboard">Dashboard</Link>
                  </Button>
                ) : (
                  <>
                    <Button
                      asChild
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Link to="/login">Sign in</Link>
                    </Button>
                    <Button
                      asChild
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Link to="/register">Get started</Link>
                    </Button>
                  </>
                )}
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main id="main-content">{children}</main>

      <footer className="border-t border-border bg-surface/60">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid gap-10 md:grid-cols-5">
            <div className="space-y-4 md:col-span-2">
              <Logo />
              <p className="max-w-xs text-sm leading-relaxed text-text-secondary">
                Post projects, list the roles you need, and build with people who have the skills.
              </p>
              <SystemStatusDot />
            </div>

            <div className="space-y-2.5 text-sm">
              <p className="font-mono text-xs uppercase tracking-wider text-text-muted">Product</p>
              <ul className="space-y-2 text-text-secondary">
                <li>
                  <Link to="/projects" className="hover:text-text-primary">
                    Explore Projects
                  </Link>
                </li>
                <li>
                  <Link to="/people" className="hover:text-text-primary">
                    People Directory
                  </Link>
                </li>
                <li>
                  <a href="/#how-it-works" className="hover:text-text-primary">
                    How It Works
                  </a>
                </li>
                <li>
                  <Link to="/status" className="hover:text-text-primary">
                    Platform Status
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-sm">
              <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                Disciplines
              </p>
              <ul className="space-y-2 text-text-secondary">
                <li>
                  <a href="/#roles" className="hover:text-text-primary">
                    Engineering
                  </a>
                </li>
                <li>
                  <a href="/#roles" className="hover:text-text-primary">
                    Design
                  </a>
                </li>
                <li>
                  <a href="/#roles" className="hover:text-text-primary">
                    Product &amp; Data
                  </a>
                </li>
                <li>
                  <a href="/#roles" className="hover:text-text-primary">
                    Data
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-sm">
              <p className="font-mono text-xs uppercase tracking-wider text-text-muted">Company</p>
              <ul className="space-y-2 text-text-secondary">
                <li>
                  <a href="/#faq" className="hover:text-text-primary">
                    FAQ
                  </a>
                </li>
                <li>
                  <Link to="/register" className="hover:text-text-primary">
                    Create Account
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-text-primary">
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-text-primary">
                    Contact
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-text-primary">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-text-primary">
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-border pt-6 text-xs text-text-muted sm:flex-row sm:items-center">
            <p className="font-mono">© {new Date().getFullYear()} CreatorConnect</p>
            <p>Project collaboration and team formation platform.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
