"use client";

import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { ListingPage, ListingQuery, MapBounds } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { CatalogueCard } from "#entities/listing";
import type { GoogleMaps } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import { catalogueHref, type FilterValues } from "../lib/catalogue-search";
import type { MapCamera } from "../lib/map-camera";
import { toMapListing } from "../lib/map-listing";
import type { StaticMap } from "../lib/static-map-url";
import { useCataloguePages } from "../lib/use-catalogue-pages";
import { CatalogueItem } from "./catalogue-highlight";
import { CatalogueLayout } from "./catalogue-layout";

export const CatalogueResults = ({
  maps,
  values,
  area,
  camera,
  staticMap,
  searchHref,
  query,
  firstPage,
  toolbar,
  empty,
}: {
  maps: GoogleMaps | null;
  values: FilterValues;
  area: MapBounds | null;
  /** Where the map opens; `null` exactly when there is no map. */
  camera: MapCamera | null;
  staticMap: StaticMap | null;
  searchHref: string;
  query: ListingQuery | null;
  firstPage: ListingPage | null;
  toolbar: ReactNode;
  empty: ReactNode;
}) => {
  const { appended, nextCursor, loadMore, status, added } = useCataloguePages(
    searchHref,
    query,
    firstPage,
  );
  const firstMarkers = useMemo(
    () => (maps === null ? [] : (firstPage?.items.map(toMapListing) ?? [])),
    [firstPage, maps],
  );
  const items = [...(firstPage?.items ?? []), ...appended];
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    // Continue tabbing through the new cards even if the last batch removed the button.
    if (
      added > 0 &&
      (document.activeElement === more.current ||
        (nextCursor === null && document.activeElement === document.body))
    ) {
      list.current?.children
        .item(items.length - added)
        ?.querySelector("a")
        ?.focus({ preventScroll: true });
    }
  }, [added, items.length, nextCursor]);

  const results = (
    <>
      {items.length === 0 ? (
        empty
      ) : (
        <ul
          ref={list}
          role="list"
          className={cn(
            "grid gap-4 sm:grid-cols-2",
            maps !== null && "lg:grid-cols-1",
          )}
        >
          {items.map((listing) =>
            maps === null ? (
              <li key={listing.id}>
                <CatalogueCard listing={listing} />
              </li>
            ) : (
              <CatalogueItem key={listing.id} id={listing.id}>
                <CatalogueCard listing={listing} />
              </CatalogueItem>
            ),
          )}
        </ul>
      )}

      {nextCursor !== null && (
        <Button
          ref={more}
          variant="outline"
          className="self-center"
          aria-disabled={status === "loading"}
          onClick={() => void loadMore()}
        >
          {status === "loading" ? "Loading…" : "Show more stays"}
        </Button>
      )}
      <p
        role="status"
        className={status === "failed" ? "text-sm text-destructive" : "sr-only"}
      >
        {status === "failed"
          ? "More stays could not be loaded. Try again."
          : added > 0
            ? `${String(added)} more ${added === 1 ? "stay" : "stays"} shown.`
            : ""}
      </p>
      {query?.cursor !== undefined && firstPage !== null && (
        <ButtonLink
          href={catalogueHref(values)}
          variant="ghost"
          className="self-center"
        >
          Back to the first page
        </ButtonLink>
      )}
    </>
  );

  if (maps === null || camera === null) {
    return (
      <>
        {toolbar}
        {results}
      </>
    );
  }

  return (
    <CatalogueLayout
      maps={maps}
      values={values}
      area={area}
      camera={camera}
      staticMap={staticMap}
      searchHref={searchHref}
      listings={[...firstMarkers, ...appended.map(toMapListing)]}
      cameraListings={firstMarkers}
      toolbar={toolbar}
    >
      {results}
    </CatalogueLayout>
  );
};
