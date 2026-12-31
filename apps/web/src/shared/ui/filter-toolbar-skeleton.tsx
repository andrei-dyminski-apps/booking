import { Skeleton } from "@repo/ui/components/skeleton";

/**
 * The wait of a `FilterToolbar` with nothing filtered: the button that opens the filters
 * and the ordering beside it, in the bar's own padding and border. Which filters are on is
 * in the address, which a `loading.tsx` is not told, so their row is not drawn.
 */
export const FilterToolbarSkeleton = ({
  sorted = true,
}: {
  /** `false` for a list with one ordering, which has no box for it. */
  sorted?: boolean;
}) => (
  <div className="flex flex-wrap items-center gap-2 border-b border-transparent py-2">
    <Skeleton className="h-7 w-20 rounded-lg" />
    {sorted && <Skeleton className="h-7 w-32 rounded-lg" />}
  </div>
);
