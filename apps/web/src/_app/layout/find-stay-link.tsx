"use client";

import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { CATALOGUE_FILTERS_ID, ROUTES } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import { useNavigation } from "./use-navigation";

/**
 * The header's way into a search: the catalogue with its filters already open. The
 * catalogue is offered to everybody, signed in or not: the three reading routes behind it
 * are `@Public()` for the same reason — a catalogue nobody may see before signing up is
 * not a catalogue.
 *
 * From another page the fragment carries the request, and `FiltersDialog` consumes it once
 * mounted. On the catalogue itself a soft navigation to the same path would only scroll,
 * so the link asks the dialog directly with a window event of the same name; nobody
 * answers before the dialog has mounted, and the fragment is left for it to find instead.
 *
 * The address stays the catalogue's while a stay pressed there is still on its way, and
 * that page would take the dialog down with the catalogue. So a navigation leaving for
 * another page is replaced with one to the search already on the screen.
 */
export const FindStayLink = () => {
  const router = useRouter();
  const { pending, target } = useNavigation();

  const isLeaving = () =>
    pending &&
    target.current !== null &&
    new URL(target.current, window.location.href).pathname !== ROUTES.catalogue;

  return (
    <ButtonLink
      href={`${ROUTES.catalogue}#${CATALOGUE_FILTERS_ID}`}
      variant="ghost"
      size="sm"
      onNavigate={(event) => {
        if (window.location.pathname !== ROUTES.catalogue) return;

        event.preventDefault();

        if (isLeaving()) {
          const { pathname, search } = window.location;
          router.replace(pathname + search, { scroll: false });
        }

        const handled = !window.dispatchEvent(
          new Event(CATALOGUE_FILTERS_ID, { cancelable: true }),
        );

        // The link can be pressed before the catalogue's dialog has mounted.
        if (!handled) {
          const { pathname, search } = window.location;
          window.history.replaceState(
            null,
            "",
            `${pathname}${search}#${CATALOGUE_FILTERS_ID}`,
          );
        }
      }}
    >
      <SearchIcon />
      <span className="sr-only sm:not-sr-only">Find a stay</span>
    </ButtonLink>
  );
};
