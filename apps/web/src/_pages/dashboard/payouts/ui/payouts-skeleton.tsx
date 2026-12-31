import { Skeleton } from "@repo/ui/components/skeleton";
import { PageHeadingSkeleton } from "#shared/ui";
import { PAYOUTS_HEADING } from "../lib/payouts-heading";

/** The wait `app/dashboard/payouts/loading.tsx` draws — the account is never cached. */
export const PayoutsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-28 rounded-lg" />
      <PageHeadingSkeleton {...PAYOUTS_HEADING} />
    </div>

    <Skeleton className="h-96 w-full rounded-xl" />
  </div>
);
