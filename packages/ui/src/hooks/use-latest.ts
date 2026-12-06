"use client";

import { useLayoutEffect, useRef } from "react";

export function useLatest<Value>(value: Value) {
  const latest = useRef(value);

  useLayoutEffect(() => {
    latest.current = value;
  }, [value]);

  return latest;
}
