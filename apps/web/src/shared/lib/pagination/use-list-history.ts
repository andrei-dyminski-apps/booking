"use client";

import { useEffectEvent, useLayoutEffect } from "react";
import { ROUTER_TRANSITION_START } from "#shared/config";

// Keep loaded private rows in this document. Browser history only records their key.
const snapshots = new Map<string, unknown>();
const MAX_SNAPSHOTS = 20;

function historyState(): Record<string, unknown> {
  const state: unknown = window.history.state;
  return typeof state === "object" && state !== null ? { ...state } : {};
}

function readEntry(key: string) {
  const entry = historyState().staydeskList;
  if (
    typeof entry === "object" &&
    entry !== null &&
    "key" in entry &&
    entry.key === key &&
    "id" in entry &&
    typeof entry.id === "string" &&
    "top" in entry &&
    typeof entry.top === "number" &&
    Number.isFinite(entry.top)
  ) {
    return { id: entry.id, top: entry.top };
  }
  return null;
}

export function useListHistory(
  key: string,
  payload?: unknown,
  restore?: (payload: unknown) => void,
): void {
  const currentPayload = useEffectEvent(() => payload);
  const restorePayload = useEffectEvent((value: unknown) => restore?.(value));

  useLayoutEffect(() => {
    const url = window.location.pathname + window.location.search;
    let scrollFrame = 0;
    const restoreFrame = window.requestAnimationFrame(() => {
      const entry = readEntry(key);
      if (entry === null) return;
      restorePayload(snapshots.get(entry.id));
      // Give a restored list its full height before restoring its scroll position.
      scrollFrame = window.requestAnimationFrame(() =>
        window.scrollTo({ top: entry.top, behavior: "instant" }),
      );
    });

    const save = () => {
      if (window.location.pathname + window.location.search !== url) return;
      try {
        const id = readEntry(key)?.id ?? window.crypto.randomUUID();
        const value = currentPayload();
        if (value !== undefined) {
          snapshots.delete(id);
          snapshots.set(id, value);
          if (snapshots.size > MAX_SNAPSHOTS) {
            const oldest = snapshots.keys().next().value;
            if (oldest !== undefined) snapshots.delete(oldest);
          }
        }
        window.history.replaceState(
          { ...historyState(), staydeskList: { id, key, top: window.scrollY } },
          "",
        );
      } catch {
        // History restoration is optional if the browser refuses to store the entry.
      }
    };

    const onNavigation = (
      event: WindowEventMap[typeof ROUTER_TRANSITION_START],
    ) => {
      if (event.detail.type === "push") save();
    };

    window.addEventListener(ROUTER_TRANSITION_START, onNavigation);
    window.addEventListener("pagehide", save);
    return () => {
      window.cancelAnimationFrame(restoreFrame);
      window.cancelAnimationFrame(scrollFrame);
      window.removeEventListener(ROUTER_TRANSITION_START, onNavigation);
      window.removeEventListener("pagehide", save);
    };
  }, [key]);
}
