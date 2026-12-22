"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { useCssVariable } from "@repo/ui/hooks/use-css-variable";
import { useResizeObserver } from "@repo/ui/hooks/use-resize-observer";
import { useStickyMarker } from "@repo/ui/hooks/use-sticky-marker";

/**
 * A bar that sticks under the header and publishes its height as
 * `--sticky-toolbar-height`. That lets `scroll-padding-top` account for wrapping filter
 * chips and error messages, and lets a column beside the list stick under the bar.
 *
 * `data-stuck` may restyle the bar but not resize it: if its size changed on sticking,
 * the content below would move, scroll anchoring would scroll the page back, the bar
 * would come unstuck and the two would flip each other on every frame.
 */
export const StickyToolbar = ({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) => {
  const markerRef = useStickyMarker();
  const setHeight = useCssVariable("--sticky-toolbar-height");
  // What the server's script measured stands in only until this toolbar writes its own
  // height, and must not outlive it on a page with no toolbar (`ToolbarHeightScript`).
  useLayoutEffect(
    () => () => {
      document.documentElement.style.removeProperty(
        "--sticky-toolbar-first-height",
      );
    },
    [],
  );
  const ref = useResizeObserver<HTMLDivElement>((element) => {
    setHeight(`${element.offsetHeight}px`);
  });

  return (
    <div ref={ref} data-sticky-toolbar className={className}>
      <span
        ref={markerRef}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 size-px"
      />
      {children}
    </div>
  );
};
