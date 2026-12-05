"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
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
import type { MapListing } from "../lib/map-listing";
import {
  useCatalogueCamera,
  WORLD_CENTER,
  WORLD_ZOOM,
  type CatalogueNavigation,
} from "../lib/use-catalogue-camera";
import { PriceMarkerOverlay } from "./price-marker-overlay";

// Changing the offset reopens vis.gl's InfoWindow and emits a close in between.
const INFO_WINDOW_OFFSET: [number, number] = [0, -32];

type Props = {
  maps: GoogleMaps;
  values: FilterValues;
  area: MapBounds | null;
  searchHref: string;
  listings: MapListing[];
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
  visible,
  navigation,
  highlighted,
  onHover,
  onFocus,
}: Omit<Props, "maps"> & { mapId: string | null }) {
  const status = useApiLoadingStatus();
  const map = useMap();
  const [selected, setSelected] = useState<string | null>(null);
  const endCameraGesture = useCatalogueCamera({
    map,
    visible,
    values,
    area,
    searchHref,
    listings,
    navigation,
  });

  if (
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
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
      defaultCenter={WORLD_CENTER}
      defaultZoom={WORLD_ZOOM}
      {...(mapId === null
        ? {}
        : { mapId, renderingType: RenderingType.RASTER })}
      gestureHandling="greedy"
      disableDefaultUI
      zoomControl
      clickableIcons={false}
      onClick={() => setSelected(null)}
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

  useEffect(() => {
    if (marker === null) return;

    const focus = () => onFocus(listing.id);

    const blur = () => onFocus(null);

    marker.addEventListener("focusin", focus);
    marker.addEventListener("focusout", blur);

    return () => {
      marker.removeEventListener("focusin", focus);
      marker.removeEventListener("focusout", blur);
    };
  }, [marker, listing.id, onFocus]);

  const label = (
    <span
      data-highlighted={highlighted ? "" : undefined}
      className="block rounded-full border bg-background px-2 py-1 text-xs font-semibold text-foreground shadow-sm transition-transform data-highlighted:scale-110 data-highlighted:bg-primary data-highlighted:text-primary-foreground"
    >
      {price}
    </span>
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
