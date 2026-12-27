import { useEffect, type ReactNode } from "react";

import { useThemeStore } from "@/shared/lib/themeStore";

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const resolved = useThemeStore((s) => s.resolved);
  const syncFromSystem = useThemeStore((s) => s.syncFromSystem);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(resolved);
    root.dataset.theme = resolved;
  }, [resolved]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => syncFromSystem();
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [syncFromSystem]);

  return <>{children}</>;
}
