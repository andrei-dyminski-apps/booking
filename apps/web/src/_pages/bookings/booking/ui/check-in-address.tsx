import type { BookingAddress } from "@repo/contracts";
import { countryName } from "#shared/lib";
import { ExternalLink } from "#shared/ui";

/**
 * Where to arrive, as the booking platforms show it: the street lines as typed, then the
 * rest on one line separated by commas — the district, the postal code before the city,
 * the country — a link that opens the exact point on a map, and, with a maps key, that
 * point drawn on the page by the Maps Embed API (free, no quota). Shown only where the
 * address is — the API decides that — so the exact point never reaches anybody else.
 */
export const CheckInAddress = ({
  address,
  mapsKey,
}: {
  address: BookingAddress;
  mapsKey: string | null;
}) => {
  const country = countryName(address.country);
  const locality = [
    address.district,
    [address.postalCode, address.city].filter(Boolean).join(" "),
    country,
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(", ");
  const point = `${String(address.latitude)},${String(address.longitude)}`;

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <h3 className="font-medium">Address for check-in</h3>
        <p>{address.addressLine1}</p>
        {address.addressLine2 !== undefined && <p>{address.addressLine2}</p>}
        <p>{locality}</p>
        <ExternalLink
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point)}`}
          className="inline-flex items-center gap-1 underline underline-offset-4"
          icon
        >
          Open in maps
        </ExternalLink>
      </div>
      {mapsKey !== null && (
        <iframe
          title={`Map of the check-in address, ${address.addressLine1}`}
          src={`https://www.google.com/maps/embed/v1/place?${new URLSearchParams({ key: mapsKey, q: point }).toString()}`}
          loading="lazy"
          // The origin alone: enough for the key's referrer restriction, and the path
          // of the stay's page stays out of what Google is told.
          referrerPolicy="strict-origin-when-cross-origin"
          // Maps Embed needs a 200 × 200 px viewport, inside the 1 px border.
          className="aspect-video min-h-[202px] w-full max-w-xl min-w-[202px] rounded-lg border"
        />
      )}
    </div>
  );
};
