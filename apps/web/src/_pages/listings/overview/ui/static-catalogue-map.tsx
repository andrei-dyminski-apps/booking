"use client";

import { type CSSProperties, use, useEffect, useRef, useState } from "react";
import { cn } from "@repo/ui/lib/utils";
import { formatMoney } from "#shared/lib";
import { crowdedPrices } from "../lib/crowded-prices";
import {
  offsetFromCenter,
  STATIC_MAP_PIXELS,
  STATIC_TILE_OVERLAP,
  type MapCamera,
} from "../lib/map-camera";
import type { MapListing } from "../lib/map-listing";
import type { StaticMap } from "../lib/static-map-url";
import { CatalogueHighlight } from "./catalogue-highlight";
import { PriceLabel } from "./price-label";

/**
 * The screens the static map is drawn on: wide ones (`lg`) whose map the picture covers.
 * The picture is 1280 CSS pixels a side and the retina mosaic 1248 tall
 * (`STATIC_MAP_PIXELS`, less `STATIC_TILE_OVERLAP`), and the API draws no larger. The map
 * is half, from `2xl`, of what the window leaves beside the sidebar (`w-64` and its
 * border, 257), the content frame's padding (`sm:px-6`, 48) and the grid's gap
 * (`gap-x-5`, 20): 2560 + 325 = 2885. Below `2xl` it is two thirds, and narrower than the
 * picture on any such window. Its height is the window's less the header
 * (`--app-header-height`, 57), two margins of 1rem (32) and the toolbar, which is left out
 * so the bound errs on the side of the live map: 1248 + 89 = 1337. A larger window loads
 * the live map at once, as without a signing secret — a picture smaller than its map would
 * stand in grey bands. The frame's class below spells the same query.
 */
export const STATIC_MAP_MEDIA =
  "(min-width: 64rem) and (max-width: 2885px) and (max-height: 1337px)";

/**
 * The map of a wide screen before the live one: Google's static picture at the server's
 * camera, and over it the prices as this page's own buttons, placed by the projection the
 * live map uses. They are in the server's HTML, light up with the rows and can be
 * pressed with none of Google's script loaded. A phone or a very large window never asks
 * for the picture — its only sources are for `STATIC_MAP_MEDIA` — and is hidden from it
 * anyway: a phone's map waits behind "Map", and a large window's is live from the start.
 *
 * Which of the two sets of pictures a screen asks for is its density's to say: a retina
 * screen the four tiles, drawn at its own two pixels to each CSS pixel, any other the one
 * picture, which would only be scaled down there. Each set is all `<source>`, so a screen
 * fetches one set and nothing of the other.
 */
