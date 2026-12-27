import { CheckCircle2, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/Dialog";
import { InlineAlert, Spinner } from "@/shared/components/ui/Feedback";
import { Textarea } from "@/shared/components/ui/Inputs";
import { cn } from "@/shared/lib/cn";

import { createProjectReview, getProjectReviews } from "../moderationApi";
import type { ProjectReviewStatusResponse, ReviewableTeammate } from "../types";

export function ProjectReviewsSection({ projectId }: { projectId: string }) {
  const [data, setData] = useState<ProjectReviewStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<ReviewableTeammate | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getProjectReviews(projectId);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async () => {
    if (!target) return;
    setSubmitting(true);
    try {
      await createProjectReview(projectId, {
        reviewee_id: target.user_id,
        rating,
        comment: comment.trim() || undefined,
      });
      toast.success(`Review submitted for ${target.full_name}.`);
      setTarget(null);
      setRating(5);
      setComment("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit review.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Card className="flex items-center justify-center py-8">
        <Spinner label="Loading peer reviews" />
      </Card>
    );
  }
  if (!data || data.project_status !== "completed") {
    return null;
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-text-primary">Peer Reviews</h3>
          <p className="text-xs text-text-secondary">
            {data.can_review_now && data.window_ends_at
              ? `Review window open until ${new Date(data.window_ends_at).toLocaleDateString()}.`
              : "The 30-day review window for this project has closed."}
          </p>
        </div>
        <Badge tone={data.can_review_now ? "success" : "neutral"}>
          {data.can_review_now ? "Window open" : "Window closed"}
        </Badge>
      </div>

      {data.teammates.length === 0 ? (
        <InlineAlert
          tone="info"
          title="No teammates to review"
          description="Only completed team projects with multiple members support peer reviews."
        />
      ) : (
        <div className="divide-y divide-border">
          {data.teammates.map((member) => (
            <div
              key={member.user_id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex items-center gap-3">
                <Avatar name={member.full_name} src={member.avatar_url ?? undefined} size="sm" />
                <div>
                  <p className="text-sm font-medium text-text-primary">{member.full_name}</p>
                  <p className="text-xs text-text-muted">
                    @{member.username}
                    {member.role_title ? ` · ${member.role_title}` : ""}
                  </p>
                </div>
              </div>
              {member.already_reviewed ? (
                <Badge tone="success">
                  <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                  Reviewed
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!data.can_review_now}
                  onClick={() => {
                    setTarget(member);
                    setRating(5);
                    setComment("");
                  }}
                >
                  <Star className="h-3.5 w-3.5" aria-hidden="true" />
                  Leave review
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review {target?.full_name}</DialogTitle>
            <DialogDescription>
              Share constructive, honest feedback. One review per teammate per completed project.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium text-text-primary">Rating</p>
              <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} star${star === 1 ? "" : "s"}`}
                    aria-checked={rating === star}
                    role="radio"
                    onClick={() => setRating(star)}
                    className={cn(
                      "rounded-md p-1.5 transition-colors hover:bg-surface-muted",
                      star <= rating ? "text-amber-500" : "text-text-muted",
                    )}
                  >
                    <Star
                      className="h-6 w-6"
                      fill={star <= rating ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>

            <Textarea
              label="Comment (optional, max 500 chars)"
              maxLength={500}
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What was it like collaborating together?"
            />
          </div>

          <DialogFooter>
            <Button variant="secondary" size="sm" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={submitting} onClick={() => void handleSubmit()}>
              {submitting ? "Submitting..." : "Submit review"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
