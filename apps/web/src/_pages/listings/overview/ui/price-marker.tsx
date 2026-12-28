"use client";

import { useEventListener } from "@repo/ui/hooks/use-event-listener";
import {
  AdvancedMarker,
  useAdvancedMarkerRef,
} from "@vis.gl/react-google-maps";
import { formatMoney } from "#shared/lib";
import type { MapListing } from "../lib/map-listing";
import { PriceLabel } from "./price-label";
import { PriceMarkerOverlay } from "./price-marker-overlay";

export const PriceMarker = ({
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
