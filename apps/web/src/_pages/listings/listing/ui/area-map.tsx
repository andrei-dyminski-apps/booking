"use client";

import {
  APILoadingStatus,
  APIProvider,
  Circle,
  Map,
  useApiLoadingStatus,
} from "@vis.gl/react-google-maps";
import { APPROXIMATE_LOCATION_RADIUS_M } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";
import { GOOGLE_MAPS_LANGUAGE } from "#shared/config";
import type { ComponentRef, ReactNode } from "react";

/**
 * The circle's colour. A Google map draws outside this page's CSS, so the token cannot be
 * read; this is the primary blue a map reads well under, in both themes.
 */
const AREA_COLOUR = "#2563eb";

/**
 * Roughly the zoom at which the circle fills a map of the page's size: the first frame is
 * already the area rather than the globe, and `fitArea` then fits the circle exactly.
 */
const AREA_ZOOM = 15;

function fitArea(circle: ComponentRef<typeof Circle> | null): void {
  if (circle === null) return;

  const bounds = circle.getBounds();
  if (bounds !== null) circle.getMap()?.fitBounds(bounds, 24);
}

/**
 * The area around a listing: a circle of `APPROXIMATE_LOCATION_RADIUS_M` around its public
 * point and no marker, since a marker would claim a precision the point does not have. The
 * true place is somewhere inside the circle, never outside it.
 */
export const AreaMap = ({
  apiKey,
  center,
  fallback,
}: {
  apiKey: string;
  center: { lat: number; lng: number };
  fallback: ReactNode;
}) => (
  <APIProvider apiKey={apiKey} language={GOOGLE_MAPS_LANGUAGE}>
    <AreaMapContent center={center} fallback={fallback} />
  </APIProvider>
);

function AreaMapContent({
  center,
  fallback,
}: {
  center: { lat: number; lng: number };
  fallback: ReactNode;
}) {
  const status = useApiLoadingStatus();

  if (
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="grid size-full place-items-center p-4">{fallback}</div>
    );
  }

  if (status !== APILoadingStatus.LOADED) {
    return <Skeleton className="size-full" />;
  }

  return (
    <Map
      className="size-full"
      defaultCenter={center}
      defaultZoom={AREA_ZOOM}
      gestureHandling="cooperative"
      disableDefaultUI
      zoomControl
      clickableIcons={false}
    >
      <Circle
        key={`${center.lat},${center.lng}`}
        ref={fitArea}
        center={center}
        radius={APPROXIMATE_LOCATION_RADIUS_M}
        fillColor={AREA_COLOUR}
        fillOpacity={0.2}
        strokeColor={AREA_COLOUR}
        strokeWeight={2}
        clickable={false}
      />
    </Map>
  );
}
