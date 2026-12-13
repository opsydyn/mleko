import { expect, test } from "@playwright/test";

test("a name split across two equation lines loads, with no repair offered", async ({ page }) => {
  // MilkDrop 2 joins a block's numbered equation lines with nothing between them, so `is_` and
  // `beat` are the one name `is_beat`. Mleko reads them the same way. projectM rejects the preset.
  await page.goto("/?clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.getByLabel("MilkDrop preset").setInputFiles({
    name: "split name.milk",
    mimeType: "text/plain",
    buffer: Buffer.from("[preset00]\nper_frame_1=k1=is_\nper_frame_2=beat*2;"),
  });
  await expect(status).toHaveText("Loaded split name.milk");
  await expect(page.getByRole("button", { name: /Load repaired copy/ })).toHaveCount(0);
});
