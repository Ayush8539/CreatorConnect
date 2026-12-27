import { Flag, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useAuthStore } from "@/features/auth";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { EmptyState, Spinner } from "@/shared/components/ui/Feedback";

import { getPublicUserReviews } from "../moderationApi";
import type { ReviewItem, UserReviewsResponse } from "../types";
import { ReportModal } from "./ReportModal";

export function UserReviewsSection({ username }: { username: string }) {
  const authStatus = useAuthStore((s) => s.status);
  const [data, setData] = useState<UserReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportTarget, setReportTarget] = useState<ReviewItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPublicUserReviews(username)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner label="Loading reviews" />
      </div>
    );
  }

  if (!data || data.items.length === 0) {
    return (
      <EmptyState
        icon={<Star className="h-6 w-6" />}
        title="No peer reviews yet"
        description="Reviews appear here after completed projects receive teammate feedback."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-text-secondary">
          {data.review_count} peer review{data.review_count === 1 ? "" : "s"}
        </p>
        {data.average_rating !== null ? (
          <Badge tone="lime">
            <Star className="mr-1 h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {data.average_rating.toFixed(1)} avg rating
          </Badge>
        ) : (
          <Badge tone="neutral">
            Average shown after {data.average_rating_min_threshold}+ reviews
          </Badge>
        )}
      </div>

      <div className="space-y-3">
        {data.items.map((review) => (
          <Card key={review.id} className="space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Avatar
                  name={review.reviewer.full_name}
                  src={review.reviewer.avatar_url ?? undefined}
                  size="sm"
                />
                <div>
                  <Link
                    to={`/u/${review.reviewer.username}`}
                    className="text-sm font-semibold text-text-primary hover:underline"
                  >
                    {review.reviewer.full_name}
                  </Link>
                  <p className="text-xs text-text-muted">
                    on{" "}
                    <Link
                      to={`/projects/${review.project_slug}`}
                      className="text-accent-text hover:underline"
                    >
                      {review.project_title}
                    </Link>{" "}
                    · {new Date(review.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="warning">
                  <Star className="mr-1 h-3 w-3 fill-current" aria-hidden="true" />
                  {review.rating}/5
                </Badge>
                {authStatus === "authenticated" ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Report review by ${review.reviewer.full_name}`}
                    onClick={() => setReportTarget(review)}
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            </div>
            {review.comment ? (
              <p className="text-sm text-text-secondary">{review.comment}</p>
            ) : null}
          </Card>
        ))}
      </div>

      {reportTarget ? (
        <ReportModal
          open={true}
          onOpenChange={(open) => !open && setReportTarget(null)}
          targetType="review"
          targetId={reportTarget.id}
          targetLabel={`Review by ${reportTarget.reviewer.full_name}`}
        />
      ) : null}
    </div>
  );
}
