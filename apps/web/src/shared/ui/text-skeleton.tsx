import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import { skeletonWords } from "./skeleton-words";

/**
 * The wait of a text known before the answer: the bars are the background of its own
 * letters, transparent and out of order (`skeletonWords`), so they wrap where it does. The width that happens at
 * depends on the reader's font, so no breakpoint could name it. `className` is the text's own.
 */
export const TextSkeleton = ({
  className,
  children,
}: {
  className?: string;
  children: string;
}) => (
  <div aria-hidden className={cn("wrap-break-word", className)}>
    <Skeleton className="inline box-decoration-clone text-transparent select-none">
      {skeletonWords(children)}
    </Skeleton>
  </div>
);
