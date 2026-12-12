import { observeGpu } from "./gpu-probe";
import { expect, test, type Locator } from "@playwright/test";
import { PNG } from "pngjs";

// One device presenting to three canvases, as the Rack view's screens will.

async function centre(canvas: Locator) {
  const img = PNG.sync.read(await canvas.screenshot());
  const i = 4 * (Math.floor(img.height / 2) * img.width + Math.floor(img.width / 2));
  return Array.from(img.data.subarray(i, i + 3));
}

test("presents one device to three canvases, each its own picture", async ({ page }) => {
  await page.addInitScript(observeGpu);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?scene=screens");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const screen = (name: string) => page.locator(`canvas[aria-label="${name}"]`);
  await expect.poll(() => centre(screen("Main"))).toEqual([255, 0, 0]);
  await expect.poll(() => centre(screen("Monitor 1"))).toEqual([0, 255, 0]);
  await expect.poll(() => centre(screen("Monitor 2"))).toEqual([0, 0, 255]);
  // One device for all three.
  expect(await page.evaluate(() => window.widmoProbe.stats.destroyedDevices)).toBe(0);
  expect(errors).toEqual([]);
});

test("a lost device ends every screen once, and lets each canvas go", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?scene=screens");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.evaluate(() => window.widmoProbe.loseDevice());
  await expect(page.getByRole("status")).toContainText("GPU device lost");
  for (const name of ["Main", "Monitor 1", "Monitor 2"])
    await expect(page.locator(`canvas[aria-label="${name}"]`)).toHaveCount(0);
  const stats = await page.evaluate(() => window.widmoProbe.stats);
  // loseDevice destroys the device once; closing the scope destroys it again, as for one
  // canvas. Each of the three canvases is unconfigured exactly once.
  expect(stats.unconfigured).toBe(3);
});
