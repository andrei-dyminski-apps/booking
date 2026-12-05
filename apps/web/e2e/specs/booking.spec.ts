import { DEMO, DEMO_PASSWORD, GUEST } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { EVERY_TARGET, TARGET } from "../target";
import { signInToListing } from "../support/session";
import { dayIn, holdAndPay } from "../support/stay";

test(
  "a guest reads a listing, holds the nights, pays and lands on a confirmed stay",
  { tag: EVERY_TARGET },
  async ({ page, pages, arrange, another }) => {
    const address = {
      addressLine1: "2 Harbour Lane",
      addressLine2: "Unit B",
      latitude: 60.3913,
      longitude: 5.3221,
    };
    const listing = await arrange.listing({
      pricePerNightCents: 12_000,
      address,
    });
    const from = dayIn(listing.timeZone, 14);
    const to = dayIn(listing.timeZone, 17);

    await signInToListing(page, pages, GUEST, listing);

    // The listing: what it is, what a night costs, and which nights are free.
    await expect(page.getByText("$120.00 a night")).toBeVisible();
    await expect(
      page.getByText("A quiet room the browser suite arranged"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Availability" }),
    ).toBeVisible();
    // Without a maps key the place is the line under the title, and no map is drawn.
    if (TARGET !== "live") {
      await expect(
        page.getByRole("heading", { name: "Where you’ll be" }),
      ).toHaveCount(0);
    }
    await pages.check();

    await expect(page.getByText(address.addressLine1)).toHaveCount(0);
    await holdAndPay(page, pages, { from, to, total: "$360.00" });
    await expect(
      page.getByRole("heading", { name: "Address for check-in" }),
    ).toBeVisible();
    await expect(
      page.getByText(address.addressLine1, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Open in maps/ }),
    ).toBeVisible();
    if (TARGET !== "live") {
      await expect(page.getByTitle(/Map of the check-in address/)).toHaveCount(
        0,
      );
    }
    await expect(
      page.getByText(address.addressLine2, { exact: true }),
    ).toBeVisible();

    if (TARGET === "hermetic") {
      const admin = await another();
      await expect(
        await admin.request.post("/api/auth/login", {
          data: { email: DEMO.admin.email, password: DEMO_PASSWORD },
        }),
      ).toBeOK();
      await expect(
        await admin.request.delete(`/api/listings/${listing.id}`),
      ).toBeOK();
      await admin.goto(page.url());
      await pages.check(admin);
      await admin
        .getByRole("link", { name: "Correct check-in address" })
        .click();
      await expect(admin).toHaveURL(`/admin/listings/${listing.id}`);
      await expect(admin.getByLabel("Street address")).toHaveValue(
        address.addressLine1,
      );
      await expect(admin.getByLabel("Capacity")).toHaveCount(0);
      await pages.check(admin);
      const correctedStreet = "4 Harbour Lane";
      await admin.getByLabel("Street address").fill(correctedStreet);
      await page.bringToFront();
      await admin.getByRole("button", { name: "Save address" }).click();
      await expect(admin).toHaveURL("/admin");
      await pages.check(admin);

      await expect(
        page.getByText("Your check-in address was updated"),
      ).toBeVisible();
      await expect(
        page.getByText(correctedStreet, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(address.addressLine1, { exact: true }),
      ).toHaveCount(0);
    }
  },
);
