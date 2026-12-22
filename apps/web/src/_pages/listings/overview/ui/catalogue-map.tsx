"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import { useEventListener } from "@repo/ui/hooks/use-event-listener";
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map,
  RenderingType,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from "@vis.gl/react-google-maps";
import type { MapBounds } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";
import { GOOGLE_MAPS_LANGUAGE, ROUTES, type GoogleMaps } from "#shared/config";
import { countryName, formatMoney } from "#shared/lib";
import type { FilterValues } from "../lib/catalogue-search";
import { MIN_ZOOM, type MapCamera } from "../lib/map-camera";
import type { MapListing } from "../lib/map-listing";
import {
  useCatalogueCamera,
  type CatalogueNavigation,
} from "../lib/use-catalogue-camera";
import { PriceLabel } from "./price-label";
import { PriceMarkerOverlay } from "./price-marker-overlay";

// Changing the offset reopens vis.gl's InfoWindow and emits a close in between.
const INFO_WINDOW_OFFSET: [number, number] = [0, -32];

type Props = {
  maps: GoogleMaps;
  values: FilterValues;
  area: MapBounds | null;
  searchHref: string;
  listings: MapListing[];
  cameraListings: MapListing[];
  /** Where the map is created: the server's camera, the static picture's. */
  camera: MapCamera;
  /**
   * The price last pressed on the static picture, whose card opens on this map. The map
   * is usually mounted already by then — the pointer or the focus entering the map loads
   * it — so a change opens the card, not only the value at mount.
   */
  picked: string | null;
  /**
   * The static picture over the map can go: the first tiles are drawn, or the API failed
   * and the map's own notice has to be seen in its place.
   */
  onReady: () => void;
  visible: boolean;
  navigation: RefObject<CatalogueNavigation>;
  highlighted: (string | null)[];
  onHover: (id: string | null) => void;
  onFocus: (id: string | null) => void;
};

/** The catalogue map draws prices at the listings' public points. */
export const CatalogueMap = ({ maps, ...props }: Props) => (
  <APIProvider apiKey={maps.apiKey} language={GOOGLE_MAPS_LANGUAGE}>
    <CatalogueMapContent mapId={maps.mapId} {...props} />
  </APIProvider>
);

function CatalogueMapContent({
  mapId,
  values,
  area,
  searchHref,
  listings,
  cameraListings,
  camera,
  picked,
  onReady,
  visible,
  navigation,
  highlighted,
  onHover,
  onFocus,
}: Omit<Props, "maps"> & { mapId: string | null }) {
  const status = useApiLoadingStatus();
  const map = useMap();
  const [selected, setSelected] = useState(picked);
  const [followedPick, setFollowedPick] = useState(picked);
  if (picked !== followedPick) {
    setFollowedPick(picked);
    if (picked !== null) setSelected(picked);
  }
  const endCameraGesture = useCatalogueCamera({
    map,
    visible,
    values,
    area,
    searchHref,
    // Loading more markers must leave the camera where the guest was looking.
    listings: cameraListings,
    camera,
    navigation,
  });

  const failed =
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE;
  const ready = useEffectEvent(onReady);
  useEffect(() => {
    if (failed) ready();
  }, [failed]);

  if (failed) {
    return (
      <p
        role="status"
        className="grid size-full place-items-center p-4 text-sm text-muted-foreground"
      >
        The map is unavailable. The list still answers every search.
      </p>
    );
  }

  if (status !== APILoadingStatus.LOADED) {
    return <Skeleton className="size-full" />;
  }

  const open = listings.find((listing) => listing.id === selected);
  // A card whose listing left the page is closed for good, or panning back to it would
  // reopen the card and pull the focus into it.
  if (selected !== null && open === undefined) setSelected(null);

  return (
    <Map
      className="size-full"
      defaultCenter={camera.center}
      defaultZoom={camera.zoom}
      minZoom={MIN_ZOOM}
      {...(mapId === null
        ? {}
        : { mapId, renderingType: RenderingType.RASTER })}
      gestureHandling="greedy"
      disableDefaultUI
      zoomControl
      clickableIcons={false}
      onClick={() => setSelected(null)}
      onTilesLoaded={onReady}
    >
      {listings.map((listing) => (
        <PriceMarker
          key={listing.id}
          listing={listing}
          advanced={mapId !== null}
          highlighted={
            highlighted.includes(listing.id) || listing.id === selected
          }
          onHover={onHover}
          onFocus={onFocus}
          onSelect={() => {
            // Google may move the camera to make room for the info window.
            endCameraGesture();
            setSelected(listing.id);
          }}
        />
      ))}

      {open !== undefined && (
        <InfoWindow
          key={open.id}
          position={{
            lat: open.location.latitude,
            lng: open.location.longitude,
          }}
          pixelOffset={INFO_WINDOW_OFFSET}
          shouldFocus
          headerContent={<ListingCardTitle listing={open} />}
          onClose={() => {
            setSelected((id) => (id === open.id ? null : id));
          }}
        >
          <ListingCardBody listing={open} />
        </InfoWindow>
      )}
    </Map>
  );
}

const PriceMarker = ({
  listing,
  advanced,
  highlighted,
  onHover,
  onFocus,
  onSelect,
}: {
  listing: MapListing;
  advanced: boolean;
  highlighted: boolean;
  onHover: (id: string | null) => void;
  onFocus: (id: string | null) => void;
  onSelect: () => void;
}) => {
  const price = formatMoney(listing.pricePerNightCents);
  const position = {
    lat: listing.location.latitude,
    lng: listing.location.longitude,
  };
  const title = `${listing.title}, ${price} a night`;
  const [ref, marker] = useAdvancedMarkerRef();

  useEventListener("focusin", () => onFocus(listing.id), marker);
  useEventListener("focusout", () => onFocus(null), marker);

  const label = (
    <PriceLabel price={price} highlighted={highlighted} id={listing.id} />
  );

  if (!advanced) {
    return (
      <PriceMarkerOverlay position={position} highlighted={highlighted}>
        <button
          type="button"
          aria-label={title}
          className="cursor-pointer rounded-full"
          onClick={onSelect}
          onPointerEnter={() => onHover(listing.id)}
          onPointerLeave={() => onHover(null)}
          onFocus={() => onFocus(listing.id)}
          onBlur={() => onFocus(null)}
        >
          {label}
        </button>
      </PriceMarkerOverlay>
    );
  }

  return (
    <AdvancedMarker
      ref={ref}
      position={position}
      title={title}
      clickable
      zIndex={highlighted ? 2 : 1}
      onClick={onSelect}
      onMouseEnter={() => onHover(listing.id)}
      onMouseLeave={() => onHover(null)}
    >
      {label}
    </AdvancedMarker>
  );
};

/*
 * An info window is Google's white box in both themes, so its text is in fixed dark
 * colours rather than the theme's tokens, which would turn it white on white.
 */

const ListingCardTitle = ({ listing }: { listing: MapListing }) => (
  <Link
    href={ROUTES.listing(listing.id)}
    className="text-sm font-semibold text-zinc-900 underline-offset-2 hover:underline"
  >
    {listing.title}
  </Link>
);

const ListingCardBody = ({ listing }: { listing: MapListing }) => (
  <p className="text-xs text-zinc-600">
    {listing.city}, {countryName(listing.country)} ·{" "}
    {formatMoney(listing.pricePerNightCents)} a night · Sleeps{" "}
    {listing.capacity}
  </p>
);
