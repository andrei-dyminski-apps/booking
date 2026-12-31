import { Skeleton } from "@repo/ui/components/skeleton";
import { FilterToolbarSkeleton, PageHeadingSkeleton } from "#shared/ui";
import { LISTINGS_HEADING } from "../lib/listings-heading";

/** The wait `app/admin/loading.tsx` draws — this read is `no-store`, so it is never instant. */
export const ListingsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <PageHeadingSkeleton {...LISTINGS_HEADING} />

    <FilterToolbarSkeleton />

    <div className="grid gap-4 sm:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-44 w-full rounded-xl" />
      ))}
    </div>
  </div>
);
