"use client";

import { useNavigation } from "./use-navigation";

/**
 * The wait of a navigation, the same for every page: a thin bar across the top of the
 * window, drawn for as long as the router's transition is pending (`useNavigation`).
 *
 * It starts after a moment, so an answer that comes at once shows none of it, and takes no
 * room, so nothing moves under it.
 */
export const NavigationBar = () => {
  const { pending } = useNavigation();

  return (
    pending && (
      <div
        aria-hidden
        data-slot="navigation-bar"
        className="pointer-events-none fixed inset-x-0 top-0 z-60 h-0.5 animate-in bg-primary delay-150 duration-3000 ease-out fill-mode-both slide-in-from-left-full motion-reduce:duration-0"
      />
    )
  );
};
