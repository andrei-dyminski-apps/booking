/** Where Stripe.js, the Connect components and their API calls come from. */
const STRIPE = "https://*.stripe.com";

/** Link, which the Payment Element offers with the payment methods the dashboard manages. */
const LINK = "https://link.com https://*.link.com";

/**
 * Google's hosts for the maps, by directive. The Maps JavaScript API's script comes from
 * `maps.googleapis.com` and is handed the page's nonce by the loader (it copies the first
 * `script[nonce]`); its tiles, pictures and calls come from `maps.googleapis.com` and
 * `maps.gstatic.com`, its labels in Google's fonts. A raster map needs neither
 * `'unsafe-eval'` nor `blob:`, which Google's own CSP guide lists: checked in Chromium
 * under this policy, panning and zooming included. The Embed API's frame of a stay's exact
 * point is `www.google.com`.
 */
const GOOGLE_MAPS = {
  script: "https://maps.googleapis.com",
  connect: "https://*.googleapis.com https://*.gstatic.com",
  img: "https://*.googleapis.com https://*.gstatic.com",
  style: "https://fonts.googleapis.com",
  font: "https://fonts.gstatic.com",
  frame: "https://www.google.com",
} as const;

/** Vercel's toolbar and comments, which a preview deployment injects into every page. */
const VERCEL_LIVE = "https://vercel.live";

/**
 * Where a page of this site may load from and talk to: this origin, plus Stripe's hosts for
 * scripts, frames, API calls and images. Scripts need a nonce minted for the request as
 * well — Next.js puts it on its own inline bootstrap, `next-themes` on its theme script —
 * so an injected inline script runs nowhere, which is the point of the policy next to the
 * card fields. `'unsafe-eval'` is development only: React's refresh runtime evaluates code,
 * a production bundle does not. Google's hosts are there only with a maps key, and on every
 * page rather than the ones that draw a map: a soft navigation keeps the policy of the
 * document it started from, so a listing reached from the catalogue would find its map
 * refused. The bucket a host's photos are uploaded to is there on every page for the same
 * reason; it is only ever sent to, since the photos are read from this origin. Vercel's toolbar is allowed on a preview deployment only, the one place it is
 * drawn; production stays closed to it.
 */
export function contentSecurityPolicy(
  nonce: string,
  {
    development,
    preview,
    maps,
    uploads,
  }: {
    development: boolean;
    preview: boolean;
    maps: boolean;
    /** The bucket's origin, `null` where photos are not uploaded. */
    uploads: string | null;
  },
): string {
  const toolbar = (sources: string): string => (preview ? ` ${sources}` : "");

  const google = (directive: keyof typeof GOOGLE_MAPS): string =>
    maps ? ` ${GOOGLE_MAPS[directive]}` : "";

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${development ? " 'unsafe-eval'" : ""} https://js.stripe.com https://*.js.stripe.com https://connect-js.stripe.com${google("script")}${toolbar(VERCEL_LIVE)}`,
    `frame-src https://js.stripe.com https://connect-js.stripe.com ${STRIPE} ${LINK}${google("frame")}${toolbar(VERCEL_LIVE)}`,
    `connect-src 'self' ${STRIPE} ${LINK}${uploads === null ? "" : ` ${uploads}`}${google("connect")}${toolbar(`${VERCEL_LIVE} wss://ws-us3.pusher.com`)}`,
    `img-src 'self' data: blob: ${STRIPE} https://*.link.com${google("img")}${toolbar(`${VERCEL_LIVE} https://vercel.com`)}`,
    // Next.js, Stripe, the maps and the theme switch all set inline styles; a style cannot
    // run code.
    `style-src 'self' 'unsafe-inline'${google("style")}${toolbar(VERCEL_LIVE)}`,
    `font-src 'self' data:${google("font")}${toolbar(`${VERCEL_LIVE} https://assets.vercel.com`)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
