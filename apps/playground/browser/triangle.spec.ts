import { writeFile } from "node:fs/promises";
import { observeGpu } from "./gpu-probe";
import { expect, test, type Locator } from "@playwright/test";
import { PNG } from "pngjs";

async function pixel(canvas: Locator, x: number, y: number) {
  const img = PNG.sync.read(await canvas.screenshot());
  const i = 4 * (Math.floor(y * img.height) * img.width + Math.floor(x * img.width));
  return Array.from(img.data.subarray(i, i + 3));
}
const bright = (rgb: number[]) => Math.max(...rgb) > 65;

test("triangle actions keep their contrast and a visible keyboard focus ring", async ({ page }) => {
  await page.goto("/?scene=triangle");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const secondary = { background: "rgb(37, 41, 42)", text: "rgb(232, 229, 221)" };
  for (const { name, background, text } of [
    { name: "Toggle mesh", background: "rgb(232, 173, 118)", text: "rgb(22, 23, 19)" },
    { name: "Change palette", ...secondary },
    { name: "Close session", ...secondary },
  ]) {
    const action = page.getByRole("button", { name });
    await page.keyboard.press("Tab");
    await expect(action).toBeFocused();
    await expect(action).toHaveCSS("outline", "2px solid rgb(255, 255, 255)");
    await expect(action).toHaveCSS("outline-offset", "3px");
    await expect(action).toHaveCSS("background-color", background);
    await expect(action).toHaveCSS("color", text);
  }
});

test("presents the GPU scene, applies a model update, resizes, and closes", async ({
  page,
}, info) => {
  await page.addInitScript(observeGpu);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?scene=triangle");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const canvas = page.locator("canvas");
  await expect.poll(async () => bright(await pixel(canvas, 0.5, 0.5))).toBe(true);
  expect(bright(await pixel(canvas, 0.05, 0.05))).toBe(false);
  await page.screenshot({ path: info.outputPath("triangle.png") });
  await page.getByRole("button", { name: "Change palette" }).click();
  await expect.poll(async () => (await pixel(canvas, 0.5, 0.5))[0]).toBeGreaterThan(235);
  expect(await page.evaluate(() => window.mlekoProbe.stats.buffers)).toBe(1);
  await page.getByRole("button", { name: "Toggle mesh" }).click();
  await expect.poll(async () => bright(await pixel(canvas, 0.5, 0.5))).toBe(false);
  await page.getByRole("button", { name: "Toggle mesh" }).click();
  await page.setViewportSize({ width: 740, height: 500 });
  await expect
    .poll(() =>
      canvas.evaluate(
        (c) =>
          c instanceof HTMLCanvasElement &&
          c.width === Math.round(c.clientWidth * devicePixelRatio),
      ),
    )
    .toBe(true);
  await expect.poll(async () => bright(await pixel(canvas, 0.5, 0.5))).toBe(true);
  await page.getByRole("button", { name: "Close session" }).click();
  await expect(page.getByRole("status")).toHaveText("Session closed");
  const stats = await page.evaluate(() => window.mlekoProbe.stats);
  expect(stats).toMatchObject({
    buffers: 2,
    destroyedBuffers: 2,
    pipelines: 1,
    destroyedDevices: 1,
    unconfigured: 1,
  });
  await writeFile(
    info.outputPath("observations.json"),
    JSON.stringify({ browser: page.context().browser()?.version(), stats }, null, 2) + "\n",
  );
  expect(errors).toEqual([]);
});

test("reports unavailable WebGPU", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
  await page.goto("/?scene=triangle");
  await expect(page.getByRole("status")).toContainText("WebGPU is unavailable");
});

test("ends the session after native device loss", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?scene=triangle");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.evaluate(() => window.mlekoProbe.loseDevice());
  await expect(page.getByRole("status")).toContainText("GPU device lost");
  await expect(page.getByRole("button")).toHaveCount(0);
});
