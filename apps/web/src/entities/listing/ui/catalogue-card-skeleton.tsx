import { Skeleton } from "@repo/ui/components/skeleton";
import { storageUploadOrigin } from "#shared/config";

/**
 * The wait of a `CatalogueCard`. Whether the cards will have covers is not known until they
 * arrive; where photos can be uploaded they nearly always do, so it is drawn with the box.
 */
export const CatalogueCardSkeleton = () =>
  storageUploadOrigin() === null ? (
    <Skeleton className="h-44 w-full rounded-xl" />
  ) : (
    <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <Skeleton className="aspect-3/2 w-full rounded-none" />
      <div className="flex h-44 flex-col gap-3 p-4">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-3 h-4 w-full" />
      </div>
    </div>
  );
