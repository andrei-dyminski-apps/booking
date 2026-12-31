import { Skeleton } from "@repo/ui/components/skeleton";
import { cn } from "@repo/ui/lib/utils";
import { CatalogueCardSkeleton } from "#entities/listing";
import { googleMaps } from "#shared/config";
import { cardGrid, MAP_GRID } from "../lib/catalogue-grid";
import { CATALOGUE_DESCRIPTION } from "../lib/catalogue-heading";

/**
 * What `app/listings/loading.tsx` shows while the page is being rendered on the server.
 * The catalogue is the one screen where that wait is worth drawing: its read is cached
 * and usually instant, but a cold entry means a round trip to the API with a search the
 * visitor has just typed, and a blank page under the filters reads as an empty result.
 *
 * The shape matches the real one — a row of controls, a grid of cards and, with a key, the
 * map beside it from `lg` — so nothing jumps when the answer arrives.
 *
 * The map's box also keeps the page taller than the window, as the page it precedes always
 * is. A shorter wait would leave the footer on the screen and the page without a
 * scrollbar, and the answer would push the one out and bring in the other, which narrows
 * the page under the header — a layout shift of the whole shell.
 */
export const CatalogueSkeleton = () => {
  const besideMap = googleMaps() !== null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Skeleton className="h-8 w-20" />
        {/*
          The bars are the background of the line itself, its letters transparent, so they
          wrap where it does. The width that happens at depends on the reader's font.
        */}
        <div aria-hidden className="text-sm">
          <Skeleton className="inline box-decoration-clone text-transparent select-none">
            {CATALOGUE_DESCRIPTION}
          </Skeleton>
        </div>
      </div>

      <div className={besideMap ? MAP_GRID : "flex flex-col gap-4"}>
        <div
          className={cn(
            "flex gap-2 border-b border-transparent py-2",
            besideMap && "lg:col-span-2",
          )}
        >
          <Skeleton className="h-7 w-20 rounded-lg" />
          <Skeleton className="h-7 w-29 rounded-lg" />
          {besideMap && (
            <Skeleton className="ms-auto h-7 w-17 rounded-lg lg:hidden" />
          )}
        </div>

        <div className={cardGrid(besideMap)}>
          {/* Whole rows in two columns and in three. */}
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <CatalogueCardSkeleton key={index} />
          ))}
        </div>

        {besideMap && (
          // The map's height with a toolbar of one row (2.75rem and its border), which is
          // not there to be measured yet.
          <Skeleton className="hidden h-[calc(100dvh-var(--app-header-height)-4.75rem-1px)] rounded-xl lg:block" />
        )}
      </div>
    </div>
  );
};
