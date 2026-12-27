import { Compass } from "lucide-react";
import { Link } from "react-router-dom";

import { useDocumentMeta } from "@/features/profile";
import { Button } from "@/shared/components/ui/Button";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";

export function NotFoundPage() {
  useDocumentMeta({
    title: "Page Not Found — CreatorConnect",
    description: "The requested page could not be found.",
  });

  return (
    <MarketingLayout>
      <section className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface text-accent-text">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </span>
        <span className="rounded-full border border-border bg-surface px-3 py-1 font-mono text-xs text-text-muted">
          404 · Not found
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">Page not found</h1>
        <p className="mt-2 text-sm text-text-secondary">
          The page you are looking for may have moved, been removed, or never existed.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild variant="primary">
            <Link to="/">Back to home</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/projects">Explore projects</Link>
          </Button>
        </div>
      </section>
    </MarketingLayout>
  );
}

export default NotFoundPage;
