import { Skeleton } from "@repo/ui/components/skeleton";
import { DEFAULT_SET_ASIDE_LIST, SET_ASIDE_LISTS } from "#shared/config";
import {
  ButtonSkeleton,
  FilterToolbarSkeleton,
  PageHeadingSkeleton,
  TextSkeleton,
} from "#shared/ui";
import { PAYMENTS_HEADING } from "../lib/payments-heading";
import { LIST_DESCRIPTIONS, LIST_LABELS } from "../lib/payments-search";

/** The wait `app/admin/payments/loading.tsx` draws — every read of the screen is `no-store`. */
export const PaymentsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <PageHeadingSkeleton {...PAYMENTS_HEADING} />

    {/* The tabs and the line saying what the list is: the first one's, which it opens on. */}
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {SET_ASIDE_LISTS.map((list) => (
          <ButtonSkeleton key={list} size="sm">
            {LIST_LABELS[list]}
          </ButtonSkeleton>
        ))}
      </div>
      <TextSkeleton className="text-sm">
        {LIST_DESCRIPTIONS[DEFAULT_SET_ASIDE_LIST]}
      </TextSkeleton>
    </div>

    <FilterToolbarSkeleton sorted={false} />

    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-40 w-full rounded-xl" />
      ))}
    </div>
  </div>
);
