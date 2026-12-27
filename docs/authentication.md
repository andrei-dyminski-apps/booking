# Authentication and roles

Who is asking, and what they may do. The project itself is introduced in the [README](../README.md).

## Authentication

Implemented by hand rather than taken from Auth.js or Clerk — the parts an interview asks about are exactly the ones a library hides.

- **Passwords** are hashed with **argon2id**. A wrong password and an unknown address produce the same `401` with the same message — and take the same time to produce it: an unknown address is verified against a throwaway hash rather than answered early, because a reply that arrives in 2 ms instead of 30 names a registered user just as plainly as a different message would.
- **A pair of JWTs.** The access token is short-lived (`JWT_ACCESS_TTL`, 15 minutes by default) and nothing can revoke it before it expires — hence its lifetime. The refresh token is long-lived and revocable: it has a row in `refresh_tokens`.
- **Cookies only, never a response body.** Both tokens leave as `httpOnly` cookies, so an XSS on the frontend can act as the user but cannot carry the session away; `localStorage` never sees them. `access_token` is scoped to `/`, `refresh_token` to `/auth` — a request to `/bookings` does not carry the credential that mints new sessions. `SameSite` is `lax`, which is the CSRF defence: a cross-site POST carries no `lax` cookie.
- **The browser holds the frontend's copy of that pair, not the API's.** The API answers the frontend's proxy, which drops those `Set-Cookie` headers and re-issues the same two tokens for its own origin, translating the scopes (`/` and `/api/auth`). So the session is first-party wherever the two services are deployed, `Max-Age` still comes from `JWT_*_TTL`, and `AUTH_COOKIE_DOMAIN` matters only to a browser poking at `/docs`.
- **Rotation with reuse detection.** Every `/auth/refresh` burns the token it was given and issues the next one in the same family. Only the SHA-256 of a token is stored: a leaked table yields nothing usable, and unlike a salted password hash a digest can be looked up by equality. A token that comes back after it was already burned means a copy of it exists somewhere else — and since the two copies are indistinguishable, the whole family is revoked and the real user logs in again.
- **The guard is global.** `JwtAuthGuard` is registered through `APP_GUARD`, so a new endpoint is closed until someone marks it `@Public()`. Open routes include the catalogue reads, sign-up, sign-in, refresh, logout, and flows that use emailed one-time links.
- **Rate limiting.** `ThrottlerGuard` is registered before `JwtAuthGuard` — the limiter has to answer `429` before anything hashes a password, because argon2 spends 64 MB per attempt and an unauthenticated flood of `/auth/login` would otherwise be a flood of that. The default ceiling is 120 requests a minute per address on each route — the limiter keys a bucket by the handler and the address, so every route is counted apart; `/auth/register` and `/auth/login`, the two endpoints that answer a guess, allow 10. The three public reads of the catalogue go the other way and allow 600: the frontend caches them, so what reaches the API is a cache miss arriving from that server's single address rather than from a visitor's — and a `X-Forwarded-For` that would split the bucket back apart would split the shared cache entry with it. The key is the client address, so `TRUST_PROXY` has to match the deployment — behind an unaccounted proxy every client shares one bucket.
- The `registerSchema` and `loginSchema` rules live in `@repo/contracts` like every other contract rule, so the browser and the server validate a sign-up form with the same code.

The secrets have no fallback in the code: an unset `JWT_ACCESS_SECRET` stops the process at boot instead of shipping a key that is in a public repository. `.env.example` carries development values — replace them anywhere else, `openssl rand -hex 32` generates one.

### The same session on the frontend

The two cookie scopes are what shape the browser half of it, so it is worth reading them together: the access token is scoped to `/` and the refresh token to `/auth` on the API's host. The Next.js server therefore receives a visitor's access token and never their refresh token.

- **`apps/web/proxy.ts`** (Next.js 16 renamed `middleware.ts` to that) guards `/profile`, `/bookings`, `/messages`, `/dashboard`, `/admin` and `/guests`, and answers one question — is there an access cookie. It cannot answer more: the cookie is httpOnly and only the API holds the secret that would verify it, so this only spares the server a render nobody could see. The page behind it reads `/auth/me` anyway and copes with a `401` of its own.
- **A server render reads the API as the visitor.** `credentials: "include"` is a rule for browsers and does nothing in Node, so the transport copies the access cookie out of the request Next.js is answering. It does that for uncached reads only: the answer to a cached one goes into the Data Cache under its URL and is then served to whoever asks next.
- **An expired access token is not a signed-out user.** The browser drops that cookie after fifteen minutes while the refresh token lives a week, so the login page spends one `/auth/refresh` before it shows a form and sends the visitor on where they were going. It has to happen there: the refresh cookie's path means it is attached to a request that leaves the browser for the API and to nothing that leaves the Next.js server — neither the proxy nor a render can perform that trade.
- **The forms post straight to the API**, not through a server action that would have to re-issue both cookies with attributes copied from the backend, and they validate with `loginSchema` / `registerSchema` — the same schemas that refuse the request on the other side, so a message reads the same wherever it was produced.

