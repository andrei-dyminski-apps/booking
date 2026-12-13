import { DEMO } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { signInToListing } from "../support/session";
import { sidebarLink } from "../support/shell";
import {
  begunStayListing,
  dayIn,
  endStayEarly,
  holdAndPay,
  writeReview,
} from "../support/stay";

test("the admin removes a listing review and the public rating no longer counts it", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing(begunStayListing());
  const comment = "A quiet place to spend the night.";

  await signInToListing(page, pages, DEMO.guest, listing);
  await holdAndPay(page, pages, {
    from: dayIn(listing.timeZone),
    to: dayIn(listing.timeZone, 3),
    total: "$300.00",
  });
  await endStayEarly(page, pages);

  await sidebarLink(page, "Bookings").click();
  const stay = page.getByRole("listitem").filter({
    has: page.getByRole("link", { name: listing.title }),
  });
  const reviewStay = stay.getByRole("button", { name: "Review the stay" });
  await expect(reviewStay).toBeVisible();
  await pages.check();
  await reviewStay.click();
  await writeReview(page, pages, "How was the stay?", { stars: 4, comment });

  const admin = await another();
  await signInToListing(admin, pages, DEMO.admin, listing);
  const review = admin.getByRole("listitem").filter({ hasText: comment });
  await expect(review).toBeVisible();
  await expect(admin.getByText("4.0", { exact: true })).toBeVisible();
  await expect(admin.getByText("from 1 review", { exact: true })).toBeVisible();
  await review.getByRole("button", { name: "Remove", exact: true }).click();

  const dialog = admin.getByRole("alertdialog", {
    name: "Remove this review?",
  });
  await expect(dialog).toBeVisible();
  await pages.check(admin);
  await dialog.getByRole("button", { name: "Remove the review" }).click();

  await expect(dialog).toBeHidden();
  await expect(review).toHaveCount(0);
  await expect(
    admin.getByText("No reviews yet.", { exact: true }),
  ).toBeVisible();
  await pages.check(admin);

  const visitor = await another();
  await visitor.goto(`/listings/${listing.id}`);
  await expect(
    visitor.getByText("No reviews yet.", { exact: true }),
  ).toBeVisible();
  await expect(visitor.getByText(comment, { exact: true })).toHaveCount(0);
  await expect(visitor.getByText("from 1 review", { exact: true })).toHaveCount(
    0,
  );
  await pages.check(visitor);
});
