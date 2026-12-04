import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const milk = readFileSync(
  new URL("../../../verification/fixtures/first-light.milk", import.meta.url),
  "utf8",
);

test("a long now-playing line is cut short on the header's one row, its text kept whole", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const name = "A preset with a name far too long for the header to show all of it.milk";
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(milk) });
  const line = page.locator("#now-playing");
  await expect(line).toHaveText(name + " / synthetic stereo");

  // The wordmark, the line and the view buttons share one row, the line cut short.
  const rows = await page.locator("header").evaluate((header) =>
    [...header.children].map((child) => {
      const box = child.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    }),
  );
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row.top).toBeLessThan(rows[0]!.bottom);
  expect(await line.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});
