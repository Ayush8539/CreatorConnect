import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { suggestSkill } from "@/features/profile/profileApi";
import { SKILL_CATEGORY_LABELS, type SkillCategory } from "@/features/profile/types";
import { Button } from "@/shared/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { Input, Textarea } from "@/shared/components/ui/Inputs";

interface SuggestSkillModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName?: string;
}

export function SuggestSkillModal({
  open,
  onOpenChange,
  defaultName = "",
}: SuggestSkillModalProps) {
  const [name, setName] = useState(defaultName);
  const [category, setCategory] = useState<SkillCategory>("frontend");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setError("Enter a skill name between 2 and 60 characters.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await suggestSkill({
        name: trimmed,
        category,
        notes: notes.trim() || null,
      });
      toast.success(`"${trimmed}" submitted for review.`);
      setName("");
      setNotes("");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit skill suggestion.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suggest a missing skill</DialogTitle>
          <DialogDescription>
            Suggested skills are reviewed by administrators to keep the directory consistent.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error ? <InlineAlert tone="danger" title={error} /> : null}

          <Input
            label="Skill name"
            placeholder="e.g. SvelteKit or SolidJS"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <div className="space-y-1.5">
            <label htmlFor="suggest-skill-category" className="block text-sm font-medium">
              Category
            </label>
            <select
              id="suggest-skill-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as SkillCategory)}
              className="flex h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text"
            >
              {(Object.keys(SKILL_CATEGORY_LABELS) as SkillCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {SKILL_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <Textarea
            label="Context (optional)"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional link or example project usage"
          />

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Submit suggestion
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
