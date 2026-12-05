"use client";

import { useRouter } from "next/navigation";
import { createContext, use } from "react";

/** A list can coordinate form and sort navigations with its other search controls. */
export const SearchNavigation = createContext<((href: string) => void) | null>(
  null,
);

export function useSearchNavigation(): (href: string) => void {
  const router = useRouter();
  return use(SearchNavigation) ?? ((href) => router.push(href));
}
