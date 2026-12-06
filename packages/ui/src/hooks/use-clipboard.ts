"use client";

import { useEffect, useState } from "react";

export function useClipboard(resetAfter: number) {
  const [result, setResult] = useState<{ value: string } | null>(null);

  useEffect(() => {
    if (result === null) return;

    const timeout = window.setTimeout(() => setResult(null), resetAfter);
    return () => window.clearTimeout(timeout);
  }, [result, resetAfter]);

  async function copyText(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setResult({ value });
    } catch (error) {
      setResult(null);
      throw error;
    }
  }

  return { copiedValue: result?.value, copyText };
}
