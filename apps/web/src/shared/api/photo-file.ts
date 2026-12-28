import { apiOrigin, HTTP_STATUS, REQUEST_TIMEOUT_MS } from "../config";

/**
 * A browser keeps a photo for a year, since another photo is another address. The CDN, which
 * hands its copy to anybody, keeps it for a day: nothing tells it that a photo was removed or
 * its host's account erased, and once the day is over it asks the API, which says so.
 */
const PHOTO_LIFETIME = "public, max-age=31536000, s-maxage=86400, immutable";

/**
 * A photo as this origin serves it: the API's public read, handed on as it arrives. The
 * CDN in front of this server keeps it — that is what `s-maxage` is for, Vercel's keeps no
 * function's answer without it — so one visitor a day per photo and region reaches the API, and
 * the bucket behind it. Nothing but a photo is kept: a refusal carries no lifetime.
 *
 * Not through `apiRequest`, which parses JSON; and no session goes along, since the read
 * is public. The visitor's address does, for the API's rate limiter.
 */
export async function photoResponse(
  id: string,
  file: string,
  forwardedFor: string | null,
): Promise<Response> {
  // Covers the headers and stops there: the body takes as long as the visitor's connection
  // does, and a deadline over it would cut a photo short. An API that goes silent halfway is
  // ended by its own limit on the bucket's silence.
  const answered = new AbortController();
  const deadline = setTimeout(() => answered.abort(), REQUEST_TIMEOUT_MS);
  let upstream: Response;

  try {
    upstream = await fetch(
      `${apiOrigin()}/photos/${encodeURIComponent(id)}/${encodeURIComponent(file)}`,
      {
        // The Data Cache is for answers that are read again here; these leave for the CDN.
        cache: "no-store",
        headers:
          forwardedFor === null ? {} : { "x-forwarded-for": forwardedFor },
        signal: answered.signal,
      },
    );
  } catch {
    return new Response(null, { status: HTTP_STATUS.BAD_GATEWAY });
  } finally {
    clearTimeout(deadline);
  }

  if (!upstream.ok) {
    await upstream.body?.cancel();

    return new Response(null, { status: upstream.status });
  }

  const headers = new Headers({ "Cache-Control": PHOTO_LIFETIME });

  for (const name of ["content-type", "content-length"]) {
    const value = upstream.headers.get(name);

    if (value !== null) headers.set(name, value);
  }

  return new Response(upstream.body, { headers });
}
