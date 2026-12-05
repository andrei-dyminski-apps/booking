"use client";

import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useEffect, useRef, useState } from "react";
import { GOOGLE_MAPS_LANGUAGE } from "#shared/config";

/** How long typing has to pause before the box asks — one request per word, not per letter. */
const DEBOUNCE_MS = 300;

/** Shorter than this, a search is mostly noise and still a billed request. */
export const PLACE_SEARCH_MIN_LENGTH = 3;

/**
 * Only addresses are suggested: a city, a region or a business picked here would fill the
 * boxes with no street and put the pin on its centre.
 */
const ADDRESS_TYPES = ["street_address", "premise", "subpremise", "route"];

/** A suggestion as the combobox lists it. */
export type PlaceSuggestion = {
  id: string;
  label: string;
  main: string;
  secondary: string | null;
  prediction: google.maps.places.PlacePrediction;
};

/** The answer to one search, tagged with what was searched so a stale one is never shown. */
export type PlaceSearch =
  | { term: string; status: "failed" }
  | { term: string; status: "done"; items: PlaceSuggestion[] };

/**
 * The suggestions of Google's Places API (New) for what is typed into the address box: one
 * request per pause, and the answer to a term the box no longer holds dropped — the call
 * takes no `AbortSignal`, so the one in flight is ignored rather than aborted.
 *
 * Every request of one search shares a session token until a place is picked
 * (`endSession`), so Google bills the keystrokes and the details as one session rather
 * than one request each.
 *
 * `regionCodes` narrows the suggestions to those countries — a booked listing's own.
 */
export function usePlaceSuggestions(regionCodes: readonly string[] | null) {
  const places = useMapsLibrary("places");
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState<PlaceSearch | null>(null);
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(
    null,
  );
  const regions = regionCodes?.join(",") ?? "";

  useEffect(() => {
    if (places === null || term.length < PLACE_SEARCH_MIN_LENGTH) return;

    let current = true;
    const timer = setTimeout(() => {
      tokenRef.current ??= new places.AutocompleteSessionToken();

      places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: term,
        sessionToken: tokenRef.current,
        language: GOOGLE_MAPS_LANGUAGE,
        includedPrimaryTypes: ADDRESS_TYPES,
        ...(regions === "" ? {} : { includedRegionCodes: regions.split(",") }),
      })
        .then(({ suggestions }) => {
          if (!current) return;

          setSearch({
            term,
            status: "done",
            items: suggestions.flatMap(({ placePrediction }) =>
              placePrediction === null
                ? []
                : [
                    {
                      id: placePrediction.placeId,
                      label: placePrediction.text.text,
                      main:
                        placePrediction.mainText?.text ??
                        placePrediction.text.text,
                      secondary: placePrediction.secondaryText?.text ?? null,
                      prediction: placePrediction,
                    },
                  ],
            ),
          });
        })
        .catch(() => {
          if (current) setSearch({ term, status: "failed" });
        });
    }, DEBOUNCE_MS);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [places, regions, term]);

  const current = search !== null && search.term === term ? search : null;

  /** A place was picked and its details asked for: the next keystroke starts a new session. */
  const endSession = () => {
    tokenRef.current = null;
  };

  return { ready: places !== null, term, setTerm, current, endSession };
}
