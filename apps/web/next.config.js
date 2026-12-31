import process from "node:process";
import { fileURLToPath } from "node:url";
import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next.js writes an AGENTS.md and a CLAUDE.md of its own into this package on `dev`.
  // The instructions of this repository live in the root CLAUDE.md and .claude/rules,
  // and a second set generated next to them is a copy nobody updates.
  agentRules: false,
  // Memoizes components and hooks at build time, so a state change high in a screen (the
  // catalogue's hover highlight) re-renders what reads it rather than everything beneath.
  // The React Compiler rules of the ESLint preset keep the code within what it compiles.
  reactCompiler: true,
  // `/readme` renders sections of the README and of `docs/`, bundled as their text, so the
  // deployed server reads nothing outside its own output.
  turbopack: {
    rules: { "*.md": { type: "text" } },
    // Next.js puts its polyfills of `Array.prototype.at`, `Object.hasOwn` and the like into
    // every page whatever the browserslist says. The key is the request as
    // `next/dist/client/app-globals.js` spells it, so a Next.js upgrade that moves the file
    // brings the polyfills back without failing the build.
    resolveAlias: {
      "../build/polyfills/polyfill-module": {
        browser: "./polyfill-module.ts",
      },
    },
  },
  // `next start` keeps the Data Cache in `.next/cache` across restarts, so a server started
  // on another database would serve the reads an earlier one cached — the browser suite's
  // stack reseeds on every run. With this set the fetches' cache lives in the process alone:
  // it works as it does anywhere else for the run, tags included, and is gone with it. Only
  // the fetches — a page entry is still read from `.next` either way, which holds nothing
  // of the data while every page that reads the API is dynamic. Read when the server
  // starts, so the same build serves both.
  experimental: {
    isrFlushToDisk: process.env.DATA_CACHE_IN_MEMORY !== "true",
  },
  // The service worker is fetched by its URL and checked for an update on every visit, so
  // no cache may hold a copy: a stale worker keeps the offline page and the push handling
  // of the build that cached it. The policy is the worker's own — it loads no script, and
  // the page's nonce means nothing to it.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
};

export default process.env.NEXT_PUBLIC_SENTRY_DSN
  ? withSentryConfig(
      {
        ...nextConfig,
        // Sentry's global excludeTracing flag also strips server tracing. Apply its
        // client tracing switch and tree-shaking loader only to the browser SDK.
        env: { _sentryTracing: "false" },
        turbopack: {
          ...nextConfig.turbopack,
          rules: {
            ...nextConfig.turbopack?.rules,
            "**/node_modules/**/@sentry/*/build/**/esm/**/*.js": {
              condition: "browser",
              loaders: [
                fileURLToPath(
                  new URL(
                    "./loaders/defineIntegrationLoader.js",
                    import.meta.resolve("@sentry/nextjs/config"),
                  ),
                ),
              ],
            },
          },
        },
      },
      {
        org: "andrei-dyminski-apps",
        project: "booking-web",
        telemetry: false,
        release: { create: Boolean(process.env.SENTRY_AUTH_TOKEN) },
        sourcemaps: { upload: Boolean(process.env.SENTRY_AUTH_TOKEN) },
      },
    )
  : nextConfig;
