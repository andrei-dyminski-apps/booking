"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMap, useMapsLibrary } from "@vis.gl/react-google-maps";

/** Place the price button on the map when Advanced Markers are unavailable without a Map ID. */
export const PriceMarkerOverlay = ({
  position: { lat, lng },
  highlighted,
  children,
}: {
  position: google.maps.LatLngLiteral;
  highlighted: boolean;
  children: ReactNode;
}) => {
  const map = useMap();
  const maps = useMapsLibrary("maps");
  // The catalogue map is loaded without server rendering.
  const [element] = useState(() => {
    const container = document.createElement("div");
    container.className = "absolute -translate-x-1/2 -translate-y-full";
    return container;
  });
  const position = useRef({ lat, lng });
  const overlay = useRef<google.maps.OverlayView | null>(null);

  // One overlay per map, so the element's hit guard is attached once rather than on
  // every move of the point.
  useEffect(() => {
    if (map === null || maps === null) return;

    const view = new maps.OverlayView();
    maps.OverlayView.preventMapHitsFrom(element);
    view.onAdd = () => {
      view.getPanes()?.overlayMouseTarget.append(element);
    };
    view.draw = () => {
      const projection = view.getProjection();
      const pixel = projection.fromLatLngToDivPixel(position.current);
      const center = projection.fromLatLngToDivPixel(map.getCenter() ?? null);

      element.toggleAttribute("hidden", pixel === null);
      if (pixel === null) return;

      // The divs of the panes hold one copy of the world, which a view across the
      // antimeridian leaves: the copy of the point nearest the centre is the one in view.
      const world = projection.getWorldWidth();
      let x = pixel.x;
      if (center !== null && world > 0) {
        x -= Math.round((x - center.x) / world) * world;
      }

      element.style.setProperty("left", `${x}px`);
      element.style.setProperty("top", `${pixel.y}px`);
    };
    view.onRemove = () => element.remove();
    view.setMap(map);
    overlay.current = view;

    return () => {
      overlay.current = null;
      view.setMap(null);
    };
  }, [map, maps, element]);

  useEffect(() => {
    position.current = { lat, lng };
    // Before `onAdd` the overlay has no projection to draw with; it draws itself then.
    const view = overlay.current;
    if (view?.getPanes()) view.draw();
  }, [lat, lng]);

  useEffect(() => {
    element.style.setProperty("z-index", highlighted ? "2" : "1");
  }, [element, highlighted]);

  return createPortal(children, element);
};
