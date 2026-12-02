import { useFormContext } from "react-hook-form";
import { FieldGroup, FieldLegend, FieldSet } from "@repo/ui/components/field";
import { Input } from "@repo/ui/components/input";
import { FormField } from "#shared/ui";
import type {
  AddressFormOutput,
  AddressFormValues,
} from "../model/listing-form-schema";

export const AddressFields = ({
  pending,
  readOnly,
}: {
  pending: boolean;
  readOnly: boolean;
}) => {
  const form = useFormContext<AddressFormValues, unknown, AddressFormOutput>();

  // `autoComplete="off"` on every box: this is the property's address, and a browser
  // reading the labels would otherwise fill in the host's own.

  return (
    <FieldSet>
      <FieldLegend>Address for check-in</FieldLegend>
      <p className="text-sm text-muted-foreground">
        Shown to guests on their confirmed booking, never on the listing page.
      </p>
      <FieldGroup>
        <FormField
          form={form}
          name="address.addressLine1"
          label="Street address"
        >
          {(control) => (
            <Input
              {...control}
              size="lg"
              disabled={pending}
              readOnly={readOnly}
              autoComplete="off"
            />
          )}
        </FormField>
        <FormField
          form={form}
          name="address.addressLine2"
          label="Apartment, unit or building"
        >
          {(control) => (
            <Input
              {...control}
              size="lg"
              disabled={pending}
              readOnly={readOnly}
              autoComplete="off"
            />
          )}
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField form={form} name="address.postalCode" label="Postal code">
            {(control) => (
              <Input
                {...control}
                size="lg"
                disabled={pending}
                readOnly={readOnly}
                autoComplete="off"
              />
            )}
          </FormField>
          <FormField form={form} name="address.district" label="District">
            {(control) => (
              <Input
                {...control}
                size="lg"
                disabled={pending}
                readOnly={readOnly}
                autoComplete="off"
              />
            )}
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            form={form}
            name="address.latitude"
            label="Latitude"
            options={{ deps: "address.longitude" }}
          >
            {(control) => (
              <Input
                {...control}
                size="lg"
                inputMode="decimal"
                readOnly={readOnly}
                autoComplete="off"
                disabled={pending}
              />
            )}
          </FormField>
          <FormField
            form={form}
            name="address.longitude"
            label="Longitude"
            options={{ deps: "address.latitude" }}
          >
            {(control) => (
              <Input
                {...control}
                size="lg"
                inputMode="decimal"
                readOnly={readOnly}
                autoComplete="off"
                disabled={pending}
              />
            )}
          </FormField>
        </div>
      </FieldGroup>
    </FieldSet>
  );
};
