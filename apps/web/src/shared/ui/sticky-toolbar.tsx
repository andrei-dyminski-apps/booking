"use client";

import { useEffect, useRef, type ReactNode } from "react";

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

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;

    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty(HEIGHT_PROPERTY, `${element.offsetHeight}px`);
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      root.style.removeProperty(HEIGHT_PROPERTY);
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
};
