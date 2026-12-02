import type { BookingAddress } from "@repo/contracts";
import { countryName } from "#shared/lib";
import { ExternalLink } from "#shared/ui";

/**
 * Where to arrive, as the booking platforms show it: the street lines as typed, then the
 * rest on one line separated by commas — the district, the postal code before the city,
 * the country — and a link that opens the place on a map, at the coordinates when the
 * host gave them, at the address otherwise.
 */
export const CheckInAddress = ({ address }: { address: BookingAddress }) => {
  const country = countryName(address.country);
  const locality = [
    address.district,
    [address.postalCode, address.city].filter(Boolean).join(" "),
    country,
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(", ");
  const query =
    address.latitude !== undefined && address.longitude !== undefined
      ? `${String(address.latitude)},${String(address.longitude)}`
      : [address.addressLine1, address.addressLine2, locality]
          .filter((part) => part !== undefined)
          .join(", ");

  return (
    <div className="text-sm">
      <h3 className="font-medium">Address for check-in</h3>
      <p>{address.addressLine1}</p>
      {address.addressLine2 !== undefined && <p>{address.addressLine2}</p>}
      <p>{locality}</p>
      <ExternalLink
        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`}
        className="inline-flex items-center gap-1 underline underline-offset-4"
        icon
      >
        Open in maps
      </ExternalLink>
    </div>
  );
};
