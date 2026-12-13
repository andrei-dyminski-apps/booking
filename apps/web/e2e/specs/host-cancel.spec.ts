import { DEMO } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { signInThroughForm, signInToListing } from "../support/session";
import { sidebarLink } from "../support/shell";
import { dayIn, holdAndPay } from "../support/stay";

test("a host cancels a paid stay, the guest is refunded and the admin waives the fee", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing({ pricePerNightCents: 8_000 });

  await signInToListing(page, pages, DEMO.guest, listing);
  await holdAndPay(page, pages, {
    from: dayIn(listing.timeZone, 25),
    to: dayIn(listing.timeZone, 27),
    total: "$160.00",
  });

  const stayPage = page.url();
  const hostPage = await another();

  await hostPage.goto(
    `/login?next=${encodeURIComponent("/bookings?side=HOST")}`,
  );
  await pages.check(hostPage);
  const host = await arrange.host();
  await signInThroughForm(hostPage, host);

  const stay = hostPage
    .getByRole("listitem")
    .filter({ has: hostPage.getByRole("link", { name: listing.title }) });

  await expect(stay.getByText("Confirmed", { exact: true })).toBeVisible();
  await pages.check(hostPage);

  await stay.getByRole("button", { name: "Cancel as host" }).click();

  // A host refunds the guest in full under any policy, and pays a fee for it — 25% this far
  // from the check-in.
  const dialog = hostPage.getByRole("alertdialog", {
    name: "Cancel this stay?",
  });

  await expect(dialog).toContainText(
    "the guest is refunded in full and you pay a fee of $40.00 (25% of what it refunds)",
  );
  await dialog
    .getByLabel("Why are you cancelling?", { exact: true })
    .fill("A burst pipe in the kitchen.");
  await pages.check(hostPage);
  await dialog.getByRole("button", { name: "Cancel the stay" }).click();

  await expect(dialog).toBeHidden();
  await expect(stay.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(stay).toContainText("by the host");
  await pages.check(hostPage);

  // The guest's stay: cancelled by the host, for the reason given, and the whole of it back.
  await page.goto(stayPage);
  await expect(
    page.getByText(
      /^Cancelled by the host on .+: “A burst pipe in the kitchen\.”$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText("$160.00 was refunded to the card it was paid with."),
  ).toBeVisible({ timeout: 15_000 });
  await pages.check();

  await sidebarLink(hostPage, "Payouts").click();
  await expect(hostPage).toHaveURL("/dashboard/payouts");
  const hostFee = hostPage
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: listing.title });
  await expect(hostFee).toContainText("Fee $40.00, $40.00 still owed");
  await expect(hostFee.getByText("Owed", { exact: true })).toBeVisible();
  await expect(hostPage.getByText(/\$40\.00 is still owed/)).toBeVisible();
  await pages.check(hostPage);

  const admin = await another();
  await admin.goto("/login?next=/admin/users");
  await pages.check(admin);
  await signInThroughForm(admin, DEMO.admin);
  await expect(admin).toHaveURL("/admin/users");
  await pages.check(admin);
  await admin.getByRole("button", { name: "Filters" }).click();
  const filters = admin.getByRole("dialog", { name: "Filter the users" });
  await filters.getByRole("textbox", { name: "Email" }).fill(host.email);
  await pages.check(admin);
  await filters.getByRole("button", { name: "Show users" }).click();

  const user = admin
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: host.email });
  await expect(user).toBeVisible();
  await pages.check(admin);
  await user.getByRole("link", { name: "Manage" }).click();

  const adminFee = admin
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: listing.title });
  await expect(adminFee).toContainText("Fee $40.00, $40.00 still owed");
  await expect(admin.getByText(/\$40\.00 is still owed/)).toBeVisible();
  await pages.check(admin);
  await adminFee.getByRole("button", { name: "Waive" }).click();
  const waiver = admin.getByRole("dialog", { name: "Waive this fee?" });
  const reason = "Emergency repairs made the stay unsafe.";
  await waiver.getByLabel("Reason", { exact: true }).fill(reason);
  await pages.check(admin);
  await waiver.getByRole("button", { name: "Waive the fee" }).click();

  await expect(waiver).toBeHidden();
  await expect(adminFee.getByText("Waived", { exact: true })).toBeVisible();
  await expect(adminFee).toContainText(reason);
  await expect(admin.getByText(/Nothing is owed\./)).toBeVisible();
  await pages.check(admin);

  await hostPage.reload();
  await expect(hostFee.getByText("Waived", { exact: true })).toBeVisible();
  await expect(hostFee).toContainText(reason);
  await expect(hostPage.getByText(/Nothing is owed\./)).toBeVisible();
  await pages.check(hostPage);
});
