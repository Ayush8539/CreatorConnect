import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import {
  PROFICIENCY_LABELS,
  SKILL_CATEGORY_LABELS,
  type SkillCatalogItem,
  type SkillCategory,
  type UserSkillAssignment,
} from "@/features/profile/types";
import { Button } from "@/shared/components/ui/Button";
import { IconButton } from "@/shared/components/ui/IconButton";
import { Input } from "@/shared/components/ui/Inputs";
import { cn } from "@/shared/lib/cn";

import { SuggestSkillModal } from "./SuggestSkillModal";

export interface EditableUserSkill extends UserSkillAssignment {
  name: string;
  category: string;
}

interface SkillsEditorProps {
  catalog: SkillCatalogItem[];
  value: EditableUserSkill[];
  onChange: (next: EditableUserSkill[]) => void;
  maxSkills?: number;
}

export function SkillsEditor({ catalog, value, onChange, maxSkills = 30 }: SkillsEditorProps) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [suggestOpen, setSuggestOpen] = useState(false);

  const selectedIds = useMemo(() => new Set(value.map((s) => s.skill_id)), [value]);

  const categories = useMemo(() => {
    const present = new Set(catalog.map((c) => c.category));
    return ["all", ...Array.from(present).sort()];
  }, [catalog]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog
      .filter((item) => !selectedIds.has(item.id))
      .filter((item) => activeCategory === "all" || item.category === activeCategory)
      .filter((item) => {
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) ||
          item.aliases.some((alias) => alias.toLowerCase().includes(q))
        );
      })
      .slice(0, 12);
  }, [catalog, selectedIds, activeCategory, query]);

  const addSkill = (item: SkillCatalogItem) => {
    if (value.length >= maxSkills || selectedIds.has(item.id)) return;
    onChange([
      ...value,
      {
        skill_id: item.id,
        name: item.name,
        category: item.category,
        proficiency: 3,
        years_experience: 1,
      },
    ]);
    setQuery("");
  };

  const updateSkill = (skillId: string, patch: Partial<UserSkillAssignment>) => {
    onChange(value.map((item) => (item.skill_id === skillId ? { ...item, ...patch } : item)));
  };

  const removeSkill = (skillId: string) => {
    onChange(value.filter((item) => item.skill_id !== skillId));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter skills by category">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                activeCategory === cat
                  ? "border-accent bg-accent text-accent-fg"
                  : "border-border bg-surface text-text-secondary hover:border-border-strong",
              )}
            >
              {cat === "all"
                ? "All categories"
                : (SKILL_CATEGORY_LABELS[cat as SkillCategory] ?? cat)}
            </button>
          ))}
        </div>
        <span className="font-mono text-xs tabular-nums text-text-muted">
          {value.length}/{maxSkills} selected
        </span>
      </div>

      <div className="space-y-2">
        <Input
          label="Search skills"
          placeholder="Search by skill name or alias (e.g. ts, postgres, reactjs)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="flex flex-wrap gap-1.5 pt-1">
          {suggestions.length === 0 ? (
            <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
              <span>No matching catalog skills left to add.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSuggestOpen(true)}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Suggest a skill
              </Button>
            </div>
          ) : (
            suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={value.length >= maxSkills}
                onClick={() => addSkill(item)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-text-primary transition-colors hover:border-accent-text hover:bg-accent-soft disabled:opacity-50"
              >
                <Plus className="h-3 w-3 text-accent-text" aria-hidden="true" />
                <span>{item.name}</span>
              </button>
            ))
          )}
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => setSuggestOpen(true)}
            className="text-xs font-medium text-accent-text hover:underline"
          >
            Missing a skill from the catalog? Suggest a skill
          </button>
        </div>
      </div>

      {value.length > 0 ? (
        <div className="space-y-2.5">
          <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
            Your skills &amp; proficiency
          </p>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {value.map((item) => (
              <li
                key={item.skill_id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-[140px]">
                  <p className="text-sm font-medium text-text-primary">{item.name}</p>
                  <p className="font-mono text-[11px] uppercase text-text-muted">
                    {SKILL_CATEGORY_LABELS[item.category as SkillCategory] ?? item.category}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-text-secondary">
                    <span>Level</span>
                    <select
                      aria-label={`${item.name} proficiency`}
                      value={item.proficiency}
                      onChange={(e) =>
                        updateSkill(item.skill_id, {
                          proficiency: Number(e.target.value) as 1 | 2 | 3 | 4 | 5,
                        })
                      }
                      className="h-9 rounded-md border border-border bg-bg px-2 text-xs font-medium text-text-primary"
                    >
                      {([1, 2, 3, 4, 5] as const).map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl} · {PROFICIENCY_LABELS[lvl]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-1.5 text-xs text-text-secondary">
                    <span>Yrs</span>
                    <input
                      aria-label={`${item.name} years of experience`}
                      type="number"
                      min={0}
                      max={50}
                      step={0.5}
                      value={item.years_experience}
                      onChange={(e) =>
                        updateSkill(item.skill_id, {
                          years_experience: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                        })
                      }
                      className="h-9 w-16 rounded-md border border-border bg-bg px-2 font-mono text-xs text-text-primary"
                    />
                  </label>

                  <IconButton
                    size="sm"
                    variant="ghost"
                    label={`Remove ${item.name}`}
                    icon={<Trash2 className="h-4 w-4 text-status-danger" />}
                    onClick={() => removeSkill(item.skill_id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <SuggestSkillModal open={suggestOpen} onOpenChange={setSuggestOpen} defaultName={query} />
    </div>
  );
}
