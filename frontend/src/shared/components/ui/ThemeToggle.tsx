import { Moon, Sun } from "lucide-react";

import { IconButton } from "@/shared/components/ui/IconButton";
import { useThemeStore } from "@/shared/lib/themeStore";

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const resolved = useThemeStore((s) => s.resolved);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const isDark = resolved === "dark";

  return (
    <IconButton
      variant="outline"
      size="sm"
      className={className}
      label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggleTheme}
      icon={
        isDark ? (
          <Sun className="h-4 w-4 text-accent-text" aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4 text-text-primary" aria-hidden="true" />
        )
      }
    />
  );
}
