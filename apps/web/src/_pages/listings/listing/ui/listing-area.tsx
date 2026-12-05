"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { APPROXIMATE_LOCATION_RADIUS_M, type Listing } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";

// Google's raster tiles end at the Web Mercator limit. Leave room for the entire circle.
const MAX_AREA_CENTER_LATITUDE =
  85.05112878 - (APPROXIMATE_LOCATION_RADIUS_M / 6_378_137) * (180 / Math.PI);

// The map library and Google's script load only once the section scrolls into view: a
// visitor who never gets that far costs neither the bytes nor a map load of the quota.
const AreaMap = dynamic(
  () => import("./area-map").then((module) => module.AreaMap),
  { ssr: false, loading: () => <Skeleton className="size-full" /> },
);

/**
 * Where the listing is, roughly. The heading and the line are rendered by the server;
 * the map itself waits for the section to come near the screen.
 */
export const ListingArea = ({
  apiKey,
  location,
}: {
  apiKey: string;
  location: Listing["location"];
}) => {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const canShowMap = Math.abs(location.latitude) <= MAX_AREA_CENTER_LATITUDE;

  useEffect(() => {
    const element = frame.current;
    if (!canShowMap || element === null) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [canShowMap]);

  const fallback = (
    <p role="status" className="text-sm text-muted-foreground">
      The area map is unavailable for this listing.
    </p>
  );

  return (
    <section className="flex flex-col gap-4" aria-labelledby="listing-area">
      <div className="flex flex-col gap-1">
        <h2 id="listing-area" className="text-lg font-semibold tracking-tight">
          Where you’ll be
        </h2>
        <p className="text-sm text-muted-foreground">
          The exact address is shared once a stay is confirmed.
        </p>
      </div>
      {canShowMap ? (
        <div
          ref={frame}
          className="aspect-video w-full overflow-hidden rounded-lg border"
        >
          {near && (
            <AreaMap
              apiKey={apiKey}
              center={{ lat: location.latitude, lng: location.longitude }}
              fallback={fallback}
            />
          )}
        </div>
      ) : (
        fallback
      )}
    </section>
  );
};
