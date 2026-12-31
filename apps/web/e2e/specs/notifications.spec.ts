import { GUEST } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { EVERY_TARGET, TARGET } from "../target";
import { signInThroughForm, signInToListing } from "../support/session";
import { dayIn, holdAndPay } from "../support/stay";

test(
  "a guest books a host's listing, the host's bell counts the notices, the host marks them read and follows a payment notice to the stay",
  { tag: EVERY_TARGET },
  async ({ page, pages, arrange, another }) => {
    const listing = await arrange.listing({ pricePerNightCents: 6_000 });

    // The host, with nothing to read yet, has their notifications open.
    const hostPage = await another();

    await hostPage.goto("/login?next=/notifications");
    await pages.check(hostPage);
    await signInThroughForm(hostPage, await arrange.host());

    const bell = hostPage.getByRole("button", { name: /^Notifications/ });

    await expect(
      hostPage.getByRole("heading", { level: 1, name: "Notifications" }),
    ).toBeVisible();

    // On the deployment the host is the suite's own, with the notices of every earlier run —
    // the stays its clean-up cancelled among them — so the count starts from none unread.
    // A notice of an earlier scenario — a payment's, the setup sweep's cancellations — may
    // still reach the host meanwhile and enable the button again, so it is pressed until it
    // stays disabled; and for the same reason the bell is held there to this stay's two at
    // least, and only this listing's rows of the feed are counted. After a reseed the feed
    // is empty and has no button at all.
    const live = TARGET === "live";
    const earlier = hostPage
      .getByRole("main")
      .getByRole("button", { name: "Mark all as read" });
    const emptyFeed = hostPage.getByRole("main").getByText("Nothing yet.");

    if (live) {
      await expect(async () => {
        await expect(earlier.or(emptyFeed)).toBeVisible({ timeout: 5_000 });
        if (await emptyFeed.isVisible()) return;
        if (await earlier.isEnabled({ timeout: 5_000 }))
          await earlier.click({ timeout: 5_000 });
        // Disabled while the request is on its way too, which is not yet an answer.
        await expect(
          earlier.and(hostPage.locator('[aria-busy="false"]')),
        ).toBeDisabled({ timeout: 5_000 });
      }).toPass({ timeout: 30_000 });
    } else {
      await expect(bell).toHaveAccessibleName("Notifications");
    }
    await pages.check(hostPage);

    // A hold on the listing, then its payment: a notice to the host for each.
    await signInToListing(page, pages, GUEST, listing);
    await holdAndPay(page, pages, {
      from: dayIn(listing.timeZone, 40),
      to: dayIn(listing.timeZone, 41),
      total: "$60.00",
    });
    const paidStay = new URL(page.url()).pathname;

    // Without a reload, on the bell and in the list.
    await expect(bell).toHaveAccessibleName(
      live
        ? /^Notifications, (?:[2-9]|[1-9]\d+) unread$/
        : "Notifications, 2 unread",
    );

    // Every notice the host has on the local stacks, where the host is the test's own; this
    // listing's alone on the deployment.
    const notices = hostPage.getByRole("main").getByRole("listitem");
    const feed = live ? notices.filter({ hasText: listing.title }) : notices;

    await expect(
      feed.filter({ hasText: "New booking request (unread)" }),
    ).toContainText(listing.title);
    await expect(
      feed.filter({ hasText: "A stay was paid for (unread)" }),
    ).toContainText(listing.title);
    await pages.check(hostPage);

    await hostPage.getByRole("button", { name: "Mark all as read" }).click();

    if (!live) await expect(bell).toHaveAccessibleName("Notifications");
    await expect(feed.filter({ hasText: "(unread)" })).toHaveCount(0);
    await expect(feed).toHaveCount(2);
    await pages.check(hostPage);

    await bell.click();
    const payment = hostPage
      .getByRole("dialog", { name: "Notifications" })
      .getByRole("link", { name: /^A stay was paid for/ })
      .filter({ hasText: listing.title });
    await expect(payment).toBeVisible();
    await pages.check(hostPage);
    await payment.click();

    await expect(
      hostPage.getByRole("heading", { level: 1, name: "Hosting" }),
    ).toBeVisible();
    await expect(
      hostPage.getByRole("link", {
        name: `Listing: ${listing.title} — remove this filter`,
        exact: true,
      }),
    ).toBeVisible();
    const stay = hostPage
      .getByRole("main")
      .getByRole("listitem")
      .filter({
        has: hostPage.getByRole("link", { name: listing.title, exact: true }),
      });
    await expect(stay.getByText("Confirmed", { exact: true })).toBeVisible();
    await expect(stay).toContainText("$60.00");
    await pages.check(hostPage);
    await stay.getByRole("link", { name: "Details" }).click();

    await expect(hostPage).toHaveURL(paidStay);
    await expect(
      hostPage.getByRole("link", { name: listing.title }),
    ).toBeVisible();
    await expect(
      hostPage.getByText("Confirmed", { exact: true }),
    ).toBeVisible();
    await pages.check(hostPage);
  },
);
