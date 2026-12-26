import { Suspense } from "react";
import { ExploreBoard } from "@/app/components/ExploreBoard";

function ExploreFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div className="h-56 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="h-44 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<ExploreFallback />}>
      <ExploreBoard />
    </Suspense>
  );
}
