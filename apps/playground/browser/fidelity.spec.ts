import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";

// RGB readouts from native projectM 4.1.8. Check the normal Player, without probe mode.
test("Player uses full-strength bands in both shader stages and preserves the decay tail", async ({
  page,
}) => {
  await page.goto("/?clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const load = async (file: string) => {
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(new URL("../../../verification/fixtures/" + file, import.meta.url).pathname);
    await expect(status).toHaveText("Loaded " + file);
  };
  const canvas = page.locator("canvas");
  await load("shader-bands.milk");
  const { data, width, height } = PNG.sync.read(await canvas.screenshot());
  for (const x of [0.25, 0.75]) {
    for (const [y, rgb] of [
      [0.25, [243, 243, 128]],
      [0.75, [233, 233, 128]],
    ] as const) {
      const offset = 4 * (Math.floor(height * y) * width + Math.floor(width * x));
      expect([...data.slice(offset, offset + 3)]).toEqual(rgb);
    }
  }
  await load("feedback-decay.milk");
  await page.getByRole("button", { name: "Step", exact: true }).click();
  const next = PNG.sync.read(await canvas.screenshot());
  const center = 4 * (Math.floor(next.height / 2) * next.width + Math.floor(next.width / 2));
  expect([...next.data.slice(center, center + 3)]).toEqual([250, 250, 250]);
});
