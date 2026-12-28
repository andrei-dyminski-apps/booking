import type { NextRequest } from "next/server";
import { photoResponse } from "#shared/api";

/**
 * `/photos/:id/:file` — a listing's photo, at the same path the API serves it under. Its
 * own route rather than `/api/photos/…`: the BFF answers for one person and buffers what it
 * passes on, and this answers the same to everybody and is kept by the CDN.
 */
export async function readPhoto(
  request: NextRequest,
  { params }: RouteContext<"/photos/[id]/[file]">,
): Promise<Response> {
  const { id, file } = await params;

  return photoResponse(id, file, request.headers.get("x-forwarded-for"));
}
