import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import { CatalogueCardSkeleton } from "#entities/listing";
import { googleMaps } from "#shared/config";

/**
 * What `app/listings/loading.tsx` shows while the page is being rendered on the server.
 * The catalogue is the one screen where that wait is worth drawing: its read is cached
 * and usually instant, but a cold entry means a round trip to the API with a search the
 * visitor has just typed, and a blank page under the filters reads as an empty result.
 *
 * The shape matches the real one — a row of controls and a grid of cards — so nothing
 * jumps when the answer arrives.
 *
 * With a map it is at least a window tall from `lg`, as the page it precedes always is:
 * the map beside the list is the window's height less the header and the toolbar, under
 * a heading. A shorter wait would leave the footer on the screen and the page without a
 * scrollbar, and the answer would push the one out and bring in the other, which narrows
 * the page under the header — a layout shift of the whole shell.
 */
export const CatalogueSkeleton = () => (
  <div
    className={cn(
      "flex flex-col gap-6",
      googleMaps() !== null && "lg:min-h-dvh",
    )}
  >
    <div className="flex flex-col gap-2">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-4 w-72" />
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <Skeleton className="h-7 w-24 rounded-lg" />
      <Skeleton className="h-7 w-44 rounded-lg" />
    </div>

    <div className="grid gap-4 sm:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <CatalogueCardSkeleton key={index} />
      ))}
    </div>
  </div>
);
