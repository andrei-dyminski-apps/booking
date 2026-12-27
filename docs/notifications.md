# Notifications, push and email

The three roads news takes to an account. The project itself is introduced in the [README](../README.md).

## Notifications and the event stream

The API tells an account about what concerns it: a host about a hold taken on their
listing, both sides of a stay about a cancellation (except whoever cancelled), and the
side of a finished stay a review is about. Each is a row in `notifications` first — the
record, paged at `GET /notifications` — and then an event on the account's live stream.

`GET /events` is that stream: Server-Sent Events over plain HTTP, one connection per
browser — one tab holds it and hands the events to the others — through the frontend's
proxy like every other request. Each `data` line is a value of
`serverEventSchema` in `@repo/contracts`; the first one of every connection is a `sync`
with the unread count, and every event after it carries the absolute count again, so a tab
that missed something is corrected by the next event rather than drifting. Each count comes
with a revision that only grows, so one that arrives late cannot overwrite a newer one. The API fans
events out through Redis pub/sub, so the instance that writes a notification does not
have to be the one holding the connection, and it closes each stream after five minutes so
the reconnect passes the guard again — a blocked account or a lapsed token does not keep a
stream open. The stream is one channel for everything the API pushes: the messages between
users are meant to arrive as new members of the same union, not as a second connection.

On the frontend a bell in the header shows the count and the latest notices, a new one is
announced with a toast, and `/notifications` is the whole feed.

## Push notifications and the installed app

The site is a Progressive Web App. The manifest makes it installable — "Install app" in the
"This device" section of `/profile` where the browser offers it, the Share sheet's "Add to
Home Screen" on an iPhone or an iPad — and a service worker (`apps/web/public/sw.js`) shows a
page of its own instead of the browser's error when a page load finds no network. It caches
nothing else: every page is personal or live.

