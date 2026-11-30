"use client";

import { SearchIcon } from "lucide-react";
import { CATALOGUE_FILTERS_ID, ROUTES } from "#shared/config";
import { ButtonLink } from "#shared/ui";

/**
 * The header's way into a search: the catalogue with its filters already open. The
 * catalogue is offered to everybody, signed in or not: the three reading routes behind it
 * are `@Public()` for the same reason — a catalogue nobody may see before signing up is
 * not a catalogue.
 *
 * From another page the fragment carries the request, and `FiltersDialog` consumes it once
 * mounted. On the catalogue itself a soft navigation to the same path would only scroll,
 * so the link asks the dialog directly with a window event of the same name; nobody
 * answers while the page is still its loading skeleton, and the fragment is left for the
 * dialog to find instead.
 */
export const FindStayLink = () => (
  <ButtonLink
    href={`${ROUTES.catalogue}#${CATALOGUE_FILTERS_ID}`}
    variant="ghost"
    size="sm"
    onNavigate={(event) => {
      if (window.location.pathname !== ROUTES.catalogue) return;

      event.preventDefault();

      const handled = !window.dispatchEvent(
        new Event(CATALOGUE_FILTERS_ID, { cancelable: true }),
      );

      // The URL can reach the catalogue while its loading skeleton is still on screen.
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
