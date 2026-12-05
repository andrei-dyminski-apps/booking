"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@repo/ui/components/combobox";
import { Field, FieldError } from "@repo/ui/components/field";
import { fieldMessages } from "#shared/lib";
import { HintLabel, hintOf } from "#shared/ui";
import { placeAddress, type PlaceAddress } from "../lib/place-address";
import {
  PLACE_SEARCH_MIN_LENGTH,
  usePlaceSuggestions,
  type PlaceSearch,
  type PlaceSuggestion,
} from "./use-place-suggestions";

/**
 * The box that completes the check-in address as the host types it, from Google's Places
 * API (New) — built like `LookupField`: a Base UI combobox, the suggestions asked for once
 * typing pauses. Picking one reads the place's address and location and hands them to
 * `onPick`, which fills the boxes below; the host can still edit every one of them.
 *
 * It is not a field of the form: what it holds is a search, and the address is what the
 * boxes it fills hold. It sits inside the `APIProvider` of `AddressFields`.
 */
export const AddressAutocomplete = ({
  regionCodes,
  disabled,
  errors,
  onPick,
  onReading,
  inputRef,
}: {
  /** The countries the suggestions come from, or `null` for anywhere. */
  regionCodes: readonly string[] | null;
  disabled: boolean;
  /** What the contract said of the coordinates — no pin is the address not looked up yet. */
  errors: string[] | undefined;
  onPick: (address: PlaceAddress) => void;
  /** Whether a picked place is being read — the form holds its submit meanwhile. */
  onReading?: (reading: boolean) => void;
  /** Where the form puts the focus when it refuses the coordinates. */
  inputRef?: Ref<HTMLInputElement>;
}) => {
  const id = useId();
  const hint = hintOf(
    id,
    "Pick the address from the suggestions to place the pin, then check the boxes below.",
  );
  const [inputValue, setInputValue] = useState("");
  const [selected, setSelected] = useState<PlaceSuggestion | null>(null);
  const [reading, setReading] = useState<
    "idle" | "pending" | "failed" | "no-street"
  >("idle");
  const { ready, term, setTerm, current, endSession } =
    usePlaceSuggestions(regionCodes);
  /**
   * Counts the picks, so the details of one overtaken by a later pick — or answering after
   * the box is gone — are dropped rather than filling the boxes with the wrong place.
   */
  const pickRef = useRef(0);

  useEffect(
    () => () => {
      pickRef.current += 1;
    },
    [],
  );

  const read = (next: typeof reading) => {
    setReading(next);
    onReading?.(next === "pending");
  };

  // A box taken away mid-read — the typed coordinates chosen, a save started — holds
  // nothing back any more.
  useEffect(() => () => onReading?.(false), [onReading]);

  const pick = (suggestion: PlaceSuggestion | null) => {
    setSelected(suggestion);
    const thisPick = ++pickRef.current;
    if (suggestion === null) {
      read("idle");
      return;
    }

    read("pending");
    // Asking for the details ends the session the suggestions were billed under.
    endSession();
    const place = suggestion.prediction.toPlace();

    place
      .fetchFields({ fields: ["addressComponents", "location"] })
      .then(() => {
        if (thisPick !== pickRef.current) return;

        const address = placeAddress(
          place.addressComponents ?? [],
          place.location?.toJSON() ?? null,
        );

        if (address === null) {
          read("failed");
          return;
        }

        // A place with no street would empty the street box and pin a whole area.
        if (address.addressLine1 === "") {
          read("no-street");
          return;
        }

        read("idle");
        onPick(address);
      })
      .catch(() => {
        if (thisPick === pickRef.current) read("failed");
      });
  };

  const errorMessages =
    reading === "failed"
      ? ["The address could not be read — pick it again"]
      : reading === "no-street"
        ? ["Google knows no street for this place — pick a street address"]
        : errors;
  const errorId = errorMessages === undefined ? undefined : `${id}-error`;

  return (
    <Field data-invalid={errorMessages !== undefined}>
      <HintLabel htmlFor={id} label="Find the address" hint={hint} />

      <Combobox
        items={current?.status === "done" ? current.items : []}
        value={selected}
        onValueChange={pick}
        inputValue={inputValue}
        onInputValueChange={(next, { reason }) => {
          setInputValue(next);
          if (reason === "input-change" || next === "") setTerm(next.trim());
        }}
        itemToStringLabel={(suggestion: PlaceSuggestion) => suggestion.label}
        isItemEqualToValue={(item: PlaceSuggestion, other: PlaceSuggestion) =>
          item.id === other.id
        }
        filter={null}
        disabled={disabled || !ready}
      >
        <ComboboxInput
          ref={inputRef}
          id={id}
          className="w-full"
          placeholder="Start typing the street and number"
          showTrigger={false}
          // The property's address, not the host's: a browser reading the label would
          // otherwise offer their own.
          autoComplete="off"
          aria-invalid={errorMessages !== undefined}
          aria-describedby={
            [hint?.id, errorId].filter(Boolean).join(" ") || undefined
          }
        />
        <ComboboxContent>
          <div
            role="status"
            className="px-2 py-1.5 text-sm text-muted-foreground empty:hidden"
          >
            {statusOf(term, current)}
          </div>
          <ComboboxList>
            {(suggestion: PlaceSuggestion) => (
              <ComboboxItem key={suggestion.id} value={suggestion}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{suggestion.main}</span>
                  {suggestion.secondary !== null && (
                    <span className="truncate text-xs text-muted-foreground">
                      {suggestion.secondary}
                    </span>
                  )}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>

      {reading === "pending" && (
        <p role="status" className="text-sm text-muted-foreground">
          Reading the address…
        </p>
      )}

      <FieldError id={errorId} errors={fieldMessages(errorMessages)} />
    </Field>
  );
};

/** What the popup says above its list, or nothing when the list speaks for itself. */
function statusOf(term: string, current: PlaceSearch | null): string | null {
  if (term === "") return null;

  if (term.length < PLACE_SEARCH_MIN_LENGTH) {
    return `Type at least ${PLACE_SEARCH_MIN_LENGTH} characters of the address`;
  }

  if (current === null) return "Searching…";

  if (current.status === "failed")
    return "The search did not answer — try again";

  return current.items.length === 0 ? `No address matches “${term}”` : null;
}