The same section turns on Web Push for that browser. While it is on, every notice and every
message that is news to the account is also sent to it as a system notification, worded as
the bell words it and opening the page it is about — even with no tab open. The API keeps one
row per browser (`push_subscriptions`, at most ten per account, the oldest dropped first).
The same notices can also go out by email, through an outbox of their own — see
[Transactional email](#transactional-email).

A push is delivered at least once. The notice or the message writes a task into Postgres in
its own transaction (`push_tasks`, with the current subscription ids), and a relay
hands every due task to a BullMQ queue of its own (`push`) — again after its lease runs out if
Redis lost the job. The worker reads the notice or the message when it decides: one read in an
open tab meanwhile is not pushed. It then applies the account's own rules and fans the task
out into one delivery per browser from that snapshot that is still subscribed (`push_deliveries`). Before each attempt the worker checks
the current subscription, unread state and preferences again. The delivery keeps its receipt
across retries. Message pushes use the sender's current display name. The worker records
acceptance and permanent refusals and removes expired subscriptions. A `429` pauses new
requests to the same endpoint until `Retry-After`, a day at most, and does not count against
the hourly limit. The worker retries unavailable providers
after 15 s, 1 min, 4 min and 16 min before giving up. Nothing older
than a day is sent, including time the push service keeps it for an offline browser. The
service worker shows every push and keeps the newest visible message per thread. It posts a
receipt when a push arrives and when it is clicked (`POST /push/receipts`). The profile checks
that the browser's endpoint is registered to the signed-in account, and the signed-in shell
reconciles replacements made by the browser. The service worker can renew an existing
subscription without open tabs using its previous secret. Finished tasks and their deliveries are kept for
30 days. Successful sign-out, account deletion and switching accounts clear this browser's
subscription and visible notifications. The service worker can retire the endpoint at the
API after sign-out. The worker verifies the device account before showing private content.
Deleting the account removes all its subscriptions
from the API.
A different account needs a fresh browser subscription because the provider may still hold
pushes for the old endpoint. Only the push
services the browsers use are accepted as endpoints — the API posts to them, so an address of
the caller's choosing would be a request to a host of their choosing.

"Push notifications" on `/profile` holds the account's preferences, for all its browsers
(`GET`/`PATCH /push/settings`): the groups it is told about (bookings, payments, messages,
reviews, waitlist openings and, for an admin, the admin alerts), quiet hours on the clock of
the browser that last changed the quiet window, and how many distinct push tasks the API can
attempt in a rolling hour. Pushes held for quiet hours are reconsidered when the window ends
or changes. Devices
and retries of the same task share a slot in that hour. A retry outside that window needs a slot in the
current one. News suppressed by muting or the limit remains on the bell and in the inbox.

Push is optional: it needs a VAPID key pair (`VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, made by `pnpm --filter @repo/api push:keys`). The API checks that the keys
match at startup. With none of the three set
it is off and the profile page offers no switch.

## Transactional email

Open Mailpit at `http://localhost:8025` after starting Compose. Sign-up emails carry a 24-hour link. Opening it lets the mailbox owner choose their name and password and create the verified account. Sign-up and password reset requests answer the same way for existing and unknown eligible addresses. Reset links last 30 minutes and require a verified mailbox. The reset page checks the link before showing the form. A successful reset ends existing sessions and asks the member to sign in again.

To change a known password, enter the current password and choose a new one in the profile. The caller receives a fresh session, every other session ends, and a notice goes to the verified address. Changing email requires the current password and confirmation at the new address, sends a notice to the previous mailbox, and ends existing sessions. All three credential changes revoke outstanding account links, reply tokens and push subscriptions.

The seed marks demo accounts so visitors cannot change their passwords or email addresses or delete them. No mail is sent to addresses on the reserved example domains. The forgot-password form refuses these addresses with `400` `EMAIL_RECEIVES_NO_MAIL` based on the domain alone.

Mail preserves the local part as typed, normalizes the domain using IDNA, and uses case-insensitive account lookup and uniqueness. New addresses use an ASCII dot-atom local part of at most 64 octets and a DNS address of at most 254 octets after normalization. Existing accounts keep their stored address and sign-in access. The profile can still verify legacy addresses. Demo addresses at example.com stay unconfirmed. Booking, payment, waitlist and unread conversation emails are off by default. Each group can be enabled in the profile. The same news reaches a browser as Web Push through an outbox of its own — see [Push notifications and the installed app](#push-notifications-and-the-installed-app).

The production sending and receiving domain is `mail.staydesk.dev`, verified in Resend (Ireland). To recreate its setup, copy the region-specific SPF, DKIM, return-path MX and receiving MX records shown by Resend into the Vercel DNS zone. Publish `v=DMARC1; p=quarantine; rua=mailto:support@staydesk.dev` at `_dmarc.mail.staydesk.dev` and check domain verification in Resend. Register the API's `/webhooks/mail` for `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.failed`, `email.bounced`, `email.complained`, `email.suppressed` and `email.received`. Set the mail variables above on the API and use the public site as its `WEB_ORIGIN`. Email links use `SITE_ORIGIN` when valid, then the first valid `WEB_ORIGIN`. The Resend adapter requires one of these origins at startup.

When delivery is paused, support checks the reason in Resend. Once the underlying issue is resolved and the mailbox owner requests delivery again, support removes the address from Resend's suppression list. A password reset for a previously verified address rechecks suppression in the background, so the user can recover access while signed out. The user can request a new confirmation from their profile to resume transactional copies.

Pending email requests are encrypted in Postgres. A retry after an uncertain provider response uses the original payload and idempotency key for up to 24 hours from the first recorded send attempt. Set a dedicated `MAIL_SNAPSHOT_SECRET` before enabling mail to keep pending requests readable across JWT secret rotations. The worker sets aside unreadable payloads, expired retry windows and deliveries that exhaust their send attempts, retaining the stored request and failure reason in Postgres. A Resend quota refusal holds the task until the daily or monthly UTC reset. A request rate refusal uses Resend's retry delay. Ready confirmations take priority over notification copies and digests. A digest whose previous sends were all refused is rebuilt after the reset, with a fresh reply address if the conversation is still unread.

Account links start their lifetime when the worker tries to send them. A quota or rate refusal resets that lifetime if every attempt was explicitly refused. When an earlier attempt may have reached the recipient, the original lifetime stays in effect. The worker records a failure if that link expires before it can retry. Repeat requests share the same queued link, including during a quota pause. A new email-change request revokes confirmation links for previous addresses.

The outbox keeps the encrypted request for up to seven days while waiting for the provider's delivery outcome. If Resend reports a quota-related `email.failed` after accepting the request, the worker can send it again in the next quota window with a new idempotency key. The failure reason is recorded in `mail_events.provider_failure_reason`. Other delivery failures are recorded for investigation.

The mail worker sets aside permanent provider failures such as a rejected API key. Other processing failures have a budget of 24 across queue jobs, with at most six send attempts. The webhook inbox also sets aside permanent provider failures and stops after 24 processing attempts. Inspect `failed_at` and `last_error` in `mail_outbox` or `mail_events` when the logs report a set-aside ID. For a send attempt, find `email.accepted` in `mail_events` by `outbox_id`, then read the signed provider events with the same `email_id` ordered by `created_at`. A delivery event confirms that the recipient's mail server accepted the message. The inbox keeps processed events for 90 days and removes expired account links. Emails about stuck payouts and refunds link to the admin dashboard for diagnostic details.

Conversation digests accept email replies for seven days. Blocking an account, pausing its email delivery or reconfirming its address revokes existing reply addresses. Automatic responses are ignored.

[ImprovMX Free](https://improvmx.com/pricing/) forwards `support@staydesk.dev` to the owner's mailbox. The Vercel DNS zone publishes `mx1.improvmx.com` (priority 10) and `mx2.improvmx.com` (priority 20) at the apex, with SPF `v=spf1 include:spf.improvmx.com ~all`. Manage the destination and check delivery logs in ImprovMX.
