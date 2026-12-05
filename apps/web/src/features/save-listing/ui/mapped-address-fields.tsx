"use client";

import {
  APILoadingStatus,
  APIProvider,
  useApiLoadingStatus,
} from "@vis.gl/react-google-maps";
import { useState, type ComponentProps } from "react";
import {
  useController,
  useFormContext,
  useFormState,
  useWatch,
} from "react-hook-form";
import { Button } from "@repo/ui/components/button";
import { GOOGLE_MAPS_LANGUAGE } from "#shared/config";
import { messagesOf } from "#shared/lib";
import type { PlaceAddress } from "../lib/place-address";
import {
  coordinateOf,
  coordinateText,
  type AddressFormOutput,
  type AddressFormValues,
} from "../model/listing-form-schema";
import { AddressAutocomplete } from "./address-autocomplete";
import { AddressBoxes } from "./address-boxes";
import { AddressPin } from "./address-pin";

/** What the search says when the contract refuses coordinates nobody could type. */
const NO_PIN = "Pick the address from the suggestions to place the pin";

export type MappedAddressFieldsProps = {
  apiKey: string;
  mapId: string | null;
  pending: boolean;
  readOnly: boolean;
  regionCodes: readonly string[] | null;
  onPlace?: (address: PlaceAddress) => void;
  onReading?: (reading: boolean) => void;
};

/**
 * The address with Google's help: a Places (New) completion box over the boxes and a
 * draggable pin under them, the coordinates written by the pick and the pin. Loaded apart
 * from the form (`AddressFields`), so a deployment with no key never downloads the library.
 */
export const MappedAddressFields = ({
  apiKey,
  ...props
}: MappedAddressFieldsProps) => (
  <APIProvider apiKey={apiKey} language={GOOGLE_MAPS_LANGUAGE}>
    <MappedAddressContent {...props} />
  </APIProvider>
);

const MappedAddressContent = ({
  mapId,
  pending,
  readOnly,
  regionCodes,
  onPlace,
  onReading,
}: Omit<MappedAddressFieldsProps, "apiKey">) => {
  const form = useFormContext<AddressFormValues, unknown, AddressFormOutput>();
  const status = useApiLoadingStatus();
  const [latitudeBox, longitudeBox] = useWatch({
    control: form.control,
    name: ["address.latitude", "address.longitude"],
  });
  const latitude = coordinateOf(latitudeBox);
  const longitude = coordinateOf(longitudeBox);
  const formState = useFormState({
    control: form.control,
    name: ["address.latitude", "address.longitude"],
  });
  const coordinateErrors = [
    ...(messagesOf(form.getFieldState("address.latitude", formState).error) ??
      []),
    ...(messagesOf(form.getFieldState("address.longitude", formState).error) ??
      []),
  ];
  /** Bumped by a pick, so the map pans to the new place — a drag moves the pin alone. */
  const [focus, setFocus] = useState(0);
  /**
   * The host chose to type the coordinates: a place Google cannot find, a search that does
   * not answer (Places not enabled for the key, a quota spent) — none of which fails the
   * script's load, so nothing else would leave them a way to save.
   */
  const [typed, setTyped] = useState(false);

  // A key Google refuses — a referrer it is not restricted to, an API not enabled — leaves
  // the host the typed coordinates rather than a box that never answers.
  if (
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return <AddressBoxes pending={pending} readOnly={readOnly} />;
  }

  const switchTo = (next: boolean, label: string) =>
    readOnly ? null : (
      <Button
        type="button"
        variant="link"
        className="self-start px-0"
        disabled={pending}
        onClick={() => setTyped(next)}
      >
        {label}
      </Button>
    );

  if (typed) {
    return (
      <AddressBoxes
        pending={pending}
        readOnly={readOnly}
        footer={switchTo(false, "Find the address on the map instead")}
      />
    );
  }

  const options = { shouldDirty: true, shouldValidate: true };

  const moveTo = (point: { lat: number; lng: number }) => {
    form.setValue("address.latitude", coordinateText(point.lat), options);
    form.setValue("address.longitude", coordinateText(point.lng), options);
  };

  const fill = (address: PlaceAddress) => {
    form.setValue("address.addressLine1", address.addressLine1, options);
    // Google rarely knows the unit; one the host typed is not wiped by a pick that does not.
    if (address.addressLine2 !== null) {
      form.setValue("address.addressLine2", address.addressLine2, options);
    }
    form.setValue("address.postalCode", address.postalCode, options);
    form.setValue("address.district", address.district, options);
    moveTo({ lat: address.latitude, lng: address.longitude });
    setFocus((previous) => previous + 1);
    onPlace?.(address);
  };

  // Coordinates typed by hand off the globe get no pin: the map would clamp or wrap them
  // and draw it somewhere the contract still refuses.
  const point =
    latitude !== undefined &&
    longitude !== undefined &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
      ? { lat: latitude, lng: longitude }
      : null;

  // With no pin the contract's "Enter a latitude…" names a box this form does not draw.
  const searchErrors =
    coordinateErrors.length === 0
      ? undefined
      : point === null
        ? [NO_PIN]
        : [...new Set(coordinateErrors)];

  return (
    <AddressBoxes
      pending={pending}
      readOnly={readOnly}
      search={
        // A held address is not the host's to look up again, as its boxes are not theirs
        // to edit.
        readOnly ? null : (
          <CoordinateSearch
            regionCodes={regionCodes}
            disabled={pending}
            errors={searchErrors}
            onPick={fill}
            onReading={onReading}
          />
        )
      }
      pin={
        point === null ? null : (
          <div className="flex flex-col gap-2">
            <AddressPin
              position={point}
              focus={focus}
              mapId={mapId}
              draggable={!readOnly && !pending}
              onMove={moveTo}
            />
            {!readOnly && (
              <p className="text-sm text-muted-foreground">
                Drag the pin onto the entrance if it is not quite there.
              </p>
            )}
          </div>
        )
      }
      footer={switchTo(true, "Type the coordinates instead")}
    />
  );
};

/**
 * The search holds the coordinates' focus: they have no box of their own, so a refusal of
 * them — the browser's parse or the server's — moves the focus here, where it is shown.
 * Mounted with the search alone, so the typed boxes are the only other owner of the name.
 */
const CoordinateSearch = (
  props: Omit<ComponentProps<typeof AddressAutocomplete>, "inputRef">,
) => {
  const form = useFormContext<AddressFormValues, unknown, AddressFormOutput>();
  const {
    field: { ref },
  } = useController({ control: form.control, name: "address.latitude" });

  return <AddressAutocomplete {...props} inputRef={ref} />;
};
