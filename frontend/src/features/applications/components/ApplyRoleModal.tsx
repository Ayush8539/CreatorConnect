import { CheckCircle2, FolderGit2, Send, Sparkles, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { fetchMyProfile, type MyProfile } from "@/features/profile";
import type { ProjectRoleItem } from "@/features/projects";
import { Badge, SkillChip } from "@/shared/components/ui/Badge";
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
import { SelectField, Textarea } from "@/shared/components/ui/Inputs";
import { ApiRequestError } from "@/shared/lib/api";

import { applyToRole, computeClientSkillMatch } from "../applicationsApi";

interface ApplyRoleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectTitle: string;
  role: ProjectRoleItem | null;
  onSubmitted: () => void;
}

const NO_PORTFOLIO_VALUE = "__none__";
const MIN_MESSAGE_LEN = 50;
const MAX_MESSAGE_LEN = 1000;

export function ApplyRoleModal({
  open,
  onOpenChange,
  projectId,
  projectTitle,
  role,
  onSubmitted,
}: ApplyRoleModalProps) {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [message, setMessage] = useState("");
  const [portfolioItemId, setPortfolioItemId] = useState<string>(NO_PORTFOLIO_VALUE);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoadingProfile(true);
    fetchMyProfile()
      .then((data) => setProfile(data))
      .catch(() => setProfile(null))
      .finally(() => setLoadingProfile(false));
  }, [open, role?.id]);

  const matchPreview = useMemo(() => {
    if (!role || !profile) return null;
    return computeClientSkillMatch(role.skills, profile.skills);
  }, [role, profile]);

  const trimmedLen = message.trim().length;
  const isMessageValid = trimmedLen >= MIN_MESSAGE_LEN && trimmedLen <= MAX_MESSAGE_LEN;

  const portfolioOptions = useMemo(() => {
    const items = profile?.portfolio_items ?? [];
    return [
      { value: NO_PORTFOLIO_VALUE, label: "No specific piece — attach my full profile link only" },
      ...items.map((item) => ({ value: item.id, label: item.title })),
    ];
  }, [profile]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!role) return;

    if (trimmedLen < MIN_MESSAGE_LEN) {
      setError(
        `Write at least ${MIN_MESSAGE_LEN} characters (${MIN_MESSAGE_LEN - trimmedLen} more needed).`,
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await applyToRole(projectId, role.id, {
        message: message.trim(),
        portfolio_item_id: portfolioItemId === NO_PORTFOLIO_VALUE ? null : portfolioItemId,
      });
      toast.success(`Application submitted for "${role.title}".`);
      setMessage("");
      setPortfolioItemId(NO_PORTFOLIO_VALUE);
      onOpenChange(false);
      onSubmitted();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : "Unable to submit your application right now.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!role) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="lime">{role.title}</Badge>
            <span className="font-mono text-xs text-text-muted">
              {role.filled_count} / {role.slots} filled
            </span>
          </div>
          <DialogTitle>Apply to join {projectTitle}</DialogTitle>
          <DialogDescription>
            Share why this role fits your background. Your public CreatorConnect profile is linked
            automatically alongside your note.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-5">
          {error ? (
            <InlineAlert tone="danger" title="Could not submit" description={error} />
          ) : null}

          <div className="rounded-lg border border-border bg-bg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                Skill Match Check
              </p>
              {profile ? (
                <Link
                  to={`/u/${profile.username}`}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  Preview attached profile (@{profile.username})
                </Link>
              ) : null}
            </div>

            {loadingProfile ? (
              <p className="mt-2 text-xs text-text-muted">Comparing your skills to this role...</p>
            ) : role.skills.length === 0 ? (
              <p className="mt-2 text-xs text-text-secondary">
                No specific skills listed for this role.
              </p>
            ) : matchPreview ? (
              <div className="mt-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-status-success">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {matchPreview.matchedRequired.length}/
                    {matchPreview.matchedRequired.length + matchPreview.missingRequired.length}{" "}
                    required skills matched
                  </span>
                  {matchPreview.missingRequired.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-text-muted">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {matchPreview.missingRequired.length} missing
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {matchPreview.matchedRequired.map((s) => (
                    <SkillChip key={s.id} name={s.name} matched required />
                  ))}
                  {matchPreview.missingRequired.map((s) => (
                    <SkillChip key={s.id} name={`${s.name} (missing)`} required />
                  ))}
                  {matchPreview.matchedNice.map((s) => (
                    <SkillChip key={s.id} name={s.name} matched />
                  ))}
                  {matchPreview.missingNice.map((s) => (
                    <SkillChip key={s.id} name={s.name} />
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-text-muted">
                Update your profile skills so project leads can assess your match automatically.
              </p>
            )}
          </div>

          <div className="rounded-lg border border-dashed border-border bg-bg/60 p-3 text-xs text-text-secondary">
            <p className="font-medium text-text-primary">Helpful prompts for a strong pitch:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>Why this project problem or role catches your interest</li>
              <li>A concrete relevant build, class project, or repository you contributed to</li>
              <li>
                Your weekly availability ({profile?.availability_hours_per_week ?? 10} hrs/wk on
                profile)
              </li>
            </ul>
          </div>

          <Textarea
            label="Pitch & availability note"
            placeholder="Share why this role fits, a relevant project or contribution you shipped, and your weekly availability..."
            rows={5}
            maxLength={MAX_MESSAGE_LEN}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            hint={
              trimmedLen < MIN_MESSAGE_LEN
                ? `Minimum ${MIN_MESSAGE_LEN} characters (${MIN_MESSAGE_LEN - trimmedLen} left)`
                : "Ready to send"
            }
          />

          <SelectField
            label="Highlight a portfolio piece (optional)"
            value={portfolioItemId}
            onValueChange={setPortfolioItemId}
            options={portfolioOptions}
          />

          {portfolioOptions.length <= 1 ? (
            <p className="flex items-center gap-1.5 text-xs text-text-muted">
              <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
              Add portfolio artifacts in{" "}
              <Link to="/settings/profile" className="text-accent-text hover:underline">
                Profile Settings
              </Link>{" "}
              to showcase relevant work in one click.
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting} disabled={!isMessageValid}>
              <Send className="h-4 w-4" aria-hidden="true" />
              Submit application
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
