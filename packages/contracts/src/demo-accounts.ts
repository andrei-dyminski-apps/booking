import { ActorKind } from "./enums.js";

/** Public accounts offered by the demo sign-in links and created by the seed. */
export const DEMO_ACCOUNT_EMAILS = {
  [ActorKind.GUEST]: "guest@example.com",
  [ActorKind.HOST]: "owner@example.com",
  [ActorKind.ADMIN]: "admin@example.com",
} as const;

/**
 * The browser suite's own guest and host on the live demo. The seed deletes every account,
 * so it writes these two back wherever `E2E_LIVE_PASSWORD` is set. They are not demo
 * logins: their password is a secret.
 */
export const LIVE_SUITE_ACCOUNTS = {
  guest: { name: "Ines Calder", email: "browser-suite-guest@e2e.example" },
  host: { name: "Oskar Lund", email: "browser-suite-host@e2e.example" },
} as const;

export type DemoAccountId = keyof typeof DEMO_ACCOUNT_EMAILS;
