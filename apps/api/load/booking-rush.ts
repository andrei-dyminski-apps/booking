import { sleep } from "k6";
import { vu } from "k6/execution";
import http from "k6/http";
import { Counter, Trend } from "k6/metrics";
import type { Options } from "k6/options";

/**
 * Two hundred guests asking for the same nights of one listing at the same moment, ten
 * times over with other nights each time. Exactly one of them gets the hold and the rest an
 * honest `409`; anything else — a second hold, a `500`, a request that timed out — fails
 * the run. Started by `run.sh`; the guests and the listing are those of `seed.ts`.
 */

const API_ORIGIN = __ENV.API_ORIGIN ?? "http://localhost:3301";

const GUESTS = 200;
const PASSWORD = "load-test-password";
const LISTING_ID = "10ad0000-0000-4000-8000-000000000001";

const ROUNDS = 10;
/** Longer than a round takes, so every round starts with all the guests at the line. */
const ROUND_SECONDS = 3;
/** How many guests sign in at once: each costs the API an argon2 hash. */
const SIGN_IN_BATCH = 10;

const START_ATTEMPTS = 30;

const CREATED = 201;
const CONFLICT = 409;

const holds = new Counter("holds");
const refusals = new Counter("refusals");
const failures = new Counter("failures");
const duration = new Trend("booking_duration", true);

export const options: Options = {
  scenarios: {
    rush: {
      executor: "per-vu-iterations",
      vus: GUESTS,
      iterations: ROUNDS,
      maxDuration: "2m",
    },
  },
  thresholds: {
    holds: [`count==${String(ROUNDS)}`],
    refusals: [`count==${String(ROUNDS * (GUESTS - 1))}`],
    // Counted from the start (`add(0)`): a threshold on a metric with no samples passes.
    failures: ["count==0"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
  setupTimeout: "2m",
};

http.setResponseCallback(http.expectedStatuses(200, CREATED, CONFLICT));

type Race = { tokens: string[]; startsAt: number };

export function setup(): Race {
  waitForApi();

  const tokens: string[] = [];

  for (let first = 1; first <= GUESTS; first += SIGN_IN_BATCH) {
    const answers = http.batch(
      Array.from({ length: SIGN_IN_BATCH }, (_, index) => ({
        method: "POST",
        url: `${API_ORIGIN}/auth/login`,
        body: JSON.stringify({
          email: `guest-${String(first + index)}@load.example`,
          password: PASSWORD,
        }),
        params: { headers: headersOf(first + index) },
      })),
    );

    for (const answer of answers) {
      const token = answer.cookies.access_token?.[0]?.value;

      if (token === undefined) {
        throw new Error(`A guest could not sign in: ${String(answer.status)}`);
      }

      tokens.push(token);
    }
  }

  return { tokens, startsAt: Date.now() + ROUND_SECONDS * 1_000 };
}

/**
 * Asked from here rather than from the host: the way out of the container opens later than
 * the port itself where Docker runs in a virtual machine.
 */
function waitForApi(): void {
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt++) {
    if (http.get(`${API_ORIGIN}/health`).status === 200) return;

    sleep(1);
  }

  throw new Error("The API did not start");
}

export default function rush({ tokens, startsAt }: Race): void {
  const guest = vu.idInTest;
  const round = vu.iterationInScenario;

  const wait = startsAt + round * ROUND_SECONDS * 1_000 - Date.now();
  if (wait > 0) sleep(wait / 1_000);

  const { status, timings } = http.post(
    `${API_ORIGIN}/bookings`,
    JSON.stringify({
      listingId: LISTING_ID,
      from: inDays(10 + round * 2),
      to: inDays(12 + round * 2),
    }),
    {
      headers: {
        ...headersOf(guest),
        Cookie: `access_token=${tokens[guest - 1] ?? ""}`,
      },
    },
  );

  duration.add(timings.duration);
  holds.add(status === CREATED ? 1 : 0);
  refusals.add(status === CONFLICT ? 1 : 0);
  failures.add(status === CREATED || status === CONFLICT ? 0 : 1);
}

/** Every guest at an address of their own, as they would be: the limiter counts by it. */
function headersOf(guest: number): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-Forwarded-For": `10.0.${String(guest >> 8)}.${String(guest & 255)}`,
  };
}

/** By hand, unlike the rest of the repository: k6 resolves no npm package, `date-fns` included. */
function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
