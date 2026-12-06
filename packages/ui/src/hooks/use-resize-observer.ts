"use client";

import { useEffect, useEffectEvent, useState, type RefCallback } from "react";

export function useResizeObserver<ElementType extends Element>(
  callback: (element: ElementType) => void,
): RefCallback<ElementType> {
  const [element, setElement] = useState<ElementType | null>(null);
  const onResize = useEffectEvent(callback);

  useEffect(() => {
    if (element === null || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => onResize(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return setElement;
}
