import { expect, test, type Locator } from "@playwright/test";
import { PNG } from "pngjs";

function colourPreset(red: number, blue: number) {
  return [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    "comp_1=`shader_body { ret=float3(" + red + ",0," + blue + "); }",
  ].join("\n");
}

async function centre(canvas: Locator) {
  const image = PNG.sync.read(await canvas.screenshot());
  const i = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!] as const;
}

test("the Program blends and reverses two authored preset outputs and keeps the live image on a bad load", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator("#dj-desk");
  await expect(desk).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("DJ Program ready");
  const inputs = desk.locator("input[aria-label^='Load preset for deck']");
  const load = (deck: number, name: string, text: string) =>
    inputs.nth(deck).setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  const program = page.locator("#dj-program-slot canvas");
  const fader = desk.getByRole("slider", { name: "Crossfader", exact: true });
  await load(0, "red.milk", colourPreset(1, 0));
  await expect(desk.getByTitle("red.milk")).toBeVisible();
  await load(1, "blue.milk", colourPreset(0, 1));
  await expect(desk.getByTitle("blue.milk")).toBeVisible();
  await fader.press("Home");
  await expect.poll(() => centre(program)).toEqual([255, 0, 0]);
  await fader.dblclick();
  await expect(fader).toHaveAttribute("aria-valuenow", "0.5");
  await expect.poll(() => centre(program)).toEqual([188, 0, 188]);
  await page.getByRole("button", { name: "Disco mode", exact: true }).click();
  await page.getByRole("button", { name: "Hide controls" }).click();
  await expect.poll(() => centre(program)).toEqual([188, 0, 188]);
  await page.getByRole("button", { name: "Show controls" }).click();
  await page.getByRole("region", { name: "Disco controls" }).getByRole("slider").press("End");
  await expect.poll(() => centre(program)).toEqual([0, 0, 255]);
  await page.getByRole("button", { name: "DJ desk", exact: true }).click();

  await fader.press("End");
  await expect.poll(() => centre(program)).toEqual([0, 0, 255]);
  await fader.press("Home");
  await expect.poll(() => centre(program)).toEqual([255, 0, 0]);
  await load(
    0,
    "invalid.milk",
    "PSVERSION_COMP=2\n[preset00]\ncomp_1=`shader_body { ret=missing_function(uv); }",
  );
  await expect(page.getByRole("status")).toContainText(/missing_function|unsupported/i);
  expect(await centre(program)).toEqual([255, 0, 0]);
  await load(0, "new-blue.milk", colourPreset(0, 1));
  // While A is live, watch its old red picture dissolve into the replacement blue.
  await expect
    .poll(
      async () => {
        const [r, g, b] = await centre(program);
        return r > 30 && b > 30 && g === 0;
      },
      { intervals: [10] },
    )
    .toBe(true);
  await expect.poll(() => centre(program)).toEqual([0, 0, 255]);
});

test("a deck develops its own feedback while the other deck is on air", async ({ page }) => {
  // Present the current mixer time so hardware output latency cannot keep A on screen
  // during the first screenshot of B. Both feedback graphs still run on the GPU.
  await page.addInitScript(() => {
    AudioContext.prototype.getOutputTimestamp = function () {
      return { contextTime: this.currentTime, performanceTime: performance.now() };
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("DJ Program ready");
  const preset = (deck: string) => page.getByLabel("Load preset for deck " + deck);
  const load = (deck: string, name: string, body: string) =>
    preset(deck).setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(body) });
  await load("A", "red.milk", colourPreset(1, 0));
  await expect(page.getByTitle("red.milk")).toBeVisible();
  // B gains five blue sample values per tick and retains any red it has ever seen.
  // Feeding the mixed red Program back into B turns it red or magenta.
  await load(
    "B",
    "feedback.milk",
    [
      "MILKDROP_PRESET_VERSION=201",
      "PSVERSION_WARP=2",
      "PSVERSION_COMP=2",
      "[preset00]",
      "fWaveAlpha=0",
      "warp_1=`shader_body { ret=GetPixel(uv)+float3(0,0,0.02); }",
      "comp_1=`shader_body { ret=GetPixel(uv); }",
    ].join("\n"),
  );
  await expect(page.getByTitle("feedback.milk")).toBeVisible();
  const program = page.locator("#dj-program-slot canvas");
  await expect.poll(() => centre(program)).toEqual([255, 0, 0]);
  // More than 51 logical ticks for the isolated feedback to saturate, also on 120 Hz panels.
  await page.evaluate(async () => {
    const start = performance.now();
    while (performance.now() - start < 1800) await new Promise(requestAnimationFrame);
  });
  await page.getByRole("slider", { name: "Crossfader", exact: true }).press("End");
  // The very first screenshot after the switch must already carry the mature B history.
  expect(await centre(program)).toEqual([0, 0, 255]);
});
