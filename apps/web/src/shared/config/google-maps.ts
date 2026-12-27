/**
 * The browser key the maps load with, or `null` when none is set — and then no Google
 * script is loaded anywhere: the catalogue is a list, the listing page names its city, the
 * stay page its address and a link, and the listing form keeps its typed coordinates. That
 * is what keeps the hermetic browser suite and CI away from Google.
 *
 * Read on the server, on demand, and handed to the components that draw a map as a prop,
 * for the reason `stripePublishableKey` is: a `NEXT_PUBLIC_` variable is inlined at build
 * time. It is a browser key by nature — its protection is the restrictions set on it in
 * Google Cloud (referrers, APIs, quotas; `docs/catalogue.md`), not secrecy.
 */
export function googleMapsApiKey(): string | null {
  return process.env.GOOGLE_MAPS_API_KEY || null;
}

/**
 * The Map ID an `AdvancedMarker` needs — the listing form's pin and the catalogue's price
 * markers. Without it the form uses a classic pin and the catalogue uses map overlays.
 */
export function googleMapsMapId(): string | null {
  return process.env.GOOGLE_MAPS_MAP_ID || null;
}

/**
 * The URL signing secret of the Maps Static API, or `null` when none is set — and then the
 * catalogue draws no static picture under its map and loads the live one at once, as it
 * did before. A secret, unlike the key: read on the server only and never handed down,
 * since whoever holds it signs requests billed to this account.
 */
export function googleMapsSigningSecret(): string | null {
  return process.env.GOOGLE_MAPS_SIGNING_SECRET || null;
}

/**
 * The language every map loads in. Google loads its script once per document and ignores
 * a second `APIProvider` asking for another, so each one names the same: the city names a
 * picked place fills the listing form with are English, like the interface.
 */
export const GOOGLE_MAPS_LANGUAGE = "en";

/** The browser key and the Map ID, handed from the server to a screen that draws a map. */
export type GoogleMaps = { apiKey: string; mapId: string | null };

/** Both of the above for a screen that draws a map, or `null` when there is no key. */
export function googleMaps(): GoogleMaps | null {
  const apiKey = googleMapsApiKey();

  return apiKey === null ? null : { apiKey, mapId: googleMapsMapId() };
}
