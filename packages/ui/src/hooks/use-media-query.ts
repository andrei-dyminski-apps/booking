"use client";

import { useMemo, useSyncExternalStore } from "react";

const getServerSnapshot = () => false;

export function useMediaQuery(query: string): boolean {
  const { getSnapshot, subscribe } = useMemo(() => {
    let list: MediaQueryList | undefined;

    const getList = () => (list ??= window.matchMedia(query));

    return {
      getSnapshot: () => getList().matches,
      subscribe(onChange: () => void) {
        const media = getList();
        media.addEventListener("change", onChange);
        return () => media.removeEventListener("change", onChange);
      },
    };
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
