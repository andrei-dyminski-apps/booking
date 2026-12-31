import type { ReactNode } from "react";
import { buttonVariants } from "@repo/ui/components/button";
import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import { skeletonWords } from "./skeleton-words";

/**
 * The wait of a button or a tab whose label is known, as wide as the label makes it: a row
 * of them then wraps where the real one does, and a text beside one keeps its width.
 */
export const ButtonSkeleton = ({
  size,
  icon,
  children,
}: Pick<NonNullable<Parameters<typeof buttonVariants>[0]>, "size"> & {
  icon?: ReactNode;
  children: string;
}) => (
  <Skeleton
    aria-hidden
    className={cn(
      buttonVariants({ variant: "ghost", size }),
      "pointer-events-none bg-muted *:invisible",
    )}
  >
    {icon}
    <span>{skeletonWords(children)}</span>
  </Skeleton>
);
