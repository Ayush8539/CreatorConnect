import { Plus, X } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { cn } from "@/shared/lib/cn";

export interface SkillOption {
  id: string;
  name: string;
  category: string;
}

interface SkillTagInputProps {
  label?: string;
  catalog: SkillOption[];
  selected: SkillOption[];
  onChange: (skills: SkillOption[]) => void;
  maxTags?: number;
  placeholder?: string;
  error?: string;
}

export function SkillTagInput({
  label = "Skills",
  catalog,
  selected,
  onChange,
  maxTags = 30,
  placeholder = "Type a skill (e.g. React, PostgreSQL)...",
  error,
}: SkillTagInputProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const id = useId();

  const available = useMemo(() => {
    const selectedIds = new Set(selected.map((s) => s.id));
    const q = query.trim().toLowerCase();
    return catalog
      .filter((item) => !selectedIds.has(item.id))
      .filter(
        (item) =>
          !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [catalog, selected, query]);

  const addSkill = (skill: SkillOption) => {
    if (selected.length >= maxTags) return;
    if (selected.some((s) => s.id === skill.id)) return;
    onChange([...selected, skill]);
    setQuery("");
  };

  const removeSkill = (skillId: string) => {
    onChange(selected.filter((s) => s.id !== skillId));
  };

  return (
    <div className="relative space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium text-text-primary">
          {label}
        </label>
        <span className="font-mono text-xs tabular-nums text-text-muted">
          {selected.length}/{maxTags}
        </span>
      </div>

      <div
        className={cn(
          "flex min-h-[46px] flex-wrap items-center gap-1.5 rounded-md border bg-surface px-3 py-2 focus-within:ring-2 focus-within:ring-accent-text",
          error ? "border-status-danger" : "border-border",
        )}
      >
        {selected.map((skill) => (
          <span
            key={skill.id}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-primary"
          >
            <span>{skill.name}</span>
            <button
              type="button"
              aria-label={`Remove ${skill.name}`}
              onClick={() => removeSkill(skill.id)}
              className="rounded-full p-0.5 text-text-muted hover:bg-surface hover:text-text-primary"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          value={query}
          disabled={selected.length >= maxTags}
          placeholder={selected.length >= maxTags ? "Skill limit reached" : placeholder}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 140)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && available[0]) {
              e.preventDefault();
              addSkill(available[0]);
            } else if (e.key === "Backspace" && !query && selected.length > 0) {
              const last = selected[selected.length - 1];
              if (last) removeSkill(last.id);
            }
          }}
          className="min-w-[160px] flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
        />
      </div>

      {open && available.length > 0 ? (
        <ul
          role="listbox"
          aria-label="Skill suggestions"
          className="absolute z-40 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-border bg-surface-raised p-1 shadow-popover"
        >
          {available.map((skill) => (
            <li key={skill.id} role="option" aria-selected={false}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  addSkill(skill);
                }}
                className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-text-primary hover:bg-surface-muted"
              >
                <span className="flex items-center gap-2">
                  <Plus className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                  <span>{skill.name}</span>
                </span>
                <span className="font-mono text-xs text-text-muted">{skill.category}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-status-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