export const StaticCatalogueMap = ({
  urls,
  camera,
  listings,
  picked,
  onFailed,
  onPick,
}: {
  urls: StaticMap;
  camera: MapCamera;
  listings: MapListing[];
  picked: string | null;
  onFailed: () => void;
  onPick: (id: string) => void;
}) => {
  const { highlighted, hover, focus } = use(CatalogueHighlight);
  const frame = useRef<HTMLDivElement>(null);
  // The server cannot know the map's size, so its HTML culls by the picture alone; once
  // measured, a price outside the frame is dropped rather than left focusable unseen.
  const [view, setView] = useState<{ width: number; height: number } | null>(
    null,
  );
  useEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined)
        setView({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const halfWidth =
    Math.min(view?.width ?? STATIC_MAP_PIXELS, STATIC_MAP_PIXELS) / 2;
  const halfHeight =
    Math.min(view?.height ?? STATIC_MAP_PIXELS, STATIC_MAP_PIXELS) / 2;

  const prices = listings.flatMap((listing) => {
    const { x, y } = offsetFromCenter(
      { lat: listing.location.latitude, lng: listing.location.longitude },
      camera,
    );
    if (Math.abs(x) > halfWidth || Math.abs(y) > halfHeight) return [];

    const { id, title } = listing;
    return [
      { id, title, price: formatMoney(listing.pricePerNightCents), x, y },
    ];
  });
  const crowded = crowdedPrices(prices);

  return (
    <div
      ref={frame}
      className="absolute inset-0 z-10 hidden overflow-hidden bg-muted [@media(min-width:64rem)_and_(max-width:2885px)_and_(max-height:1337px)]:block"
    >
      <MapImage
        src={urls.picture}
        media={`${STATIC_MAP_MEDIA} and ${BELOW_RETINA}`}
        side={STATIC_MAP_PIXELS}
        // The set a screen does not ask for is hidden too: an `<img>` no source matched
        // still draws a broken image's icon and edges where it stands.
        className="absolute top-1/2 left-1/2 -translate-1/2 [@media(min-resolution:2dppx)]:hidden"
        onFailed={onFailed}
      />
      {/* Later tiles paint over earlier ones: the lower row hides the upper's notice. */}
      <div
        className="absolute top-1/2 left-1/2 hidden -translate-1/2 [@media(min-resolution:2dppx)]:block"
        style={{
          width: STATIC_MAP_PIXELS,
          height: STATIC_MAP_PIXELS - STATIC_TILE_OVERLAP,
        }}
      >
        {urls.tiles.map((tile, index) => (
          <MapImage
            key={tile}
            src={tile}
            media={`${STATIC_MAP_MEDIA} and ${RETINA}`}
            side={TILE_SIDE}
            className="absolute"
            style={{
              left: (index % 2) * TILE_SIDE,
              top: Math.floor(index / 2) * (TILE_SIDE - STATIC_TILE_OVERLAP),
            }}
            onFailed={onFailed}
          />
        ))}
      </div>

      {prices.map(({ id, title, price, x, y }) => {
        const lit = highlighted.includes(id) || id === picked;
        const covered = crowded.has(id);

        return (
          <button
            key={id}
            type="button"
            aria-label={`${title}, ${price} a night`}
            data-static-listing={id}
            // Too little of it shows to be a target of its own, so it goes under its
            // neighbour and out of the tab order. The listing's row is the same way in,
            // and the live map, which any price's focus loads, has every marker.
            tabIndex={covered ? -1 : undefined}
            className="absolute -translate-x-1/2 -translate-y-full cursor-pointer rounded-full"
            // Whole pixels: the browser rounds a fractional length in a parsed style
            // attribute, so the server's HTML would no longer match the client's props.
            style={{
              left: `calc(50% + ${String(Math.round(x))}px)`,
              top: `calc(50% + ${String(Math.round(y))}px)`,
              zIndex: lit ? 2 : covered ? 0 : 1,
            }}
            onClick={() => onPick(id)}
            onPointerEnter={() => hover(id)}
            onPointerLeave={() => hover(null)}
            onFocus={() => focus(id)}
            onBlur={() => focus(null)}
          >
            <PriceLabel price={price} highlighted={lit} id={id} />
          </button>
        );
      })}
    </div>
  );
};

const RETINA = "(min-resolution: 2dppx)";
const TILE_SIDE = STATIC_MAP_PIXELS / 2;
const BELOW_RETINA = "(resolution < 2dppx)";

/**
 * One picture of the static map, asked for only where `media` matches. It has no `src`:
 * a screen no `<source>` matches asks for nothing.
 */
const MapImage = ({
  src,
  media,
  side,
  className,
  style,
  onFailed,
}: {
  src: string;
  media: string;
  side: number;
  className: string;
  style?: CSSProperties;
  onFailed: () => void;
}) => (
  <picture>
    <source media={media} srcSet={src} />
    <img
      alt=""
      width={side}
      height={side}
      fetchPriority="high"
      className={cn("max-w-none", className)}
      style={style}
      // An img in a picture with no matching source fires `error` too, having asked for
      // nothing: the set meant for the other pixel density is not a failed map.
      onError={(event) => {
        if (event.currentTarget.currentSrc !== "") onFailed();
      }}
      // A picture that failed before hydration fired its error with nobody listening.
      ref={(image) => {
        if (
          image?.complete === true &&
          image.currentSrc !== "" &&
          image.naturalWidth === 0
        )
          onFailed();
      }}
    />
  </picture>
);
