"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";

/**
 * The part of a skeleton that differs by a parameter of the address, such as the side of a
 * list: `cases` by its value, `children` for any other and for none. A `loading.tsx` is not
 * told the address, and this is what reads it in the browser and on the server alike.
 */
export const SkeletonByParam = ({
  name,
  cases,
  children,
}: {
  name: string;
  cases: Partial<Record<string, ReactNode>>;
  children: ReactNode;
}) => {
  const value = useSearchParams().get(name);

  return value !== null && Object.hasOwn(cases, value)
    ? cases[value]
    : children;
};
