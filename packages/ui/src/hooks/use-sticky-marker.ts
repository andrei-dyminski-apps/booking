"use client";

import { useEffect, useState, type RefCallback } from "react";

/**
 * Attach to a 1px marker positioned at the top inside a top-sticky element.
 * The marker's parent gets `data-stuck` when it reaches the sticky inset.
 */
export function useStickyMarker(): RefCallback<HTMLSpanElement> {
  const [marker, setMarker] = useState<HTMLSpanElement | null>(null);

  useEffect(() => {
    const sticky = marker?.parentElement;
    const view = marker?.ownerDocument.defaultView;
    if (
      !marker ||
      !sticky ||
      !view ||
      typeof IntersectionObserver === "undefined"
    )
      return;

    let observer: IntersectionObserver | undefined;

    const observe = () => {
      observer?.disconnect();
      observer = undefined;

      const style = view.getComputedStyle(sticky);
      const top = Number.parseFloat(style.top);
      if (style.position !== "sticky" || !Number.isFinite(top)) {
        sticky.removeAttribute("data-stuck");
        return;
      }

      // Observe a narrow strip at the inset so leaving either edge clears the attribute.
      const markerTop = top + sticky.clientTop;
      const rootTop = Math.floor(markerTop) - 1;
      const rootBottom = Math.ceil(markerTop) + 2;
      const viewportHeight = marker.ownerDocument.documentElement.clientHeight;
      const nextObserver = new IntersectionObserver(
        ([entry]) => {
          if (observer === nextObserver) {
            sticky.toggleAttribute(
              "data-stuck",
              entry?.intersectionRatio === 1,
            );
          }
        },
        {
          rootMargin: `${-rootTop}px 0px ${rootBottom - viewportHeight}px`,
          threshold: 1,
        },
      );
      observer = nextObserver;
      observer.observe(marker);
    };

    observe();
    view.addEventListener("resize", observe);

    return () => {
      view.removeEventListener("resize", observe);
      observer?.disconnect();
      observer = undefined;
      sticky.removeAttribute("data-stuck");
    };
  }, [marker]);

  return setMarker;
}
