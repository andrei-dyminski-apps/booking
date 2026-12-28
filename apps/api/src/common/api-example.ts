import { tz } from "@date-fns/tz";
import { addDays } from "date-fns";
import type { z } from "zod";
import { toIsoDate } from "./iso-date";

/**
 * The schema with a body for /docs to fill "Try it out" with. Typed as the schema's input,
 * so an example that stops fitting the contract is a compile error rather than a request
 * /docs suggests and the API refuses. Not parsed: a refinement that reads today — a
 * check-in may not be in the past — would turn a stale example into a failed boot.
 */
export const withExample = <Schema extends z.ZodType>(
  schema: Schema,
  example: z.input<Schema>,
): Schema => schema.meta({ example });

const dayFromToday = (days: number): string =>
  toIsoDate(addDays(new Date(), days, { in: tz("UTC") }));

/** Every day `exampleDay` handed out, by how far from today it was meant to be. */
const EXAMPLE_DAYS = new Map<string, number>();

/**
 * A day `days` from today, so an example stay is one the API would take. Read once, when the
 * DTO module loads; a process runs for longer than that stays true, so /docs passes its
 * examples through `withDaysFromToday` before it serves them.
 */
export const exampleDay = (days: number): string => {
  const day = dayFromToday(days);

  EXAMPLE_DAYS.set(day, days);

  return day;
};

/** An example body with its `exampleDay`s counted from today again, the rest as it is. */
export const withDaysFromToday = (example: object): object =>
  Object.fromEntries(
    Object.entries(example).map(([key, value]: [string, unknown]) => {
      const days =
        typeof value === "string" ? EXAMPLE_DAYS.get(value) : undefined;

      return [key, days === undefined ? value : dayFromToday(days)];
    }),
  );

/**
 * The password of the demo accounts, for an example that signs in as one: the value the seed
 * gives them here, which the site's own demo sign-in shows as well. Without one set it is
 * that of `.env.example`.
 */
export const EXAMPLE_DEMO_PASSWORD = process.env.DEMO_PASSWORD || "password123";

/** Ids in an example name no row; "Try it out" answers `404` until a real one is pasted. */
export const EXAMPLE_ID = {
  listing: "3f2b8c1e-6d4a-4f7b-9a2e-5c8d1b7e4a60",
  photo: "c4a1e8f2-7b3d-4c6e-9f05-1d8b2a7e6c94",
  request: "9b1d4e7a-2c3f-4a8b-8e6d-1f5a7c9b3d20",
  pushDelivery: "5e7c2a9d-8b1f-4d3e-a6c4-2f9b7d1e8a35",
} as const;
