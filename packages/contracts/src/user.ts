import { z } from "zod";
import { roleSchema, userSchema } from "./auth.js";
import { rule } from "./error-code.js";
import { blank, PAGING } from "./query.js";

/**
 * A user as an admin manages them: the session's own shape plus the one column only the
 * people who manage accounts are shown. `userSchema` stays what `/auth/me` answers — a
 * blocked user never has a session to read it with, so `blockedAt` would always be `null`
 * there and is left out rather than carried for nothing.
 *
 * `blockedAt` is a moment rather than a flag because when an account was shut is what the
 * person reopening it asks first.
 */
export const managedUserSchema = userSchema.extend({
  blockedAt: z.iso.datetime().nullable(),
  /**
   * When the person erased their own account (`DELETE /users/me`). The row stays — the
   * stays, the money and the other party's history point at it — under a placeholder name
   * and an address nobody receives mail at, so this is what tells an admin why.
   */
  deletedAt: z.iso.datetime().nullable(),
});

export const managedUserListSchema = z.array(managedUserSchema);

/**
 * One account as its own page in the admin's section shows it: the managed shape plus how
 * much the account has behind it, so a link to its stays or its listings says whether
 * following it is worth a click.
 *
 * `bookingCount` counts every stay the account took, whatever its status — the same set
 * `GET /bookings?guestId=` lists. `listingCount` counts the listings still on offer, the
 * same set `GET /listings?ownerId=` lists: a retired one is gone to everybody.
 */
export const managedUserDetailSchema = managedUserSchema.extend({
  bookingCount: z.int().nonnegative(),
  listingCount: z.int().nonnegative(),
});

/**
 * Whether an account may sign in, as a filter. It is derived from `blockedAt` and
 * `deletedAt` rather than stored beside them, so they cannot disagree; the names are the
 * filter's own because "a user whose `blockedAt` is not null" is not something anybody
 * types into a box. An erased account is neither active nor blocked: nobody can reopen it.
 */
export const userStatusSchema = z.enum(["ACTIVE", "BLOCKED", "DELETED"]);

export const UserStatus = userStatusSchema.enum;

/**
 * Two orderings over the one column every account has. An ordering by name or address was
 * left out on purpose: the `name` and `email` filters below already find one account, and a
 * third key would be a third index for a list an admin reads by recency.
 */
export const userSortSchema = z.enum(["newest", "oldest"]);

/**
 * The query of `GET /users`, as it arrives in the URL — the shape `bookingQuerySchema`
 * has, over accounts.
 *
 * `email` is a part of an address rather than a whole one, matched without regard to
 * case: an admin looking for somebody types what they remember of it. It is trimmed and
 * lower-cased the way a registration is, because that is how every stored address was
 * written, and a box holding nothing but spaces is refused rather than read as "any" — a
 * filter that looks set and matches everything is the one a person cannot see through.
 *
 * `name` is a part of a name, matched without regard to case as well, but not lower-cased
 * here: a name is stored as its owner typed it, so it is the match that ignores case rather
 * than the term. Bounded by what `nameSchema` lets a name be.
 */
export const userQuerySchema = z.object({
  role: blank(roleSchema.optional()),
  status: blank(userStatusSchema.optional()),
  name: blank(
    z
      .string()
      .trim()
      .min(1, {
        error: rule(
          "NAME_FILTER_REQUIRED",
          "Type at least one character of the name",
        ),
      })
      .max(100, {
        error: rule(
          "NAME_FILTER_TOO_LONG",
          "A name is never longer than 100 characters",
          { maximum: 100 },
        ),
      })
      .optional(),
  ),
  email: blank(
    z
      .string()
      .trim()
      .min(1, {
        error: rule(
          "EMAIL_FILTER_REQUIRED",
          "Type at least one character of the address",
        ),
      })
      .max(254, {
        error: rule(
          "EMAIL_FILTER_TOO_LONG",
          "An address is never longer than 254 characters",
          { maximum: 254 },
        ),
      })
      .toLowerCase()
      .optional(),
  ),
  sort: blank(userSortSchema.default("newest")),
  ...PAGING,
});

/**
 * One page of accounts. Paged for the reason the stays are: this is the one list on the
 * site with every visitor who ever registered in it, and nothing about it stays small.
 */
export const userPageSchema = z.object({
  items: managedUserListSchema,
  nextCursor: z.string().nullable(),
  previousCursor: z.string().optional(),
});

/**
 * What an admin may change about an account: whether it may sign in at all. A role is not
 * here — the API grants none: registration writes a `USER`, and an admin account is made
 * outside it. An admin account cannot be blocked either, which is what keeps the site from
 * losing its admins to one another. The object is strict, so a `role` still sent is a `400`
 * rather than a key stripped and a `200` that reads as a promotion done.
 *
 * `blocked` is a boolean rather than a moment: when it happened is the server's clock to
 * read, not the client's to claim. Blocking also ends every session the account holds —
 * that half is the API's, and nothing a client sends can skip it.
 *
 * The email and the password are not here. An admin who could rewrite an address could
 * take an account over by resetting it to their own; a password is its owner's alone.
 */
export const updateUserSchema = z.strictObject({
  blocked: z.boolean(),
});

export type ManagedUser = z.infer<typeof managedUserSchema>;
export type ManagedUserDetail = z.infer<typeof managedUserDetailSchema>;
export type UserStatus = z.infer<typeof userStatusSchema>;
export type UserSort = z.infer<typeof userSortSchema>;
export type UserQuery = z.infer<typeof userQuerySchema>;
export type UserPage = z.infer<typeof userPageSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
