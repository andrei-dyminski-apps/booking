import * as Sentry from "@sentry/nextjs";
import type { $ZodConfig } from "zod/v4/core";
import { SENTRY_TUNNEL, sentryOptions } from "./sentry-options";
import {
  ROUTER_TRANSITION_START,
  type RouterTransitionType,
} from "./src/shared/config/router-transition";

// Zod 4 reads this shared config when its core loads. Set it before the first
// schema can probe `new Function` under the CSP, without importing Zod on every page.
const browser = globalThis as typeof globalThis & {
  __zod_globalConfig?: $ZodConfig;
};

(browser.__zod_globalConfig ??= {}).jitless = true;

if (sentryOptions.dsn) {
  Sentry.init({
    ...sentryOptions,
    tunnel: SENTRY_TUNNEL,
    tracePropagationTargets: [/^\/api\/(?!monitoring(?:\/|$))/],
  });
}

export function onRouterTransitionStart(
  href: string,
  type: RouterTransitionType,
) {
  Sentry.captureRouterTransitionStart(href, type);
  window.dispatchEvent(
    new CustomEvent(ROUTER_TRANSITION_START, { detail: { href, type } }),
  );
}
