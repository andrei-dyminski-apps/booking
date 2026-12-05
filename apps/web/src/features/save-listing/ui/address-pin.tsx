"use client";

import {
  AdvancedMarker,
  Map,
  Marker,
  RenderingType,
  useMap,
} from "@vis.gl/react-google-maps";
import { useEffect, useEffectEvent } from "react";

type Point = { lat: number; lng: number };

/** Close enough to tell one door of a street from the next. */
const PIN_ZOOM = 17;

/**
 * The exact point of the check-in address on a small map: a marker at the place picked
 * from the suggestions, which the host drags onto the door — `onMove` writes where it was
 * dropped into the coordinates. Read-only, the marker stays put.
 *
 * With a Map ID the marker is an `AdvancedMarker`, which a keyboard can move too; the map
 * stays raster, the kind the CSP was checked against (`apps/web/CLAUDE.md`). Without one it
 * is the classic `Marker`, the only draggable marker a map without an ID can draw.
 */
export const AddressPin = ({
  position,
  focus,
  mapId,
  draggable,
  onMove,
}: {
  position: Point;
  /** Changes when the point moved for a reason other than a drag, and the map follows it. */
  focus: number;
  mapId: string | null;
  draggable: boolean;
  onMove: (point: Point) => void;
}) => {
  const moved = (event: google.maps.MapMouseEvent) => {
    const point = event.latLng?.toJSON();
    if (point !== undefined) onMove(point);
  };

  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border">
      <Map
        className="size-full"
        defaultCenter={position}
        defaultZoom={PIN_ZOOM}
        {...(mapId === null
          ? {}
          : { mapId, renderingType: RenderingType.RASTER })}
        gestureHandling="cooperative"
        disableDefaultUI
        zoomControl
        clickableIcons={false}
      >
        <FollowPoint position={position} focus={focus} />
        {mapId === null ? (
          <Marker
            position={position}
            draggable={draggable}
            onDragEnd={moved}
            title="Check-in address"
          />
        ) : (
          <AdvancedMarker
            position={position}
            draggable={draggable}
            onDragEnd={moved}
            title="Check-in address"
          />
        )}
      </Map>
    </div>
  );
};

/** Pans to the point whenever `focus` changes — a new place picked, not a drag. */
const FollowPoint = ({
  position,
  focus,
}: {
  position: Point;
  focus: number;
}) => {
  const map = useMap();
  // The point is read at the moment `focus` changes; a drag moves it without panning.
  const pan = useEffectEvent(() => map?.panTo(position));

  useEffect(() => {
    pan();
  }, [map, focus]);

  return null;
};
