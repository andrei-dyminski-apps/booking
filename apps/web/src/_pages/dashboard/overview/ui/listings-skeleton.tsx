import { PlusIcon } from "lucide-react";
import { Skeleton } from "@repo/ui/components/skeleton";
import { ButtonSkeleton, PageHeadingSkeleton } from "#shared/ui";
import { DASHBOARD_HEADING, NEW_LISTING_LABEL } from "../lib/dashboard-heading";

/** The wait `app/dashboard/loading.tsx` draws — `GET /listings/mine` is never cached. */
export const ListingsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div className="flex items-end justify-between gap-4">
      <PageHeadingSkeleton {...DASHBOARD_HEADING} />
      <ButtonSkeleton icon={<PlusIcon />}>{NEW_LISTING_LABEL}</ButtonSkeleton>
    </div>

    <div className="grid gap-4 sm:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-44 w-full rounded-xl" />
      ))}
    </div>
  </div>
);
