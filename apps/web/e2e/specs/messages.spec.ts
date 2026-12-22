import { GUEST } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { EVERY_TARGET } from "../target";
import {
  ownGuest,
  signInThroughForm,
  signInToListing,
} from "../support/session";

test(
  "a guest writes to the host from the listing, the host sees it arrive and replies, and the guest sees the reply",
  { tag: EVERY_TARGET },
  async ({ page, pages, arrange, another }) => {
    const listing = await arrange.listing();
    // New on every attempt: the suite's accounts on the deployment keep every earlier
    // run's threads.
    const stamp = Date.now().toString(36);
    const question = `Is there somewhere to leave a bicycle overnight? (${stamp})`;
    const answer = `Yes — the shed by the gate, the code is on the door (${stamp}).`;

    // The host has their messages open before anything is written.
    const hostPage = await another();

    await hostPage.goto("/login?next=/messages");
    await pages.check(hostPage);
    await signInThroughForm(hostPage, await arrange.host());
    await expect(
      hostPage.getByRole("heading", { level: 1, name: "Messages" }),
    ).toBeVisible();
    await pages.check(hostPage);

    await signInToListing(page, pages, GUEST, listing);
    await page.getByLabel("Your question", { exact: true }).fill(question);
    await page.getByRole("button", { name: "Send to the host" }).click();

    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { level: 1, name: listing.title }),
    ).toBeVisible();
    await expect(page.getByText(question, { exact: true })).toBeVisible();
    await pages.check();

    // Without a reload: the thread arrives on the host's list, new, with the question on it.
    const thread = hostPage
      .getByRole("listitem")
      .filter({ has: hostPage.getByRole("link", { name: listing.title }) });

    await expect(thread).toBeVisible();
    await expect(thread.getByText("New", { exact: true })).toBeVisible();
    await expect(thread).toContainText(question);
    await expect(thread).toContainText(`With ${GUEST.name}`);
    await pages.check(hostPage);

    await thread.getByRole("link", { name: listing.title }).click();
    await expect(hostPage.getByText(question, { exact: true })).toBeVisible();
    await pages.check(hostPage);

    await hostPage.getByLabel("Your message", { exact: true }).fill(answer);
    await hostPage.getByRole("button", { name: "Send", exact: true }).click();
    await expect(hostPage.getByText(answer, { exact: true })).toBeVisible();
    await pages.check(hostPage);

    // And the guest, still on the thread, sees the reply come in without a reload.
    await expect(page.getByText(answer, { exact: true })).toBeVisible();
    await pages.check();
  },
);

test("a guest loads earlier messages and keeps their place in the thread", async ({
  page,
  pages,
  arrange,
}) => {
  const listing = await arrange.listing();
  await ownGuest(page, pages, "Rory Bailey");
  const id = await page.evaluate(async (listingId) => {
    const post = (path: string, value: object) =>
      fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(value),
      });

    const started = await post("/api/conversations", {
      listingId,
      body: "Message 1",
    });
    if (!started.ok) throw new Error("Could not start the thread");
    const thread = (await started.json()) as { id: string };
    for (let index = 2; index <= 23; index += 1) {
      const sent = await post(`/api/conversations/${thread.id}/messages`, {
        body: `Message ${String(index)}`,
      });
      if (!sent.ok) throw new Error("Could not arrange the message history");
    }
    return thread.id;
  }, listing.id);

  const href = `/messages/${id}`;
  await page.goto(href);
  const earlier = page.getByRole("button", { name: "Load earlier messages" });
  const messages = page.getByRole("main").getByRole("listitem");
  await expect(messages).toHaveCount(20);
  await pages.check();

  await earlier.scrollIntoViewIfNeeded();
  const anchor = page.getByText("Message 4", { exact: true });

  const top = () =>
    anchor.evaluate((element) => element.getBoundingClientRect().top);

  const before = await top();
  await earlier.click();

  await expect(messages).toHaveCount(23);
  await expect(messages.first()).toContainText("Message 1");
  await expect(messages.last()).toContainText("Message 23");
  await expect(page).toHaveURL(href);
  await expect
    .poll(async () => Math.abs((await top()) - before))
    .toBeLessThan(3);
  await pages.check();
});
