import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/shared/components/ui/Button";

const COOKIE_KEY = "cc_cookie_notice_dismissed";

export function CookieNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(COOKIE_KEY) !== "1");
    } catch {
      setVisible(false);
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(COOKIE_KEY, "1");
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
    setVisible(false);
  };

  return (
    <aside
      aria-label="Cookie notice"
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto flex max-w-2xl flex-col gap-3 rounded-2xl border border-border bg-surface-raised p-4 shadow-popover sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs text-text-secondary">
        CreatorConnect uses essential session cookies only to keep you signed in securely. No ad
        tracking.{" "}
        <Link to="/privacy" className="font-medium text-accent-text hover:underline">
          Learn more
        </Link>
      </p>
      <Button size="sm" variant="primary" onClick={dismiss} className="shrink-0">
        Got it
      </Button>
    </aside>
  );
}
