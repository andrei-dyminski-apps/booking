"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useResizeObserver } from "@repo/ui/hooks/use-resize-observer";

const HEIGHT_PROPERTY = "--sticky-toolbar-height";

/**
 * A bar that sticks under the header and tells the document how tall it is, so the page's
 * `scroll-padding-top` keeps a focused or linked element from scrolling in under it. Its
 * height is not fixed: the chips wrap onto a line of their own and refusals add more.
 */
export const StickyToolbar = ({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) => {
  const markerRef = useRef<HTMLSpanElement>(null);
  const ref = useResizeObserver<HTMLDivElement>((element) => {
    document.documentElement.style.setProperty(
      HEIGHT_PROPERTY,
      `${element.offsetHeight}px`,
    );
  });

  useEffect(() => {
    return () => {
      document.documentElement.style.removeProperty(HEIGHT_PROPERTY);
    };
  }, []);

  useEffect(() => {
    const marker = markerRef.current;
    const toolbar = marker?.parentElement;
    if (!marker || !toolbar) return;

    let observer: IntersectionObserver | undefined;

    const observe = () => {
      observer?.disconnect();
      const top = Number.parseFloat(getComputedStyle(toolbar).top);
      // Observe a narrow strip at the sticky inset so leaving either edge clears the border.
      const rootTop = Math.floor(top) - 1;
      const rootBottom = Math.ceil(top) + 2;
      observer = new IntersectionObserver(
        ([entry]) =>
          toolbar.toggleAttribute("data-stuck", entry?.intersectionRatio === 1),
        {
          rootMargin: `${-rootTop}px 0px ${rootBottom - document.documentElement.clientHeight}px`,
          threshold: 1,
        },
      );
      observer.observe(marker);
    };

    observe();
    window.addEventListener("resize", observe);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", observe);
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      <span
        ref={markerRef}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 size-px"
      />
      {children}
    </div>
  );
};
