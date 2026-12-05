import { APPROXIMATE_LOCATION_RADIUS_M } from "@repo/contracts";

/** The mean radius of the Earth, in metres (IUGG). */
const EARTH_RADIUS_M = 6_371_008.8;

export interface MapPoint {
  latitude: number;
  longitude: number;
}

/**
 * A point drawn uniformly at random from the disc of `APPROXIMATE_LOCATION_RADIUS_M` around
 * the exact one — the public `location` of a listing. The distance is `R·√u` rather than
 * `R·u`, which would crowd the points around the centre and give the address away; the
 * angle is `2πv`. The offset is walked along a great circle, so the true place is always
 * within the radius of the drawn point, at the poles and across the antimeridian too.
 *
 * `random` is `Math.random` in the service and a fixed sequence in the spec. Pure: no Nest,
 * no Prisma — when the point is drawn is the repository's and the service's to decide.
 */
export function approximateLocation(
  exact: MapPoint,
  random: () => number,
): MapPoint {
  const distance = APPROXIMATE_LOCATION_RADIUS_M * Math.sqrt(random());
  const bearing = 2 * Math.PI * random();

  const angular = distance / EARTH_RADIUS_M;
  const latitude = toRadians(exact.latitude);
  const sinLatitude = Math.sin(latitude);
  const cosLatitude = Math.cos(latitude);

  // Walk the great circle in Cartesian coordinates relative to the starting meridian,
  // so the horizontal components still carry the bearing at either pole.
  const radial = Math.cos(angular);
  const north = Math.sin(angular) * Math.cos(bearing);
  const east = Math.sin(angular) * Math.sin(bearing);
  const x = cosLatitude * radial - sinLatitude * north;
  const z = sinLatitude * radial + cosLatitude * north;

  return {
    latitude: toDegrees(Math.atan2(z, Math.hypot(x, east))),
    longitude: wrapLongitude(exact.longitude + toDegrees(Math.atan2(east, x))),
  };
}

/** The great-circle distance between two points, in metres (haversine). */
export function distanceInMetres(a: MapPoint, b: MapPoint): number {
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const dLat = lat2 - lat1;
  const dLng = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether two points are the same exact point. */
export function samePoint(a: MapPoint, b: MapPoint): boolean {
  return a.latitude === b.latitude && a.longitude === b.longitude;
}

/**
 * Whether the published point stays when the exact one goes from `previous` to `next`: it
 * does while the exact point has not moved, or while the point is still within
 * `APPROXIMATE_LOCATION_RADIUS_M` of the new one. Every redraw publishes another
 * independent sample around nearly the same door, and samples average out to it, so a
 * nudge — or a move there and back within the circle — keeps the point, and only a move
 * that would put the true place outside its circle draws a new one. A move out of the
 * circle and back again draws twice around the same door: the earlier point is not kept.
 */
export function keepsPublishedPoint(
  published: MapPoint,
  previous: MapPoint,
  next: MapPoint,
): boolean {
  return (
    samePoint(previous, next) ||
    distanceInMetres(published, next) <= APPROXIMATE_LOCATION_RADIUS_M
  );
}

/** Into [−180, 180): 181° east is 179° west. */
function wrapLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}
