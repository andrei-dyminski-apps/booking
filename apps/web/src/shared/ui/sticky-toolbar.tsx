"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useResizeObserver } from "@reactuses/core/useResizeObserver";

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
  const ref = useRef<HTMLDivElement>(null);

  useResizeObserver(ref, () => {
    const element = ref.current;
    if (element === null) return;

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

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
};