## Roles

Authorization is two checks, and they are deliberately not the same check.

- **The role check** is `RolesGuard`, registered globally right after `JwtAuthGuard` so that it reads the user that one put on the request. It answers "may this kind of user call this endpoint at all" from the access token alone — no query, no row — which is why it fits a guard. `@Roles(Role.USER)` is what turns it on; a route without the decorator is open to every signed-in role.
- **The ownership check** lives in the service, next to the read, because it cannot be answered before the row is there: whether _this_ listing belongs to _this_ owner is a property of the row, and a guard that decided it would have to fetch the row the handler is about to fetch anyway. A `403` from the guard means "not your kind of endpoint", a `403` from the service means "not your row".

There are two roles, `USER` and `ADMIN`. Being a host is not one of them: whoever owns a listing hosts it, and whoever booked a stay is its guest, so one account is a guest of some stays and the host of others — the way a marketplace of this kind works, where a guest becoming a host keeps their history and their reviews. An account cannot book its own listing (`403`), and any user may publish one.

The guard is membership of a set, not a hierarchy: an ADMIN does not pass an `@Roles(Role.USER)` check by being senior to a user. A route admins may use names `ADMIN` itself, so what each role can reach is readable where the route is written rather than hidden in a comparison inside the guard — and `@Roles(Role.USER)` on "create a booking" keeps meaning what it says instead of quietly admitting the role above it. The one place a hierarchy exists is the ownership check, where an admin passes without owning anything, and that is a rule about rows.

|                         | USER, as a guest      | USER, as a host        | ADMIN             |
| ----------------------- | --------------------- | ---------------------- | ----------------- |
| read the catalogue      | ✅                    | ✅                     | ✅                |
| create a listing        | ✅                    | ✅                     | —                 |
| edit / delete a listing | —                     | their own              | any               |
| create a booking        | not their own listing | —                      | —                 |
| read bookings           | their own             | against their listings | all               |
| cancel a booking        | their own             | —                      | any               |
| review a finished stay  | the place             | the guest              | —                 |
| read guest reviews      | their own             | of guests who booked   | all               |
| remove a review         | —                     | —                      | any               |
| manage users            | —                     | —                      | any but their own |
| delete an account       | their own             | their own              | their own         |

Reading and writing are separate rules over the same row: an owner sees the stays booked against their listing and cannot cancel one out from under a guest. `GET /bookings` narrows by the caller inside the `where` rather than through a query parameter that could widen it — `side` only picks which of a user's two scopes it is — so the query cannot return a row the caller may not see.

Whether a refusal is a `403` or a `404` follows from what the caller could have found anyway. A listing that belongs to another owner answers `403` — the catalogue is readable by everyone signed in, so "exists, but not yours" says nothing new. A booking answers `404`, because nothing lets a stranger list bookings and a `403` would be the one way to learn that an id exists. The `403` on cancelling is the exception that proves it: it goes to the owner of the listing, who may already read that booking, and refuses them the second right rather than the first.

Registration always writes a `USER` — the only safe default for a public endpoint, and the whole of what a guest or a host needs. The API changes no role: an `ADMIN` account is made outside it — the seed sets it for the demo admin, anything else is a write to `users.role` in the database. Such a write reaches a signed-in session only at its next refresh, within `JWT_ACCESS_TTL`: the access token carries the role it was issued with, and nothing reads the row per request. So a route that moves money or cannot be undone does not take the token's word — waiving a host fee and blocking an account read the caller's row and answer `403` once it is no longer an active admin's.

An admin manages accounts instead of deleting them. **Blocking** stamps `users.blocked_at` and deletes every refresh token of the account in the same transaction, so no session can be refreshed; login answers `403` once the password is right, `/auth/me` answers `401`, and the access token left in a browser lapses within `JWT_ACCESS_TTL`. Only a `USER` account can be blocked — an admin's cannot, the caller's own included, so no admin can shut another out.

**Deleting an account** is its owner's alone, from the end of `/profile`, with the password typed again (`DELETE /users/me`). It erases the person, not the history: the name becomes "Deleted user", the address one at `.invalid` that receives no mail (the real one is free to register again), the password one nothing matches; every session, notification, push subscription, push preference, push task and waitlist entry goes, and the listings are retired. The stays, payments, refunds, payouts, fees, reviews and threads stay — they are the other party's history and the money's record too — and read as written by "Deleted user"; a thread with a deleted account stays to read and takes no new message. The Stripe connected account is not closed by the application; its id stays on the row. It is refused (`409`) while something is still open — a stay held or not yet over, an open dispute, a refund not settled, a host's share no payout account can receive, or a host fee still owed — the refusal naming every one, and for the site's last admin. A share a payout can still reach holds nothing back: it is paid to the connected account after the erasure.

The admin's screens are `/admin` (every listing on offer, each editable and retirable through the owner's own form) and `/admin/users` (the accounts, filtered in the URL like the stays). Each account has a page of its own, `/admin/users/[id]`, where a user's account is blocked, with links to its stays and its listings.
