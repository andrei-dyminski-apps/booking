import { Skeleton } from "@repo/ui/components/skeleton";
import { PhotosFrame } from "./photos-frame";

/** The wait of the card: its frame and the box files are chosen in. */
export const PhotosCardSkeleton = () => (
  <PhotosFrame>
    <Skeleton className="h-28 w-full rounded-lg" />
  </PhotosFrame>
);
