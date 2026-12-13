import { expect, test, type Page } from "@playwright/test";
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

async function openFidelityProbe(page: Page) {
  await page.goto("/?probe&clock=manual&profile=authentic");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  return async (file: string) => {
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/fixtures/" + file + ".milk", import.meta.url).pathname,
      );
    await expect(status).toHaveText("Loaded " + file + ".milk");
  };
}

async function readFrame(page: Page, frame: number) {
  await page.evaluate((n) => {
    const graph = window.mlekoGraph;
    for (let i = graph.stats().tick; i < n; i++) graph.step();
  }, frame);
  await expect.poll(() => page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(frame);
  return PNG.sync.read(await page.locator("canvas").screenshot());
}

test("4.1.8 blends a single outline over each overlapping fill for lowercase thickoutline", async ({
  page,
}) => {
  const load = await openFidelityProbe(page);
  await load("overlapping-shape-outlines");
  const { data, width } = await readFrame(page, 1);
  // Native 4.1.8, left edge, second outline over green, then the covered first outline.
  for (const [x, rgb] of [
    [190, [108, 147, 0]],
    [279, [128, 128, 0]],
    [360, [0, 255, 0]],
  ] as const) {
    const offset = 4 * (200 * width + x);
    expect([...data.slice(offset, offset + 3)]).toEqual(rgb);
  }
});

test("4.1.8 warp samples both UVs at texel centres and keeps equation angles separate", async ({
  page,
}) => {
  const load = await openFidelityProbe(page);
  for (const [file, left, right] of [
    ["warp-texel-alignment", [64, 64, 64], [191, 191, 64]],
    ["warp-equation-coordinates", [143, 75, 23], [111, 139, 150]],
  ] as const) {
    await load(file);
    const { data, width } = await readFrame(page, 1);
    for (const [x, y, rgb] of [
      [160, 100, left],
      [481, 301, right],
    ] as const) {
      const offset = 4 * (y * width + x);
      expect([...data.slice(offset, offset + 3)], file).toEqual(rgb);
    }
  }
});

test("a single flash with identity warp stays centred for 120 frames", async ({ page }) => {
  const load = await openFidelityProbe(page);
  await load("warp-stationary");
  for (const frame of [1, 120]) {
    const { data, width } = await readFrame(page, frame);
    let x = 0,
      y = 0,
      total = 0;
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i]!;
      total += red;
      x += (((i / 4) % width) + 0.5) * red;
      y += (Math.floor(i / 4 / width) + 0.5) * red;
    }
    expect([x / total, y / total], "centre at frame " + frame).toEqual([320, 200]);
  }
});

test("the stereo warp holds the border without bleeding into the interior", async ({ page }) => {
  const load = await openFidelityProbe(page);
  await load("warp-stereo-border");
  for (const frame of [1, 120]) {
    const { data, width } = await readFrame(page, frame);
    const red = (x: number) => data[4 * (200 * width + x)]!;
    expect(red(620)).toBeGreaterThan(180);
    expect(red(600)).toBe(0);
  }
});

test("4.1.8 preserves first-frame overlays and native equation and shader remainder", async ({
  page,
}) => {
  const load = await openFidelityProbe(page);
  for (const [file, rgb] of [
    ["comment-blur", [0, 255, 0]],
    ["eel-wide", [189, 125, 128]],
    ["shader-mod", [255, 128, 191]],
  ] as const) {
    await load(file);
    const { data, width } = await readFrame(page, 1);
    const center = 4 * (200 * width + 320);
    expect([...data.slice(center, center + 3)], file).toEqual(rgb);
  }
});

test("4.1.8 separates equation domain rules from signed shader powers", async ({ page }) => {
  const load = await openFidelityProbe(page);
  for (const [file, left, right] of [
    ["eel-feedback", [72, 111, 0], [112, 32, 0]],
    ["shader-signed-base", [32, 32, 223], [192, 192, 192]],
  ] as const) {
    await load(file);
    const { data, width } = await readFrame(page, 1);
    const rgb = (x: number) => {
      const offset = 4 * (200 * width + x);
      return [...data.slice(offset, offset + 3)];
    };
    expect([rgb(80), rgb(480)], file).toEqual([left, right]);
  }
});

test("4.1.8 blurs the previous framebuffer in its original orientation", async ({ page }) => {
  const load = await openFidelityProbe(page);
  await load("blur-source");
  // The asymmetric warp switches on at frame 30. Only the next composite sees it in blur.
  for (const frame of [30, 31]) {
    const { data, width } = await readFrame(page, frame);
    for (const x of [160, 480]) {
      for (const y of [100, 300]) {
        const offset = 4 * (y * width + x);
        const color = [x > 320 ? 255 : 0, y > 200 ? 255 : 0, 255];
        expect([...data.slice(offset, offset + 3)]).toEqual(frame === 30 ? [0, 0, 0] : color);
      }
    }
  }
});

test("4.1.8 draws the full 512-point PCM wave despite separation", async ({ page }) => {
  const load = await openFidelityProbe(page);
  await load("thin-custom-line-rows");
  for (const [frame, x, y, level] of [
    [1, 312, 198, 48],
    [30, 315, 222, 64],
    [60, 398, 264, 56],
  ] as const) {
    const { data, width } = await readFrame(page, frame);
    const offset = 4 * (y * width + x);
    expect([...data.slice(offset, offset + 3)]).toEqual([level, level, level]);
  }
});

// Lit rows from native 4.1.8 before feedback. A custom wave retains its own projection.
for (const [file, x, expected] of [
  ["warp-wave-only", 320, [88, 89, 286, 287]],
  ["wave-projection-line", 320, [123, 124, 125]],
  ["wave-projection-stereo", 320, [144, 145, 253, 254]],
  ["classic-circle-precision", 332, [231, 232]],
  ["thick-wave-background", 319, [279, 280]],
] as const) {
  test("projects the native waveform rows for " + file, async ({ page }) => {
    const load = await openFidelityProbe(page);
    await load(file);
    const { width, height, data } = await readFrame(page, 1);
    const rows = [];
    for (let y = 0; y < height; y++) if (data[4 * (width * y + x)]! > 48) rows.push(y);
    expect(rows).toEqual(expected);
  });
}
