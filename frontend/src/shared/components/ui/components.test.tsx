import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "@/shared/components/ui/Button";
import { FilterBar } from "@/shared/components/ui/Composites";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { PasswordInput } from "@/shared/components/ui/Inputs";
import { SkillTagInput, type SkillOption } from "@/shared/components/ui/SkillTagInput";
import { ThemeToggle } from "@/shared/components/ui/ThemeToggle";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import { useThemeStore } from "@/shared/lib/themeStore";

const CATALOG: SkillOption[] = [
  { id: "react", name: "React", category: "Frontend" },
  { id: "fastapi", name: "FastAPI", category: "Backend" },
  { id: "figma", name: "Figma", category: "Design" },
];

describe("Core design system components", () => {
  it("toggles theme preference and updates documentElement class", async () => {
    useThemeStore.getState().setPreference("light");
    const user = userEvent.setup();

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    const toggle = screen.getByRole("button", { name: /switch to dark mode/i });
    await user.click(toggle);

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(useThemeStore.getState().resolved).toBe("dark");
  });

  it("renders Button loading state disabled with aria-busy", () => {
    render(<Button loading>Submitting</Button>);
    const btn = screen.getByRole("button", { name: /submitting/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("toggles PasswordInput visibility and updates strength meter", async () => {
    const user = userEvent.setup();
    render(<PasswordInput label="Password" />);

    const input = screen.getByLabelText("Password");
    await user.type(input, "StrongPass2026!");
    expect(input).toHaveAttribute("type", "password");
    expect(screen.getByText(/strength: very strong/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /show password/i }));
    expect(input).toHaveAttribute("type", "text");
  });

  it("adds and removes skills in SkillTagInput", async () => {
    const user = userEvent.setup();

    function Wrapper() {
      const [selected, setSelected] = useState<SkillOption[]>([]);
      return <SkillTagInput catalog={CATALOG} selected={selected} onChange={setSelected} />;
    }

    render(<Wrapper />);
    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.type(input, "React{Enter}");

    expect(screen.getByRole("button", { name: /remove react/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /remove react/i }));
    expect(screen.queryByRole("button", { name: /remove react/i })).not.toBeInTheDocument();
  });

  it("fires ConfirmDialog callback", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Remove member?"
        description="Tasks become unassigned."
        confirmLabel="Remove"
        destructive
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("removes FilterBar chips and clears all", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    const onClear = vi.fn();

    render(
      <FilterBar
        search=""
        onSearchChange={() => {}}
        activeFilters={[{ id: "remote", label: "Remote only" }]}
        onRemoveFilter={onRemove}
        onClearAll={onClear}
      />,
    );

    await user.click(screen.getByRole("button", { name: /remove remote only filter/i }));
    expect(onRemove).toHaveBeenCalledWith("remote");

    await user.click(screen.getByRole("button", { name: /clear all/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
