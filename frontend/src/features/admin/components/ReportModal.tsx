import { Flag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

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

import { submitReport } from "../moderationApi";
import type { ReportReason, ReportTargetType } from "../types";

const REASON_OPTIONS = [
  { value: "spam", label: "Spam or misleading promotion" },
  { value: "harassment", label: "Harassment or abuse" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "impersonation", label: "Impersonation or fake identity" },
  { value: "other", label: "Other safety concern" },
];

interface ReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
}

export function ReportModal({
  open,
  onOpenChange,
  targetType,
  targetId,
  targetLabel,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>("spam");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitReport({
        target_type: targetType,
        target_id: targetId,
        reason,
        details: details.trim() || undefined,
      });
      toast.success(res.message);
      setDetails("");
      setReason("spam");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-status-danger" aria-hidden="true" />
            Report {targetType}
          </DialogTitle>
          <DialogDescription>
            {targetLabel
              ? `Flag "${targetLabel}" for moderation review.`
              : "Tell our moderation team what is wrong with this content."}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          {error ? <InlineAlert tone="danger" title="Report failed" description={error} /> : null}

          <SelectField
            label="Reason"
            value={reason}
            onValueChange={(val) => setReason(val as ReportReason)}
            options={REASON_OPTIONS}
          />

          <Textarea
            label="Details (optional)"
            placeholder="Share any context that helps moderators review this quickly..."
            maxLength={1000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            rows={4}
          />

          <DialogFooter>
            <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" size="sm" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit report"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
