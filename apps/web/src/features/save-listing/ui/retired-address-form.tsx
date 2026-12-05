"use client";

import { useState } from "react";
import { FormProvider } from "react-hook-form";
import { sameAddress, type EditableListing } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import { FieldError, FieldGroup } from "@repo/ui/components/field";
import type { GoogleMaps } from "#shared/config";
import { useActionForm } from "#shared/lib";
import { ButtonLink } from "#shared/ui";
import { correctListingAddressAction } from "../api/save-listing-action";
import {
  addressBoxValues,
  addressFormSchema,
} from "../model/listing-form-schema";
import { AddressFields } from "./address-fields";

const UNCHANGED = "The address is unchanged. Edit it before saving, or cancel";

export const RetiredAddressForm = ({
  listing,
  cancelHref,
  maps,
}: {
  listing: EditableListing;
  cancelHref: string;
  maps: GoogleMaps | null;
}) => {
  const [readingPlace, setReadingPlace] = useState(false);
  const { form, submit, pending, message } = useActionForm({
    // An unchanged address is not sent: the save would only move `updatedAt` and turn
    // somebody else's open form stale.
    action: (state, values) =>
      sameAddress(values.address, listing.address)
        ? Promise.resolve({ message: UNCHANGED, fields: {} })
        : correctListingAddressAction(
            listing.id,
            listing.updatedAt,
            state,
            values,
          ),
    schema: addressFormSchema,
    defaultValues: { address: addressBoxValues(listing.address) },
  });

  return (
    <form method="post" onSubmit={submit} noValidate>
      <FieldGroup>
        <FormProvider {...form}>
          <AddressFields
            pending={pending}
            readOnly={false}
            maps={maps}
            // A retired listing keeps the city and the country it was booked in.
            regionCodes={[listing.country]}
            lockedCity={listing.city}
            onReading={setReadingPlace}
          />
        </FormProvider>
        {message !== null && <FieldError>{message}</FieldError>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="submit"
            size="lg"
            loading={pending}
            disabled={pending || readingPlace}
          >
            Save address
          </Button>
          <ButtonLink href={cancelHref} variant="ghost" size="lg">
            Cancel
          </ButtonLink>
        </div>
      </FieldGroup>
    </form>
  );
};
