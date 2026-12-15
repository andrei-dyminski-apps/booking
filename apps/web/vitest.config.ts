import { defineConfig } from "vitest/config";

/**
 * Only the pure logic of this package is covered here, and deliberately so: what this
 * config needs a runner for is a function whose input somebody else writes and whose
 * failure a reviewer cannot re-check on every change — a parser (`next-path.ts`,
 * `session-cookies.ts`), a security gate (`proxy.ts`), or an invariant with a real way to
 * get it wrong under concurrency or a malformed answer (the single-flight session refresh
 * in `session-refresh.ts` and retry-on-401 in `http-client.ts`). See "Tests" in
 * `apps/web/CLAUDE.md` for the rule this config exists to run.
 *
 * Rendering is not tested and needs no `jsdom`: a component that would break here is one
 * `check-types` and Steiger already refuse.
 */
export default defineConfig({
  // Nothing is rendered, but a spec can still import a slice whose public API exports a
  // component next to its logic (`#features/listing-search`), and `tsconfig.json` leaves JSX to
  // Next with `jsx: "preserve"` — so the runner compiles it itself.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "node",
    // Next.js instrumentation and its shared Sentry configuration live at the root.
    include: [
      "src/**/*.spec.ts",
      "instrumentation-client.spec.ts",
      "sentry-options.spec.ts",
    ],
  },
});
