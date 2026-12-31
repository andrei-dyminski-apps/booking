import { Skeleton } from "@repo/ui/components/skeleton";
import { TextSkeleton } from "#shared/ui";
import { GUEST_REVIEWS_DESCRIPTION } from "../lib/guest-reviews-heading";

/** The wait `app/guests/[id]/reviews/loading.tsx` draws — the read is `no-store`. */
export const GuestReviewsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-24 rounded-lg" />
      {/* Whose reviews they are comes with the answer, so the title is a bar of one line. */}
      <div className="flex flex-col gap-1">
        <Skeleton className="h-8 w-64 max-w-full" />
        <TextSkeleton className="text-sm">
          {GUEST_REVIEWS_DESCRIPTION}
        </TextSkeleton>
      </div>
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
