import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

// A long MP3 plays from its opening while the rest of it decodes. The two-second fixture,
// played 160 times end to end, is a valid MP3 of over five minutes and nearly 4 MB: long
// enough that the Player decodes its first mebibyte alone and readies the deck on that.
const tone = readFileSync(new URL("./fixtures/left-tone.mp3", import.meta.url));
const long = Buffer.concat(Array.from({ length: 160 }, () => tone));

const marked = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter((mark) => mark.name.startsWith("mleko:"))
        .map((mark) => [
          mark.name.slice("mleko:".length),
          {
            at: mark.startTime,
            detail: (mark as PerformanceMark).detail as Record<string, number>,
          },
        ]),
    ),
  );

test("plays a long track from its opening, then goes on with the whole of it", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("MP3 audio").setInputFiles({
    name: "long-tone.mp3",
    mimeType: "audio/mpeg",
    buffer: long,
  });
  const status = page.getByRole("status").first();
  await expect(status).toContainText("long-tone.mp3 ready");
  // Played at once, before the whole track can have joined the opening.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(status).toContainText("Playing long-tone.mp3");

  // The deck was readied on the opening alone, and the whole track came after.
  await expect.poll(async () => (await marked(page))["analysed"]).toBeDefined();
  const marks = await marked(page);
  expect(marks["decoded"]?.detail["opening"]).toBe(1);
  expect(marks["decoded"]!.detail["seconds"]).toBeLessThan(120);
  expect(marks["extended"]!.at).toBeGreaterThan(marks["ready"]!.at);
  expect(marks["extended"]!.detail["seconds"]).toBeGreaterThan(300);

  // The deck now holds the whole track, its tempo found, and plays on through it.
  const position = page.getByRole("slider", { name: "Track position" });
  await expect(position).toHaveAttribute("aria-valuetext", /of 5:2\d\.\d$/);
  const time = page.getByRole("img", { name: /^Time / });
  const first = await time.getAttribute("aria-label");
  await expect.poll(() => time.getAttribute("aria-label")).not.toBe(first);
  await expect(status).toContainText("Playing long-tone.mp3");
});
