import { lazy, Suspense } from "react";

import { HeroCompareSection } from "@/shared/components/showpieces/HeroCompareSection";
import { HowItWorksSection } from "@/shared/components/showpieces/HowItWorksSection";
import { InteractiveCursorField } from "@/shared/components/showpieces/InteractiveCursorField";
import { SkeletonCard } from "@/shared/components/ui/Skeleton";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";

const LazyLandingShowpieces = lazy(
  () => import("@/shared/components/showpieces/LandingShowpieces"),
);

function ShowpiecesFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-16 sm:px-6">
      <div className="grid gap-4 md:grid-cols-2">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}

export function LandingPage() {
  return (
    <MarketingLayout>
      <InteractiveCursorField>
        <HeroCompareSection />
        <HowItWorksSection />
        <Suspense fallback={<ShowpiecesFallback />}>
          <LazyLandingShowpieces />
        </Suspense>
      </InteractiveCursorField>
    </MarketingLayout>
  );
}

export default LandingPage;
