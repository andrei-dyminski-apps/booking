"use client";

import { useSearchParams } from "next/navigation";
import { Skeleton } from "@repo/ui/components/skeleton";

/** Parameters of a list's address that no list draws a chip for. */
const NOT_FILTERS = ["sort", "cursor", "side", "list"];

/**
 * The wait of `FilterChips`: the row they take under the controls below `lg`, when the
 * address filters by anything. From `lg` they stand beside the controls and add no height.
 */
export const FilterChipsSkeleton = ({
  tab,
}: {
  /** A parameter this list draws as a tab rather than as a chip. */
  tab?: string;
}) => {
  const filtered = [...useSearchParams()].some(
    ([name, value]) =>
      value !== "" && name !== tab && !NOT_FILTERS.includes(name),
  );

  return (
    filtered && (
      <div className="basis-full lg:hidden">
        <Skeleton className="h-7 w-40 rounded-full" />
      </div>
    )
  );
};
