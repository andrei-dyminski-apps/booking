"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefCallback,
} from "react";

export function useIntersectionObserver(
  callback: IntersectionObserverCallback,
  { root, rootMargin, scrollMargin, threshold }: IntersectionObserverInit = {},
): { ref: RefCallback<Element>; stop: () => void } {
  const [element, setElement] = useState<Element | null>(null);
  const onIntersection = useEffectEvent(callback);
  const current = useRef<IntersectionObserver | null>(null);
  // An inline threshold array should only restart observation when its values change.
  const thresholdKey = Array.isArray(threshold)
    ? threshold.join(",")
    : threshold;

  const stop = useCallback(() => {
    current.current?.disconnect();
    current.current = null;
  }, []);

  useEffect(() => {
    if (element === null || typeof IntersectionObserver === "undefined") return;

    const thresholds =
      typeof thresholdKey === "string"
        ? thresholdKey.split(",").map(Number)
        : thresholdKey;
    const observer = new IntersectionObserver(
      (entries, observer) => {
        if (observer === current.current) onIntersection(entries, observer);
      },
      { root, rootMargin, scrollMargin, threshold: thresholds },
    );
    current.current = observer;
    observer.observe(element);

    return stop;
  }, [element, root, rootMargin, scrollMargin, thresholdKey, stop]);

  return { ref: setElement, stop };
}
