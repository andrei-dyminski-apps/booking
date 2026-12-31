import { Skeleton } from "@repo/ui/components/skeleton";
import { FilterChipsSkeleton } from "./filter-chips-skeleton";

/**
 * The wait of a `FilterToolbar`: the button that opens the filters, the ordering beside it
 * and the row of what is filtered by, in the bar's own padding and border.
 */
export const FilterToolbarSkeleton = ({
  sorted = true,
  tab,
}: {
  /** `false` for a list with one ordering, which has no box for it. */
  sorted?: boolean;
  /** See `FilterChipsSkeleton`. */
  tab?: string;
}) => (
  <div className="flex flex-wrap items-center gap-2 border-b border-transparent py-2">
    <Skeleton className="h-7 w-20 rounded-lg" />
    {sorted && <Skeleton className="h-7 w-32 rounded-lg" />}
    <FilterChipsSkeleton tab={tab} />
  </div>
);
