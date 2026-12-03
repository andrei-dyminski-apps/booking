/**
 * The browser key the maps load with, or `null` when none is set — and then no Google
 * script is loaded anywhere: the catalogue is a list, the listing page names its city, the
 * stay page its address and a link, and the listing form keeps its typed coordinates. That
 * is what keeps the hermetic browser suite and CI away from Google.
 *
 * Read on the server, on demand, and handed to the components that draw a map as a prop,
 * for the reason `stripePublishableKey` is: a `NEXT_PUBLIC_` variable is inlined at build
 * time. It is a browser key by nature — its protection is the restrictions set on it in
 * Google Cloud (referrers, APIs, quotas; README), not secrecy.
 */
export function googleMapsApiKey(): string | null {
  return process.env.GOOGLE_MAPS_API_KEY || null;
}

/**
 * The Map ID the catalogue's price markers need (`AdvancedMarker`), or `null` when none is
 * set.
 */
export function googleMapsMapId(): string | null {
  return process.env.GOOGLE_MAPS_MAP_ID || null;
}
