"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Returns a setter for a custom property on the document element. The property gets
 * back its previous value on unmount, or is removed if it had none.
 */
export function useCssVariable(name: `--${string}`): (value: string) => void {
  const write = useRef<((value: string) => void) | null>(null);

  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const previousValue = style.getPropertyValue(name);
    const previousPriority = style.getPropertyPriority(name);
    let didWrite = false;

    write.current = (value) => {
      style.setProperty(name, value);
      didWrite = true;
    };

    return () => {
      write.current = null;
      if (didWrite) style.setProperty(name, previousValue, previousPriority);
    };
  }, [name]);

  return useCallback((value: string) => write.current?.(value), []);
}
