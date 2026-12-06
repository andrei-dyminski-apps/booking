"use client";

import { useEffect, useEffectEvent } from "react";

export function useEventListener(
  type: string | undefined,
  listener: (event: Event) => void,
  target: EventTarget | "window" | "document" | null = "window",
  signal?: AbortSignal,
): void {
  const onEvent = useEffectEvent(listener);

  useEffect(() => {
    if (type === undefined) return;

    const element =
      target === "window" ? window : target === "document" ? document : target;
    if (element === null) return;

    const handle = (event: Event) => onEvent(event);

    element.addEventListener(type, handle, { signal });
    return () => element.removeEventListener(type, handle);
  }, [type, target, signal]);
}
