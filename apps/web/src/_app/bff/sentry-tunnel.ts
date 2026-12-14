import { handleTunnelRequest } from "@sentry/nextjs";

export function forwardSentryEnvelope(
  request: Request,
): Promise<Response> | Response {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) {
    return new Response(null, { status: 404 });
  }

  const headers = new Headers();
  // The SDK validates the envelope length and uses the origin for domain checks.
  for (const name of ["content-length", "origin"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  // Next can supply a Request from a different runtime than this constructor.
  const init = {
    method: request.method,
    headers,
    body: request.body,
    duplex: "half" as const,
  };
  return handleTunnelRequest(new Request(request.url, init));
}
