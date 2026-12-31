"use client";

import {
  createContext,
  useContext,
  useEffectEvent,
  useLayoutEffect,
  type RefObject,
} from "react";
import { ROUTER_TRANSITION_START } from "#shared/config";

// Keep loaded private rows in this document. Browser history only records their key.
const snapshots = new Map<string, unknown>();
const MAX_SNAPSHOTS = 20;

/** Whether the visitor has used the page a list arrived late on: see `LateList`. */
export const VisitorActed = createContext<RefObject<boolean> | null>(null);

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

/** Writes the window's position, and the rows loaded so far, into the history entry. */
export function saveListEntry(key: string, payload?: unknown): void {
  try {
    const id = readEntry(key)?.id ?? window.crypto.randomUUID();
    if (payload !== undefined) {
      snapshots.delete(id);
      snapshots.set(id, payload);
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
}

/** Calls `save` when the visitor leaves the address that is open now. */
export function onLeaving(save: () => void): () => void {
  const url = window.location.pathname + window.location.search;

  const leave = () => {
    if (window.location.pathname + window.location.search === url) save();
  };

  const onNavigation = (
    event: WindowEventMap[typeof ROUTER_TRANSITION_START],
  ) => {
    if (event.detail.type === "push") leave();
  };

  window.addEventListener(ROUTER_TRANSITION_START, onNavigation);
  window.addEventListener("pagehide", leave);
  return () => {
    window.removeEventListener(ROUTER_TRANSITION_START, onNavigation);
    window.removeEventListener("pagehide", leave);
  };
}

export function useListHistory(
  key: string,
  payload?: unknown,
  restore?: (payload: unknown) => void,
): void {
  const acted = useContext(VisitorActed);
  const currentPayload = useEffectEvent(() => payload);
  const restorePayload = useEffectEvent((value: unknown) => restore?.(value));

  useLayoutEffect(() => {
    let scrollFrame = 0;
    const restoreFrame = window.requestAnimationFrame(() => {
      const entry = readEntry(key);
      if (entry === null) return;
      restorePayload(snapshots.get(entry.id));
      // Give a restored list its full height before restoring its scroll position.
      scrollFrame = window.requestAnimationFrame(() => {
        if (acted?.current) return;
        window.scrollTo({ top: entry.top, behavior: "instant" });
      });
    });

    const stopSaving = onLeaving(() => saveListEntry(key, currentPayload()));
    return () => {
      window.cancelAnimationFrame(restoreFrame);
      window.cancelAnimationFrame(scrollFrame);
      stopSaving();
    };
  }, [key, acted]);
}
