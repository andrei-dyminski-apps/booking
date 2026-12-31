import { Skeleton } from "@repo/ui/components/skeleton";
import { PageHeadingSkeleton } from "#shared/ui";
import { GUEST_REVIEWS_DESCRIPTION } from "../lib/guest-reviews-heading";

/** The wait `app/guests/[id]/reviews/loading.tsx` draws — the read is `no-store`. */
export const GuestReviewsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-24 rounded-lg" />
      <PageHeadingSkeleton description={GUEST_REVIEWS_DESCRIPTION} />
    </div>

    <Skeleton className="h-5 w-48" />
    <div className="grid gap-3 lg:grid-cols-2">
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  </div>
);
