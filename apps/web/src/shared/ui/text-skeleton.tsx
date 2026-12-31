import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import { skeletonWords } from "./skeleton-words";

/**
 * The wait of a text known before the answer: the bars are the background of its own
 * letters, out of order (`skeletonWords`), so they wrap where it does. The width that
 * happens at depends on the reader's font, so no breakpoint could name it. The letters are
 * hidden rather than transparent: an accessibility check reads transparent ones as a text
 * with no contrast. `className` is the text's own.
 */
export const TextSkeleton = ({
  className,
  children,
}: {
  className?: string;
  children: string;
}) => (
  <div aria-hidden className={cn("wrap-break-word", className)}>
    <Skeleton className="inline box-decoration-clone">
      <span className="invisible">{skeletonWords(children)}</span>
    </Skeleton>
  </div>
);
