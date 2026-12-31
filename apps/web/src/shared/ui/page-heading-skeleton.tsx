import { TextSkeleton } from "./text-skeleton";

/** The wait of a `PageHeading` whose words are known: the same two lines, in its sizes. */
export const PageHeadingSkeleton = ({
  title,
  description,
}: {
  title: string;
  description: string;
}) => (
  <div className="flex flex-col gap-1">
    <TextSkeleton className="text-2xl font-semibold tracking-tight text-balance">
      {title}
    </TextSkeleton>
    <TextSkeleton className="text-sm">{description}</TextSkeleton>
  </div>
);
