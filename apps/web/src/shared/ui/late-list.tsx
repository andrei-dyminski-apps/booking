"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  onLeaving,
  saveListEntry,
  VisitorActed,
} from "../lib/pagination/use-list-history";

/**
 * Goes around the `Suspense` boundary of a list that arrives after the page it is on. Such
 * a list restores the scroll position of the whole window (`useListHistory`) when the page
 * may already be in use, so what the visitor did in the meantime is watched from here,
 * which mounts with the page, and the list leaves the window where they have it.
 *
 * A visitor can also leave before the list is there to save their position, so it is saved
 * from here too. Only once they have acted: until then the window may stand short of the
 * position still to be restored, and the entry holds the better one.
 */
export const LateList = ({
  historyKey,
  children,
}: {
  /** The key the list inside gives `useListHistory`. */
  historyKey: string;
  children: ReactNode;
}) => {
  const acted = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    const onInput = () => {
      acted.current = true;
      controller.abort();
    };

    for (const type of ["pointerdown", "wheel", "keydown"]) {
      window.addEventListener(type, onInput, {
        capture: true,
        passive: true,
        signal: controller.signal,
      });
    }

    return () => controller.abort();
  }, []);

  useLayoutEffect(
    () =>
      onLeaving(() => {
        if (acted.current) saveListEntry(historyKey);
      }),
    [historyKey],
  );

  return <VisitorActed value={acted}>{children}</VisitorActed>;
};
