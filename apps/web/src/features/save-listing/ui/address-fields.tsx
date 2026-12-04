"use client";

import { lazy, Suspense, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Skeleton } from "@repo/ui/components/skeleton";
import type { GoogleMaps } from "#shared/config";
import { sameCity, type PlaceAddress } from "../lib/place-address";
import type {
  AddressFormOutput,
  AddressFormValues,
} from "../model/listing-form-schema";
import { AddressBoxes } from "./address-boxes";
import type { MappedAddressFieldsProps } from "./mapped-address-fields";

/** A chunk that could not be fetched (the network, a deploy since) leaves typed coordinates. */
const TypedAddressFields = ({
  pending,
  readOnly,
}: MappedAddressFieldsProps) => (
  <AddressBoxes pending={pending} readOnly={readOnly} />
);

// The maps library is loaded only by a form that draws a map: with no key the form's chunk
// carries none of it, as the listing page's area map does not either.
const MappedAddressFields = lazy(() =>
  import("./mapped-address-fields").then(
    (module) => ({ default: module.MappedAddressFields }),
    () => ({ default: TypedAddressFields }),
  ),
);

/**
 * The outline of the mapped form while its chunk loads — the search, the map of a listing
 * that has a point, the link under them — so nothing moves when it arrives. A submit
 * meanwhile keeps its refusal of the coordinates until the search is there to show it.
 */
const MappedAddressPlaceholder = ({
  pending,
  readOnly,
}: {
  pending: boolean;
  readOnly: boolean;
}) => {
  const form = useFormContext<AddressFormValues, unknown, AddressFormOutput>();
  const pinned = form.getValues("address.latitude") !== "";

  return (
    <AddressBoxes
      pending={pending}
      readOnly={readOnly}
      search={
        readOnly ? null : (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
        )
      }
      pin={
        pinned ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="aspect-video w-full rounded-lg" />
            {!readOnly && <Skeleton className="h-4 w-64 max-w-full" />}
          </div>
        ) : null
      }
      footer={readOnly ? null : <Skeleton className="h-5 w-48" />}
    />
  );
};

type AddressFieldsProps = {
  pending: boolean;
  readOnly: boolean;
  /**
   * With a key the address is looked up and pinned, and the coordinates are what the pick
   * and the pin write; without one — or when Google's script fails to load, or the host
   * asks to — they are two boxes typed by hand, as before the maps.
   */
  maps: GoogleMaps | null;
  /** The countries a lookup is limited to — a booked listing's own — or `null`. */
  regionCodes?: readonly string[] | null;
  /**
   * The city the listing is held to — a booked or retired one's — or `null`. A pick that
   * Google puts elsewhere then earns a note rather than a refusal: Google's name for a city
   * need not be the one the host typed.
   */
  lockedCity?: string | null;
  /** A place was picked for a listing whose city is not locked: the city and the country are the listing form's to fill. */
  onPlace?: (address: PlaceAddress) => void;
  /**
   * Whether a picked place is still being read: a submit meanwhile would send the address
   * the boxes held before the pick, and the boxes would fill in after it.
   */
  onReading?: (reading: boolean) => void;
};

export const AddressFields = ({
  maps,
  pending,
  readOnly,
  regionCodes = null,
  lockedCity = null,
  onPlace,
  onReading,
}: AddressFieldsProps) => {
  const form = useFormContext<AddressFormValues, unknown, AddressFormOutput>();
  const addressLine1 = useWatch({
    control: form.control,
    name: "address.addressLine1",
  });
  /**
   * A pick Google puts in another city than the locked one: its city, and the street line
   * the pick wrote, since the note holds only while that line is unchanged.
   */
  const [pickedElsewhere, setPickedElsewhere] = useState<{
    city: string;
    addressLine1: string;
  } | null>(null);

  const placePicked = (address: PlaceAddress) => {
    if (lockedCity === null) {
      onPlace?.(address);
      return;
    }

    setPickedElsewhere(
      address.city === "" || sameCity(address.city, lockedCity)
        ? null
        : { city: address.city, addressLine1: address.addressLine1 },
    );
  };

  return (
    <>
      {maps === null ? (
        <AddressBoxes pending={pending} readOnly={readOnly} />
      ) : (
        <Suspense
          fallback={
            <MappedAddressPlaceholder pending={pending} readOnly={readOnly} />
          }
        >
          <MappedAddressFields
            apiKey={maps.apiKey}
            mapId={maps.mapId}
            pending={pending}
            readOnly={readOnly}
            regionCodes={regionCodes}
            onPlace={placePicked}
            onReading={onReading}
          />
        </Suspense>
      )}
      {lockedCity !== null &&
        pickedElsewhere !== null &&
        pickedElsewhere.addressLine1 === addressLine1 && (
          <p role="status" className="text-sm text-muted-foreground">
            Google names the city of this address {pickedElsewhere.city}, and
            this listing stays in {lockedCity}. If that is another city rather
            than another name for it, pick an address in {lockedCity}.
          </p>
        )}
    </>
  );
};
