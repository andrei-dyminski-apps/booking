import type { Page } from "@playwright/test";

/** A photo of one colour, drawn by the browser itself, so the suite keeps no pictures. */
export const photoOf = async (page: Page, name: string, colour: string) => {
  const base64 = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    canvas.width = 1200;
    canvas.height = 800;
    if (context === null) throw new Error("No canvas to draw a photo on");
    context.fillStyle = fill;
    context.fillRect(0, 0, canvas.width, canvas.height);

    return canvas.toDataURL("image/jpeg").split(",")[1] ?? "";
  }, colour);

  return {
    name,
    mimeType: "image/jpeg",
    buffer: Buffer.from(base64, "base64"),
  };
};
