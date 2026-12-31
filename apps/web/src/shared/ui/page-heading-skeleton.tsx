import { Skeleton } from "@repo/ui/components/skeleton";
import { TextSkeleton } from "./text-skeleton";

/** The wait of a `PageHeading` whose words are known: the same two lines, in its sizes. */
export const PageHeadingSkeleton = ({
  title,
  description,
}: {
  /** Left out where the title comes with the answer: a bar of one line stands for it. */
  title?: string;
  description: string;
}) => (
  <div className="flex flex-col gap-1">
    {title === undefined ? (
      <Skeleton className="h-8 w-64 max-w-full" />
    ) : (
      <TextSkeleton className="text-2xl font-semibold tracking-tight text-balance">
        {title}
      </TextSkeleton>
    )}
    <TextSkeleton className="text-sm">{description}</TextSkeleton>
  </div>
);
