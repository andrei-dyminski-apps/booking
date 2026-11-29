import { pushConfigSchema } from "@repo/contracts";
import { expect, test } from "../support/fixtures";
import { mailLink, readMail } from "../support/inbox";
import { fillRegistration, signInThroughForm } from "../support/session";

test("a member changes their password and email, then resets the password through the inbox", async ({
  page,
  pages,
}) => {
  const stamp = String(Date.now());
  const name = "Robin Ashdown";
  const email = `account-${stamp}@e2e.example.net`;
  const newEmail = `New-${stamp}@e2e.example.net`;
  const initialPassword = "New-password1!";
  const password = "Changed-password1!";
  const newPassword = "Replacement-password1!";

  await page.goto("/register");
  await pages.check();
  await fillRegistration(page, pages, name, email, initialPassword);
  await expect(page).toHaveURL("/profile");

  const endpoint = `https://fcm.googleapis.com/fcm/send/account-${stamp}`;
  const { publicKey } = pushConfigSchema.parse(
    await page.evaluate(async () => {
      const response = await fetch("/api/push/config");
      return response.json() as Promise<unknown>;
    }),
  );
  if (publicKey === null) throw new Error("Expected push to be configured");
  const subscription = {
    endpoint,
    keys: { p256dh: publicKey, auth: "tBHItJI5svbpez7KI4CCXg" },
  };
  const subscribed = await page.evaluate(async (subscription) => {
    const response = await fetch("/api/push/subscriptions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(subscription),
    });
    return response.ok;
  }, subscription);
  expect(subscribed).toBe(true);

  // Use the real subscription API with a local stand-in for the browser's push provider.
  await page.addInitScript((subscription) => {
    if (location.pathname !== "/profile") return;
    Object.defineProperty(Notification, "permission", { value: "granted" });
    const applicationServerKey = Uint8Array.from(
      atob(subscription.keys.p256dh.replaceAll("-", "+").replaceAll("_", "/")),
      (byte) => byte.charCodeAt(0),
    ).buffer;
    let subscribed = true;
    const finishUnsubscribe = new Promise<void>((resolve) => {
      window.addEventListener("test:finish-push-unsubscribe", () => resolve(), {
        once: true,
      });
    });
    const browserSubscription = {
      endpoint: subscription.endpoint,
      options: { applicationServerKey },
      toJSON: () => subscription,
      unsubscribe: async () => {
        await finishUnsubscribe;
        subscribed = false;
        return true;
      },
    };
    Object.defineProperty(navigator.serviceWorker, "getRegistration", {
      value: async () => ({
        getNotifications: async () => [],
        pushManager: {
          getSubscription: async () =>
            subscribed ? browserSubscription : null,
        },
      }),
    });
  }, subscription);
  await page.reload();
  await expect(
    page.getByText("This device gets notifications from StayDesk", {
      exact: false,
    }),
  ).toBeVisible();
  await pages.check();

  const changePassword = page.getByRole("button", { name: "Change password" });
  await changePassword.click();
  const passwordDialog = page.getByRole("dialog", { name: "Change password" });
  await expect(passwordDialog).toBeVisible();
  await pages.check();
  await passwordDialog
    .getByLabel("Current password", { exact: true })
    .fill(initialPassword);
  await passwordDialog
    .getByLabel("New password", { exact: true })
    .fill(password);
  await passwordDialog
    .getByLabel("Confirm new password", { exact: true })
    .fill(password);
  await passwordDialog.getByRole("button", { name: "Save password" }).click();
  await expect(passwordDialog.getByRole("status")).toHaveText(
    "Password updated.",
  );
  await expect(page).toHaveURL("/profile");
  await readMail(email, "Your StayDesk password changed");
  await page.keyboard.press("Escape");
  await expect(changePassword).toBeFocused();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("test:finish-push-unsubscribe"));
  });
  await expect(
    page.getByRole("button", { name: "Turn on notifications on this device" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Change email", exact: true }).click();
  const emailDialog = page.getByRole("dialog", { name: "Change email" });
  await emailDialog.getByLabel("New email").fill(newEmail);
  await emailDialog.getByLabel("Current password").fill(password);
  await pages.check();
  await emailDialog
    .getByRole("button", { name: "Send confirmation link" })
    .click();
  await expect(emailDialog.getByRole("status")).toContainText(
    "Your current email stays active",
  );
  const changeLink = await mailLink(
    newEmail,
    "Confirm your new StayDesk email address",
    "/confirm-email",
  );
  await page.goto(changeLink.href);
  await pages.check();
  await page.getByRole("button", { name: "Confirm email" }).click();
  await page.getByRole("link", { name: "Sign in with your new email" }).click();
  await expect(page).toHaveURL("/login");
  await pages.check();
  await readMail(email, "Your StayDesk email address changed");

  await page.getByRole("link", { name: "Forgot password?" }).click();
  await pages.check();
  await page.getByLabel("Email", { exact: true }).fill(newEmail);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/you’ll receive a link shortly/)).toBeVisible();
  const resetLink = await mailLink(
    newEmail,
    "Reset your StayDesk password",
    "/reset-password",
  );
  await page.goto(resetLink.href);
  await pages.check();
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByText(/Password updated/)).toBeVisible();
  await pages.check();

  await page.goto("/login");

  await signInThroughForm(page, {
    name,
    email: newEmail,
    password: newPassword,
  });

  await expect(page).toHaveURL("/profile");
  const details = page.getByRole("main");
  await expect(details.getByText(name, { exact: true })).toBeVisible();
  await expect(details.getByText(newEmail, { exact: true })).toBeVisible();
  await pages.check();
});
