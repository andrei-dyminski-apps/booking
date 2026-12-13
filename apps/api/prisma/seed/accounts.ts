import { ActorKind, DEMO_ACCOUNT_EMAILS } from "@repo/contracts";
import { DEMO_FIXTURE_EMAILS } from "../../src/auth/demo-accounts";
import { Role } from "../../src/generated/prisma/client";

export const users = {
  guest: {
    name: "Maya Lindqvist",
    email: DEMO_ACCOUNT_EMAILS[ActorKind.GUEST],
    role: Role.USER,
    // The browser suite checks the date in Auckland, where this is already January 16.
    createdAt: new Date("2026-01-15T18:00:00Z"),
  },
  owner: {
    name: "Tomas Berg",
    email: DEMO_ACCOUNT_EMAILS[ActorKind.HOST],
    role: Role.USER,
  },
  admin: {
    name: "Nora Hale",
    email: DEMO_ACCOUNT_EMAILS[ActorKind.ADMIN],
    role: Role.ADMIN,
  },
  host: {
    name: "Ines Duarte",
    email: DEMO_FIXTURE_EMAILS.host,
    role: Role.USER,
  },
  alex: {
    name: "Alex Morgan",
    email: DEMO_FIXTURE_EMAILS.alex,
    role: Role.USER,
  },
  otherAlex: {
    name: "Alex Morgan",
    email: DEMO_FIXTURE_EMAILS.otherAlex,
    role: Role.USER,
  },
  sam: { name: "Sam Ortega", email: DEMO_FIXTURE_EMAILS.sam, role: Role.USER },
  lucia: {
    name: "Lucia Ferreira",
    email: "lucia@example.com",
    role: Role.USER,
  },
  kasia: { name: "Kasia Nowak", email: "kasia@example.com", role: Role.USER },
  devon: { name: "Devon Park", email: "devon@example.com", role: Role.USER },
  hana: { name: "Hana Vesela", email: "hana@example.com", role: Role.USER },
  noa: { name: "Noa Sato", email: "noa@example.com", role: Role.USER },
  ellis: { name: "Ellis Walsh", email: "ellis@example.com", role: Role.USER },
  fatima: {
    name: "Fatima Haddad",
    email: "fatima@example.com",
    role: Role.USER,
  },
  leo: { name: "Leo Santos", email: "leo@example.com", role: Role.USER },
  freya: { name: "Freya Jensen", email: "freya@example.com", role: Role.USER },
  julian: {
    name: "Julian Reyes",
    email: "julian@example.com",
    role: Role.USER,
  },
  leila: { name: "Leila Rahman", email: "leila@example.com", role: Role.USER },
} satisfies Record<
  string,
  { name: string; email: string; role: Role; createdAt?: Date }
>;

export type UserKey = keyof typeof users;
