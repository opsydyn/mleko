import { createHash } from "node:crypto";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import { observeGpu } from "./gpu-probe";
import { compare } from "./pixels";
const fixture =
  "MILKDROP_PRESET_VERSION=201\nPSVERSION_COMP=4\n[preset00]\nfWaveAlpha=0\nper_frame_1=q1=0.25;\ncomp_1=\x60shader_body {\ncomp_2=\x60ret=float3(q1,uv.x,uv.y);\ncomp_3=\x60}";
test("renders authored shader values and keeps the active scene after a GPU type error", async ({
  page,
}) => {
  await page.goto("/?probe&clock=manual");
  const input = page.getByLabel("MilkDrop preset"),
    status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const load = (name: string, source: string) =>
    input.setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(source) });
  await load("gradient.milk", fixture);
  await expect(status).toHaveText("Loaded gradient.milk");
  const img = PNG.sync.read(await page.locator("canvas").screenshot()),
    at = 4 * (Math.floor(img.height * 0.75) * img.width + Math.floor(img.width * 0.5));
  expect(Array.from(img.data.subarray(at, at + 3))).toEqual([
    expect.closeTo(64, -1),
    expect.closeTo(128, -1),
    expect.closeTo(191, -1),
  ]);
  await load("bad-type.milk", fixture.replace("float3(q1,uv.x,uv.y)", "float2(uv.x,uv.y)"));
  await expect(status).toContainText("bad-type.milk ·");
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await expect(page.locator("header")).toContainText("gradient.milk");
  expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(2);
});
test("rounds scaled texture offsets at the six measured float32 boundaries", async ({ page }) => {
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/scaled-uv-offset.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded scaled-uv-offset.milk");
  for (let frame = 1; frame <= 6; frame++) {
    if (frame > 1) await page.evaluate(() => window.mlekoGraph.step());
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const offset = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
    expect
      .soft(Array.from(image.data.subarray(offset, offset + 3)), "frame " + frame)
      .toEqual([255, 255, 255]);
  }
});
for (const blur of [false, true])
  test("retains thick wave color on the native history target, blur " + blur, async ({ page }) => {
    await page.goto("/?probe&clock=manual");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;top:0;left:0;width:640px;height:400px}",
    });
    const source = readFileSync(
      new URL("../../../verification/fixtures/thick-wave-background.milk", import.meta.url),
      "utf8",
    );
    await page.getByLabel("MilkDrop preset").setInputFiles({
      name: "waves.milk",
      mimeType: "text/plain",
      buffer: Buffer.from(
        blur
          ? source.replace(
              "sampler_fw_main,uv).rgb;",
              "sampler_fw_main,uv).rgb + 0.0*GetBlur1(uv);",
            )
          : source,
      ),
    });
    await expect(status).toHaveText("Loaded waves.milk");
    for (const tick of [1, 2]) {
      if (tick === 2) await page.evaluate(() => window.mlekoGraph.step());
      const frame = PNG.sync.read(await page.locator("canvas").screenshot());
      expect([frame.width, frame.height]).toEqual([640, 400]);
      for (const [y, rgb] of [
        [118, [26, 51, 77]],
        [119, [14, 146, 41]],
        [120, [14, 146, 41]],
        [121, [26, 51, 77]],
        [278, [26, 51, 77]],
        [279, [133, 28, 41]],
        [280, [133, 28, 41]],
        [281, [26, 51, 77]],
      ] as const) {
        const offset = (y * frame.width + 320) * 4;
        const expected = blur && tick === 1 ? [26, 51, 77] : rgb;
        for (const [channel, value] of expected.entries())
          expect(Math.abs(frame.data[offset + channel]! - value)).toBeLessThanOrEqual(1);
      }
    }
  });
for (const line of [
  { name: "flat-double-line", threshold: 128, rows: [150, 250] },
  { name: "thick-custom-line", threshold: 64, rows: [199, 200] },
]) {
  test("places " + line.name + " on the native pixel rows", async ({ page }) => {
    await page.goto("/?probe&clock=manual");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;top:0;left:0;width:640px;height:400px}",
    });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/fixtures/" + line.name + ".milk", import.meta.url).pathname,
      );
    await expect(status).toHaveText("Loaded " + line.name + ".milk");
    const frame = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([frame.width, frame.height]).toEqual([640, 400]);
    // Visible rows in projectM's first frame at this resolution.
    for (const x of [160, 320, 480]) {
      const rows = Array.from({ length: frame.height }, (_, y) => y).filter(
        (y) => frame.data[4 * (y * frame.width + x)]! > line.threshold,
      );
      expect(rows).toEqual(line.rows);
    }
  });
}

test("exposes all four native aspect lanes in both shaders after a live resize", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/shader-aspect.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded shader-aspect.milk");
  const adapter = await page.evaluate(() => window.mlekoProbe.stats);
  expect(adapter.adapter).toBeTruthy();
  expect(adapter.fallback).toBe(false);
  // Native RGB at the centers of the warp.xyz, warp.xyw, composite.xyz and composite.xyw bands.
  for (const [width, height, colors] of [
    [
      640,
      400,
      [
        [102, 64, 102],
        [102, 64, 163],
        [82, 51, 82],
        [82, 51, 131],
      ],
    ],
    [
      400,
      640,
      [
        [64, 102, 163],
        [64, 102, 102],
        [51, 82, 131],
        [51, 82, 82],
      ],
    ],
  ] as const) {
    await page.addStyleTag({
      content: `canvas{position:fixed;left:0;top:0;width:${width}px;height:${height}px}`,
    });
    await page.evaluate(() => window.mlekoGraph.step());
    const frame = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([frame.width, frame.height]).toEqual([width, height]);
    for (const [band, rgb] of colors.entries()) {
      const pixel = 4 * ((height / 2) * width + ((2 * band + 1) * width) / 8);
      for (const [channel, expected] of rgb.entries())
        expect(Math.abs(frame.data[pixel + channel]! - expected)).toBeLessThanOrEqual(1);
    }
  }
});

// Each probe holds x, y, projectM warp RGB on frame 1 and composite RGB on frame 60.
for (const { width, height, probes } of [
  {
    width: 640,
    height: 400,
    probes: [
      [0, 200, 127, 255, 253, 216, 127, 99],
      [320, 0, 79, 64, 126, 135, 191, 29],
      [639, 200, 127, 128, 253, 216, 0, 99],
      [320, 399, 79, 191, 126, 135, 64, 29],
      [0, 0, 150, 23, 181, 255, 150, 253],
      [639, 399, 150, 150, 181, 255, 23, 253],
      [160, 199, 64, 247, 253, 108, 128, 176],
      [160, 200, 64, 255, 253, 108, 127, 176],
      [480, 199, 64, 127, 2, 108, 255, 179],
      [480, 200, 64, 128, 2, 108, 0, 179],
      [319, 199, 0, 129, 3, 1, 155, 2],
      [320, 200, 0, 129, 3, 1, 27, 2],
      [316, 205, 3, 155, 23, 5, 88, 18],
      [333, 191, 7, 113, 53, 11, 231, 44],
    ],
  },
  {
    width: 400,
    height: 640,
    probes: [
      [0, 320, 80, 255, 126, 135, 127, 29],
      [200, 0, 127, 64, 253, 216, 191, 99],
      [399, 320, 80, 128, 126, 135, 0, 29],
      [200, 639, 127, 191, 253, 216, 64, 99],
      [0, 0, 150, 41, 181, 255, 169, 253],
      [399, 639, 150, 169, 181, 255, 41, 253],
      [100, 319, 40, 250, 62, 67, 128, 14],
      [100, 320, 40, 255, 62, 67, 127, 14],
      [300, 319, 40, 127, 66, 68, 255, 17],
      [300, 320, 40, 128, 66, 68, 0, 17],
      [199, 319, 0, 131, 3, 1, 152, 2],
      [200, 320, 0, 129, 3, 1, 24, 2],
      [196, 325, 3, 154, 22, 5, 89, 18],
      [213, 311, 7, 114, 59, 11, 233, 44],
    ],
  },
] as const) {
  test(`renders projectM polar mesh coordinates and angle seams at ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 900 });
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content: `canvas{position:fixed;left:0;top:0;width:${width}px;height:${height}px}`,
    });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/fixtures/shader-polar.milk", import.meta.url).pathname,
      );
    await expect(status).toHaveText("Loaded shader-polar.milk");
    const gpu = await page.evaluate(() => window.mlekoProbe.stats);
    expect(gpu.adapter).toBeTruthy();
    expect(gpu.fallback).toBe(false);
    for (const [tick, rgbOffset] of [
      [1, 2],
      [60, 5],
    ] as const) {
      await page.evaluate((target) => {
        while (window.mlekoGraph.stats().tick < target) window.mlekoGraph.step();
      }, tick);
      expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(tick);
      const frame = PNG.sync.read(await page.locator("canvas").screenshot());
      expect([frame.width, frame.height]).toEqual([width, height]);
      for (const probe of probes) {
        const [x, y] = probe;
        const pixel = 4 * (y * width + x);
        for (let c = 0; c < 3; c++) {
          expect(
            Math.abs(frame.data[pixel + c]! - probe[rgbOffset + c]!),
            `frame ${tick} at ${x},${y} channel ${c}`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  });
}

test("interpolates the native composite hue grid across position and time", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/shader-hue.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded shader-hue.milk");
  const adapter = await page.evaluate(() => window.mlekoProbe.stats);
  expect(adapter.adapter).toBeTruthy();
  expect(adapter.fallback).toBe(false);
  // Four corners, an asymmetric interior point and two points in the amplified interpolation patch.
  const points = [
    [0, 0],
    [639, 0],
    [0, 399],
    [639, 399],
    [421, 123],
    [27, 22],
    [41, 11],
  ] as const;
  for (const [tick, colors] of [
    [
      1,
      [
        [174, 255, 240],
        [223, 255, 205],
        [211, 244, 255],
        [251, 255, 175],
        [216, 254, 212],
        [103, 235, 10],
        [105, 245, 227],
      ],
    ],
    [
      60,
      [
        [186, 255, 226],
        [201, 255, 218],
        [195, 236, 255],
        [255, 247, 184],
        [208, 251, 217],
        [112, 221, 140],
        [114, 238, 109],
      ],
    ],
    [
      120,
      [
        [204, 255, 213],
        [185, 255, 233],
        [185, 231, 255],
        [255, 239, 199],
        [204, 249, 224],
        [108, 212, 35],
        [110, 233, 12],
      ],
    ],
  ] as const) {
    await page.evaluate((target) => {
      while (window.mlekoGraph.stats().tick < target) window.mlekoGraph.step();
    }, tick);
    expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(tick);
    const frame = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([frame.width, frame.height]).toEqual([640, 400]);
    for (const [i, [x, y]] of points.entries()) {
      const pixel = 4 * (y * frame.width + x);
      for (const [channel, expected] of colors[i]!.entries())
        expect(
          Math.abs(frame.data[pixel + channel]! - expected),
          `frame ${tick} at ${x},${y} channel ${channel}`,
        ).toBeLessThanOrEqual(1);
    }
  }
});

for (const wrap of [0, 1]) {
  test(
    "matches native composite main samplers across both seams with bTexWrap=" + wrap,
    async ({ page }, info) => {
      await page.addInitScript(observeGpu);
      await page.goto("/?probe&clock=manual");
      const status = page.getByRole("status");
      await expect(status).toHaveText("Ready");
      await page.addStyleTag({
        content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
      });
      const file = new URL(
        "../../../verification/fixtures/composite-main-wrap.milk",
        import.meta.url,
      );
      const source = readFileSync(file, "utf8").replace("bTexWrap=0", "bTexWrap=" + wrap);
      await page.getByLabel("MilkDrop preset").setInputFiles({
        name: "composite-main-wrap.milk",
        mimeType: "text/plain",
        buffer: Buffer.from(source),
      });
      await expect(status).toHaveText("Loaded composite-main-wrap.milk");
      const gpu = await page.evaluate(() => window.mlekoProbe.stats);
      expect(gpu.adapter).toBeTruthy();
      expect(gpu.fallback).toBe(false);
      const png = await page
        .locator("canvas")
        .screenshot({ path: info.outputPath("composite.png") });
      const frame = PNG.sync.read(png);
      expect([frame.width, frame.height]).toEqual([640, 400]);
      // Each native row contains the changing channel for GetPixel, sampler_main, FC, FW, PC and PW.
      const probes = [
        { channel: 0, expected: [191, 191, 0, 191, 0, 255] },
        { channel: 0, expected: [64, 64, 255, 64, 255, 0] },
        { channel: 1, expected: [191, 191, 0, 191, 0, 255] },
        { channel: 1, expected: [64, 64, 255, 64, 255, 0] },
        { channel: 0, expected: [255, 255, 255, 255, 255, 255] },
        { channel: 1, expected: [191, 191, 191, 191, 255, 255] },
      ];
      for (const [row, { channel, expected }] of probes.entries()) {
        for (const [column, value] of expected.entries()) {
          const x = Math.floor(((column + 0.5) * frame.width) / 6);
          const y = Math.floor(((row + 0.5) * frame.height) / 6);
          const pixel = 4 * (y * frame.width + x);
          expect
            .soft(Math.abs(frame.data[pixel + channel]! - value), `row ${row}, sampler ${column}`)
            .toBeLessThanOrEqual(1);
        }
      }
    },
  );
}

test("matches native luminance weights and color mixes in warp and composite", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/shader-luminance.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded shader-luminance.milk");
  const adapter = await page.evaluate(() => window.mlekoProbe.stats);
  expect(adapter.adapter).toBeTruthy();
  expect(adapter.fallback).toBe(false);
  const frame = PNG.sync.read(await page.locator("canvas").screenshot());
  expect([frame.width, frame.height]).toEqual([640, 400]);
  // Native band centers for RGB primaries, mixed colors, and scalar/float2/float4 arguments.
  const colors = [
    [82, 125, 74],
    [105, 123, 140],
    [70, 116, 124],
    [74, 82, 125],
    [140, 105, 123],
    [124, 70, 116],
  ];
  for (const [band, rgb] of colors.entries()) {
    const x = Math.floor(((band + 0.5) * frame.width) / colors.length);
    const pixel = 4 * (200 * frame.width + x);
    for (const [channel, expected] of rgb.entries())
      expect(Math.abs(frame.data[pixel + channel]! - expected)).toBeLessThanOrEqual(1);
  }
});

test("normalizes the blur kernel before writing half-level colors to feedback targets", async ({
  page,
}) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;top:0;left:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/blur-rounding.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded blur-rounding.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  const frame = PNG.sync.read(await page.locator("canvas").screenshot());
  expect([frame.width, frame.height]).toEqual([640, 400]);
  // The fixture amplifies alternating low-intensity rows by 32 after blur.
  for (const y of [50, 200, 350]) {
    const pixel = 4 * (y * frame.width + 320);
    expect([...frame.data.subarray(pixel, pixel + 3)]).toEqual([32, 96, 160]);
  }
});

test("accumulates the four horizontal blur pairs across RGBA8 rounding boundaries", async ({
  page,
}) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;top:0;left:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/horizontal-blur-stripes.milk", import.meta.url)
        .pathname,
    );
  await expect(status).toHaveText("Loaded horizontal-blur-stripes.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  const rendered = PNG.sync.read(await page.locator("canvas").screenshot());
  const native = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/pastel-horizontal-blur/stripes.png", import.meta.url),
    ),
  );
  // One red-channel level over 3% of this frame gives a mean RGB error of 0.01.
  expect(compare(rendered, native).mae).toBeLessThanOrEqual(0.01);
});

test("drops a programmable scene, resizes its blur targets and releases its buffers on replacement", async ({
  page,
}) => {
  // A tall window, so the canvas this test later sizes to 640 by 400 still fits above the
  // transport. In the default window it would run under the buttons and take their clicks,
  // and the test would then depend on how tall the transport happens to be.
  await page.setViewportSize({ width: 960, height: 1100 });
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const source =
    fixture.replace(
      "ret=float3(q1,uv.x,uv.y)",
      "ret=GetMain(uv)+GetBlur1(uv)+GetBlur2(uv)+GetBlur3(uv)",
    ) +
    "\nshapecode_0_enabled=1\nshapecode_0_rad=0.5\nshapecode_0_sides=6\nshape_0_per_frame1=ang=time;";
  await page
    .locator("canvas")
    .drop({ files: { name: "hex.milk", mimeType: "text/plain", buffer: Buffer.from(source) } });
  await expect(status).toHaveText("Loaded hex.milk");
  const step = page.getByRole("button", { name: "Step", exact: true });
  await step.click();
  await step.click();
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  expect(
    image.data[4 * (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2))],
  ).toBeGreaterThan(100);
  const held = await page.evaluate(() => window.mlekoProbe.stats);
  await page.addStyleTag({ content: "canvas{width:640px;height:400px}" });
  await step.click();
  const resized = await page.evaluate(() => window.mlekoProbe.stats);
  // Two feedback textures, six blur targets, the full-resolution warp and composite targets and
  // the flipped rows the shape is filled on.
  expect(resized.textures - held.textures).toBe(11);
  expect(resized.destroyedTextures - held.destroyedTextures).toBe(11);
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/first-light.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded first-light.milk");
  await step.click();
  expect(await page.evaluate(() => window.mlekoGraph.stats().pipelines)).toBe(4);
  await page.getByRole("button", { name: "Close session" }).click();
  await expect(status).toHaveText("Session closed");
  const final = await page.evaluate(() => window.mlekoProbe.stats);
  expect(final.buffers).toBe(final.destroyedBuffers);
  expect(final.textures).toBe(final.destroyedTextures);
  expect(final.fallback).toBe(false);
});
test("recovers from a missing image, samples its texels and releases it on scene replacement", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 1100 });
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const input = page.getByLabel("MilkDrop preset");
  const source = fixture
    .replace("shader_body {", "sampler sampler_cells; shader_body {")
    .replace("float3(q1,uv.x,uv.y)", "tex2D(sampler_cells,float2(0.5,0.5))");
  const load = () =>
    input.setInputFiles({
      name: "image.milk",
      mimeType: "text/plain",
      buffer: Buffer.from(source),
    });
  const asset = /\/cells[^/]*\.png$/;
  await page.route(asset, (route) => route.fulfill({ status: 404 }));
  await load();
  await expect(status).toContainText("Texture load failed: 404");
  await expect(page.locator("header")).not.toContainText("image.milk");
  await page.unroute(asset);
  const download = page.waitForResponse((r) => asset.test(r.url()));
  await load();
  await expect(status).toHaveText("Loaded image.milk");
  const response = await download;
  expect(
    createHash("sha256")
      .update(await response.body())
      .digest("hex"),
  ).toBe("1900f6ab17c4ecc27e0cebcd1e2b7f36c5c4e085999672d60d566c87985fde72");
  const rgb = await page.evaluate(async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const ctx = new OffscreenCanvas(256, 256).getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const four = ctx.getImageData(127, 127, 2, 2).data;
    return [0, 1, 2].map((i) => (four[i]! + four[i + 4]! + four[i + 8]! + four[i + 12]!) / 4);
  }, response.url());
  const png = PNG.sync.read(await page.locator("canvas").screenshot());
  const at = 4 * (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2));
  rgb.forEach((v, i) => expect(Math.abs(v - png.data[at + i]!)).toBeLessThan(2));
  const stats = () => page.evaluate(() => ({ ...window.mlekoProbe.stats }));
  const held = await stats();
  // Two feedback textures, the warp and composite targets and the image.
  expect(held.textures - held.destroyedTextures).toBe(5);
  await page.addStyleTag({ content: "canvas{width:610px;height:380px}" });
  await page.getByRole("button", { name: "Step", exact: true }).click();
  expect((await stats()).textures - held.textures).toBe(4);
  await input.setInputFiles(
    new URL("../../../verification/fixtures/first-light.milk", import.meta.url).pathname,
  );
  await expect(status).toHaveText("Loaded first-light.milk");
  await expect
    .poll(async () => {
      const s = await stats();
      return s.textures - s.destroyedTextures;
    })
    .toBe(2);
  await page.getByRole("button", { name: "Close session" }).click();
  await expect(status).toHaveText("Session closed");
  const final = await stats();
  expect(final.textures).toBe(final.destroyedTextures);
});
const noise2D = "tex2D(sampler_noise_lq,uv)";
const noise3D = "tex3D(sampler_noisevol_lq,float3(uv,time))";
const pointNoise = "tex2D(sampler_pw_noise_lq,uv)";
for (const [name, warpSample, sample, liveTextures] of [
  ["2D", pointNoise, noise2D, 5],
  ["3D", noise3D, noise3D, 5],
  ["2D and 3D in reversed slots", pointNoise + ".rgb+" + noise3D, noise3D + ".rgb+" + noise2D, 6],
] as const)
  test("shares " + name + " noise across warp and composite and releases it", async ({ page }) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    const input = page.getByLabel("MilkDrop preset");
    const source =
      "MILKDROP_PRESET_VERSION=201\nPSVERSION_WARP=2\nPSVERSION_COMP=2\n[preset00]\nfWaveAlpha=0\nwarp_1=`shader_body {ret=tex2D(sampler_pw_main,uv).rgb+" +
      warpSample +
      ".rgb;}\ncomp_1=`shader_body {ret=" +
      sample +
      ".rgb;}";
    await input.setInputFiles({
      name: "dual-noise.milk",
      mimeType: "text/plain",
      buffer: Buffer.from(source),
    });
    await expect(status).toHaveText("Loaded dual-noise.milk");
    const live = () =>
      page.evaluate(
        () => window.mlekoProbe.stats.textures - window.mlekoProbe.stats.destroyedTextures,
      );
    await expect.poll(live).toBe(liveTextures);
    if (liveTextures === 6) {
      const volumeOnly = source
        .replace(warpSample + ".rgb", noise3D + ".rgb")
        .replace(sample + ".rgb", noise3D + ".rgb");
      await input.setInputFiles({
        name: "volume-only.milk",
        mimeType: "text/plain",
        buffer: Buffer.from(volumeOnly),
      });
      await expect(status).toHaveText("Loaded volume-only.milk");
      await expect.poll(live).toBe(5);
    }
    await input.setInputFiles(
      new URL("../../../verification/fixtures/first-light.milk", import.meta.url).pathname,
    );
    await expect(status).toHaveText("Loaded first-light.milk");
    await expect.poll(live).toBe(2);
    await page.getByRole("button", { name: "Close session" }).click();
    await expect.poll(live).toBe(0);
  });
test("presents the native warp and composite random colours at every logical frame", async ({
  page,
}) => {
  test.setTimeout(60000);
  const trace = readFileSync(
    new URL("../../../verification/classic/rand-frame/warp-composite.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split("\n");
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/rand-frame.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded rand-frame.milk");
  const canvas = page.locator("canvas");
  for (let frame = 0; frame < 120; frame++) {
    if (frame) await page.evaluate(() => window.mlekoGraph.step());
    const image = PNG.sync.read(await canvas.screenshot());
    for (const [stage, channels] of [
      [0, [0, 1, 2]],
      [1, [3, 2, 1]],
    ] as const) {
      const values = trace[2 * frame + stage]!.split(" ");
      expect(values.slice(0, 2)).toEqual([String(frame), stage === 0 ? "warp" : "comp"]);
      const at =
        4 *
        (Math.floor(image.height / 2) * image.width +
          Math.floor(image.width * (stage === 0 ? 0.25 : 0.75)));
      for (const [i, lane] of channels.entries()) {
        const expected = Math.round(Number(values[2 + lane]) * 255);
        expect(
          Math.abs(image.data[at + i]! - expected),
          `frame ${frame} stage ${stage} channel ${i}`,
        ).toBeLessThanOrEqual(1);
      }
    }
  }
});
const manifest = process.env.MLEKO_MILK_CORPUS;
{
  const external = (manifest ? JSON.parse(readFileSync(manifest, "utf8")) : []) as {
    name: string;
    file: string;
    reference: string;
    projectM?: string;
    sha256?: string;
  }[];
  if (manifest && !external.length) throw new Error("Empty preset comparison manifest");
  const retained = [
    ["animated-shape-instances", "animated-shapes"],
    ["collapsed-blur-ranges", "custom-blur-ranges/collapsed"],
    ["custom-blur-ranges", "custom-blur-ranges"],
    ["shader-tan", "shader-tan"],
    ["multi-images", "multi-images/fixture"],
    ["missing-image", "missing-images/fixture"],
    ["bounded-loop-types", "loops-and/fixture"],
    ["echo-circle", "circle"],
    ["vector-grid", "vectors"],
    ["blur-pyramid", "blur-levels"],
    ["deep-blur-stripes", "deep-blur/fixture"],
    ["warp-rotation-translation", "fractopia-warp/fixture"],
    ["sampled-difference", "fractopia-frame4/fixture"],
    ["remainder-clamp", "astral-remainder/fixture"],
    ["int-floor", "int-floor/fixture"],
    ["comment-blur", "ouboros-blur/fixture"],
    ["custom-dot-cells", "ouboros-dots/fixture"],
    ["composite-mesh-uv", "ouboros-composite/fixture"],
    ["warp-mesh-precision", "ouboros-warp-mesh/fixture"],
    ["per-pixel-polar-precision", "per-pixel-polar/fixture"],
    ["mirrored-uv-offset", "ouboros-mirrored-offset/fixture"],
    ["literal-sum-order", "ouboros-mirrored-offset/literal-sum-order"],
    ["scaled-cosine", "ouboros-scaled-cosine/fixture"],
    ["dot-ties", "ouboros-dot-ties/fixture"],
    ["product-sums", "ouboros-product-sums/fixture"],
    ["classic-circle-precision", "ouboros-classic-circle/fixture"],
    ["dot-viewport-rounding", "ouboros-viewport-product/fixture"],
    ["preset-float-values", "slowfast-float-values/fixture"],
    ["classic-line-row-ties", "slowfast-line-ties/fixture"],
    ["wave-alpha-float32", "liquid-beats-wave-alpha/fixture"],
    ["motion-vector-snap", "girlie-motion-snap/fixture"],
    ["shape-outline-lines", "girlie-shape-outlines/fixture"],
    ["motion-vector-divert", "free-to-feel/motion-fixture"],
    ["video-echo-ties", "free-to-feel/echo-fixture"],
    ["compound-product-literal", "mindblob-compound/fixture"],
    ["warp-angle", "vertigo-warp-angle/fixture"],
    ["double-line-slopes", "vertigo-double-line/fixture"],
    ["noise-coordinate-sum", "explosion-noise-dither/fixture"],
    ["composite-polar-precision", "lightning-composite-polar/fixture"],
    ["stored-product-offset", "vertigo-stored-product/fixture"],
    ["textured-shape-rows", "vertigo-textured-rows/fixture"],
    ["product-chain-order", "spiral-product-chain/fixture"],
    ["sampled-product-fusion", "spiral-sampled-fusion/fixture"],
    ["widened-difference-sum", "mucus-widened-difference/fixture"],
    ["uniform-product-order", "mucus-uniform-products/fixture"],
    ["third-lane-fusion", "lightning-third-lane/fixture"],
    ["darkened-centre-fan", "lightning-darkened-centre/fixture"],
    ["literal-product-regroup", "drain-literal-product/fixture"],
    ["literal-product-lanes", "drain-literal-grouping/fixture"],
    ["displaced-sample-coordinate", "lightning-coordinate-barrier/fixture"],
    ["sampled-compound-product", "liquid-sampled-compound/fixture"],
    ["additive-shape-fan", "liquid-shape-rows/fixture"],
    ["accumulated-neighbour-sum", "liquid-accumulated-sum/fixture"],
    ["literal-product-third-lane", "roulette-literal-lanes/fixture"],
    ["thin-custom-line-rows", "roulette-beat-wave-rows/fixture"],
    ["nan-wave-alpha", "daydreamer-nan-registers/fixture"],
    ["stored-product-factor", "mucus-stored-factor/fixture"],
    ["sampled-noise-color", "mucus-sampled-noise/fixture"],
    ["roam-vectors", "mucus-roam-vectors/fixture"],
    ["stored-constant-sum", "mucus-roam-vectors/fixture-sum"],
    ["spiro-corner-tie", "gentle-spiro-rows/fixture"],
    ["main-samplers", "component-writes"],
    ["noise-lq", "noise-lq"],
    ["noise-hq", "noise-hq"],
    ["noise-mq", "noise-mq/fixture"],
    ["wave-mode", "wave-mode"],
    ["spiro-row-tie", "spiro-line-rows/fixture"],
    ["overlapping-shape-outlines", "dual-composite/fixture"],
    ["composite-int-product", "final-imports/composite-int-product"],
    ["shader-frame-cells", "final-imports/shader-frame-cells"],
    ["remainder-and-border", "shader-remainder/fixture"],
    ["warp-translation", "gentle-warp-translation/fixture"],
    ["tangent-product", "gentle-product/fixture"],
    ["blur-decode-precision", "gentle-tangent/fixture"],
    ["warp-color-rounding", "gentle-texels/fixture"],
    ["warp-radius-precision", "gentle-feedback/fixture"],
    ["warp-original-rows", "distant-history/fixture"],
    ["composite-uv-alias", "distant-point/fixture"],
    ["unwritten-cosine", "organic-light/fixture"],
    ["shader-grouped-constructor", "eight-composites/fixture"],
    ["shader-comma", "shader-parentheses/fixture"],
    ["animated-darken", "animated-darken/fixture"],
    ["animated-invert", "animated-invert/fixture"],
    ["animated-gamma", "animated-gamma/fixture"],
    ["echo-zoom", "echo-zoom"],
    ["shader-input-writes", "shader-inputs/writes"],
    ["shader-packed-matrix", "shader-inputs/matrix"],
    ["shader-inputs", "shader-inputs"],
    ["echo-alpha-orientation", "echo-alpha-orientation"],
    ["scalar-noise-coordinates", "noise-hq/scalar-coordinates"],
    ["rand-frame", "rand-frame"],
    ["eel-rand", "eel-rand"],
    ["warp-unit-zero", "warp-unit-zero"],
    ["sampler-coordinates", "sampler-coordinates"],
    ["shader-conversions", "shader-conversions"],
    ["mixed-vector-product", "mixed-vector-product"],
    ["shader-declarations", "shader-declarations"],
    ["warp-mesh-rows", "tiling-six-pixels/mesh-rows"],
  ].map(([name, directory]) => ({
    name: name!,
    file: new URL("../../../verification/fixtures/" + name + ".milk", import.meta.url).pathname,
    reference: new URL("../../../verification/classic/" + directory, import.meta.url).pathname,
  }));
  const entries: typeof external = [...retained, ...external];
  for (const item of entries)
    test(
      (retained.includes(item) ? "retained classic comparison " : "native comparison ") + item.name,
      { annotation: { type: "projectM", description: item.projectM ?? "4.1.3" } },
      async ({ page }, info) => {
        test.setTimeout(120000);
        await page.addInitScript(observeGpu);
        const projectM = item.projectM ?? "4.1.3";
        if (projectM !== "4.1.3" && projectM !== "4.1.8")
          throw new Error("Unknown projectM comparator " + projectM);
        if (item.sha256)
          expect(createHash("sha256").update(readFileSync(item.file)).digest("hex")).toBe(
            item.sha256,
          );
        const profile = projectM === "4.1.8" ? "&profile=authentic" : "";
        await page.goto("/?probe&clock=manual" + profile);
        await expect(page.getByRole("status")).toHaveText("Ready");
        await page.addStyleTag({
          content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
        });
        await page.getByLabel("MilkDrop preset").setInputFiles(item.file);
        await expect(page.getByRole("status")).toHaveText("Loaded " + item.name + ".milk");
        const gpu = await page.evaluate(() => window.mlekoProbe.stats);
        expect(gpu.adapter).toBeTruthy();
        expect(gpu.fallback).toBe(false);
        const dir = info.outputPath("comparison");
        await mkdir(dir, { recursive: true });
        const results: Record<string, ReturnType<typeof compare>> = {};
        const checkpoints =
          !retained.includes(item) && process.env.MLEKO_ALL_FRAMES
            ? Array.from({ length: 120 }, (_, i) => i + 1)
            : [1, 30, 60, 90, 120];
        for (const frame of checkpoints) {
          await page.evaluate((n) => {
            for (let i = window.mlekoGraph.stats().tick; i < n; i++) window.mlekoGraph.step();
          }, frame);
          const png = await page.locator("canvas").screenshot();
          await writeFile(join(dir, frame + ".png"), png);
          const image = PNG.sync.read(png);
          if (item.name === "spiro-row-tie" && frame === 1) {
            // These oblique endpoints each cover one additional native sample.
            for (const [x, y] of [
              [299, 219],
              [318, 280],
            ] as const) {
              const endpoint = 4 * (y * image.width + x);
              expect(Array.from(image.data.subarray(endpoint, endpoint + 3))).toEqual([64, 32, 16]);
            }
            const offset = 4 * (250 * image.width + 345);
            expect(Array.from(image.data.subarray(offset, offset + 3))).toEqual([128, 64, 32]);
          }
          if (item.name === "overlapping-shape-outlines") {
            // Instance 1 fills over the right edge of instance 0.
            const offset = 4 * (200 * image.width + 358);
            expect(Array.from(image.data.subarray(offset, offset + 3))).toEqual([0, 255, 0]);
          }
          const reference = PNG.sync.read(readFileSync(join(item.reference, frame + ".png")));
          if (item.name === "motion-vector-snap" || item.name === "shape-outline-lines") {
            // Snapped smooth-line coverage. Endpoints a hair from projectM's still move a few
            // hundred pixels by a level where they cross a snapping boundary; unsnapped coverage
            // moved over 2,300 motion-vector pixels and 5,500 outline pixels at each checkpoint.
            let moved = 0;
            let far = 0;
            for (let i = 0; i < image.data.length; i += 4) {
              const levels = Math.max(
                ...[0, 1, 2].map((c) => Math.abs(image.data[i + c]! - reference.data[i + c]!)),
              );
              if (levels > 0) moved++;
              if (levels > 3) far++;
            }
            expect.soft(moved, "frame " + frame).toBeLessThanOrEqual(400);
            // Outlines drawn with rows counted from the top tie the other way at their ends and
            // move 15 to 23 pixels by more than 3 levels at each checkpoint, instead of 0 to 2.
            if (item.name === "shape-outline-lines")
              expect.soft(far, "frame " + frame).toBeLessThanOrEqual(6);
          }
          if (item.name === "uniform-product-order") {
            let moved = 0;
            for (let i = 0; i < image.data.length; i += 4)
              if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) moved++;
            // From frame 74 the warp mesh moves one pixel of the coordinate before it is displaced.
            expect.soft(moved, "frame " + frame).toBeLessThanOrEqual(1);
          }
          if (item.name === "motion-vector-divert" || item.name === "video-echo-ties") {
            let moved = 0;
            let far = 0;
            for (let i = 0; i < image.data.length; i += 4) {
              const levels = Math.max(
                ...[0, 1, 2].map((c) => Math.abs(image.data[i + c]! - reference.data[i + c]!)),
              );
              if (levels > 0) moved++;
              if (levels > 3) far++;
            }
            // Capping the vector counts' values instead of their whole parts moves 39,000 to
            // 79,000 pixels by more than 3 levels from frame 60, where the counts pass 64 and 48.
            if (item.name === "motion-vector-divert")
              expect.soft(far, "frame " + frame).toBeLessThanOrEqual(500);
            // Echo passes rounded half to even, or rounded apart and then summed, move 128,000
            // pixels by a level at frame 1, where the image's levels are ties.
            else expect.soft(moved, "frame " + frame).toBeLessThanOrEqual(10);
          }
          if (
            item.name === "custom-dot-cells" ||
            item.name === "composite-mesh-uv" ||
            item.name === "warp-mesh-precision" ||
            item.name === "per-pixel-polar-precision" ||
            item.name === "mirrored-uv-offset" ||
            item.name === "literal-sum-order" ||
            item.name === "scaled-cosine" ||
            item.name === "dot-ties" ||
            item.name === "product-sums" ||
            item.name === "classic-circle-precision" ||
            item.name === "dot-viewport-rounding" ||
            item.name === "preset-float-values" ||
            item.name === "classic-line-row-ties" ||
            item.name === "wave-alpha-float32" ||
            item.name === "compound-product-literal" ||
            item.name === "warp-angle" ||
            item.name === "double-line-slopes" ||
            item.name === "noise-coordinate-sum" ||
            item.name === "composite-polar-precision" ||
            item.name === "stored-product-offset" ||
            item.name === "textured-shape-rows" ||
            item.name === "product-chain-order" ||
            item.name === "sampled-product-fusion" ||
            item.name === "widened-difference-sum" ||
            item.name === "third-lane-fusion" ||
            item.name === "darkened-centre-fan" ||
            item.name === "literal-product-regroup" ||
            item.name === "literal-product-lanes" ||
            item.name === "displaced-sample-coordinate" ||
            item.name === "sampled-compound-product" ||
            item.name === "additive-shape-fan" ||
            item.name === "accumulated-neighbour-sum" ||
            item.name === "literal-product-third-lane" ||
            item.name === "thin-custom-line-rows" ||
            item.name === "nan-wave-alpha" ||
            item.name === "stored-product-factor" ||
            item.name === "sampled-noise-color" ||
            item.name === "roam-vectors" ||
            item.name === "stored-constant-sum" ||
            item.name === "spiro-corner-tie"
          ) {
            // Dots on cell boundaries, filter weights at texel boundaries and last-bit warp
            // coordinates and per-pixel inputs pass the tolerances.
            const moved = [];
            for (let i = 0; i < image.data.length; i += 4)
              if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c]))
                moved.push([(i / 4) % image.width, Math.floor(i / 4 / image.width)]);
            expect.soft(moved, "frame " + frame).toEqual([]);
          }
          results[frame] = compare(
            image,
            reference,
            retained.includes(item) || projectM === "4.1.8" || process.env.MLEKO_RGB_MASK
              ? "rgb"
              : "red",
          );
        }
        await writeFile(join(dir, "metrics.json"), JSON.stringify(results, null, 2));
        if (process.env.MLEKO_CORPUS_TIMING) {
          await page.setViewportSize({ width: 1920, height: 1200 });
          await page.addStyleTag({
            content:
              "main{padding:0;gap:0;grid-template-rows:50px 1080px 70px}canvas{position:static;width:1920px;height:1080px}",
          });
          await page.evaluate(() => window.mlekoGraph.step());
          const before = await page.evaluate(() => window.mlekoProbe.stats);
          await page.getByRole("button", { name: "Resume" }).click();
          await expect
            .poll(() => page.evaluate(() => window.mlekoGraph.stats().intervals.length), {
              timeout: 40000,
            })
            .toBeGreaterThanOrEqual(600);
          await page.getByRole("button", { name: "Pause", exact: true }).click();
          const stats = await page.evaluate(() => window.mlekoGraph.stats());
          expect([stats.width, stats.height]).toEqual([1920, 1080]);
          const held = await page.evaluate(() => window.mlekoProbe.stats);
          expect(held).toEqual(before);
          expect(held.fallback).toBe(false);
          const timings = stats.intervals.sort((a, b) => a - b);
          const quantile = (n: number) => timings[Math.ceil(n * timings.length) - 1];
          await writeFile(
            join(dir, "performance.json"),
            JSON.stringify(
              {
                browser: page.context().browser()?.version(),
                width: stats.width,
                height: stats.height,
                samples: timings.length,
                p50: quantile(0.5),
                p95: quantile(0.95),
                p99: quantile(0.99),
                estimatedMissedRefreshes: timings.reduce(
                  (n, t) => n + Math.max(0, Math.round((t * 60) / 1000) - 1),
                  0,
                ),
                resources: held,
              },
              null,
              2,
            ),
          );
        }
        for (const [frame, m] of Object.entries(results)) {
          expect.soft(m.mae, item.name + " " + frame + " mean RGB error").toBeLessThanOrEqual(3);
          expect
            .soft(m.changed, item.name + " " + frame + " changed pixels")
            .toBeLessThanOrEqual(0.03);
          expect
            .soft(m.precision ?? 1, item.name + " " + frame + " precision")
            .toBeGreaterThanOrEqual(0.9);
          expect
            .soft(m.recall ?? 1, item.name + " " + frame + " recall")
            .toBeGreaterThanOrEqual(0.9);
        }
      },
    );
}

for (const blur of [true, false]) {
  test("matches native border history on startup and resize, blur " + blur, async ({ page }) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    const authored = readFileSync(
      new URL("../../../verification/fixtures/border-allocation.milk", import.meta.url),
      "utf8",
    );
    const source = blur ? authored : authored.replace(" + 0.0*GetBlur1(uv)", "");
    await page.getByLabel("MilkDrop preset").setInputFiles({
      name: "border.milk",
      mimeType: "text/plain",
      buffer: Buffer.from(source),
    });
    await expect(page.getByRole("status")).toHaveText("Loaded border.milk");
    expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
    const widths = [640, 640, 512, 512, 513, 513];
    // Native corner red levels. The last resize preserves the rounded blur framebuffer size.
    const red = blur ? [0, 128, 0, 128, 128, 191] : [128, 191, 128, 191, 128, 191];
    for (const [i, width] of widths.entries()) {
      if (i > 0)
        await page.evaluate((w) => {
          document.querySelector("canvas")!.style.width = w + "px";
          window.mlekoGraph.step();
        }, width);
      expect(await page.evaluate(() => window.mlekoGraph.stats().tick)).toBe(i + 1);
      const image = PNG.sync.read(await page.locator("canvas").screenshot());
      expect(image.width).toBe(width);
      expect.soft([...image.data.subarray(0, 3)], "frame " + (i + 1)).toEqual([red[i], 0, 0]);
    }
  });
}

test("blends moving shape outlines over known background colors", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/shape-outline-coverage.milk", import.meta.url)
        .pathname,
    );
  await expect(status).toHaveText("Loaded shape-outline-coverage.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  // Native RGB after a 70% red outline crosses each controlled background.
  for (const [frame, row, samples] of [
    [52, 4, [[556, [52, 34, 32]]]],
    [
      57,
      12,
      [
        [564, [88, 28, 26]],
        [565, [88, 28, 26]],
        [566, [88, 28, 27]],
      ],
    ],
    [
      58,
      13,
      [
        [584, [132, 11, 10]],
        [585, [132, 11, 10]],
      ],
    ],
  ] as const) {
    await page.evaluate((target) => {
      while (window.mlekoGraph.stats().tick < target) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([image.width, image.height]).toEqual([640, 400]);
    for (const [x, rgb] of samples) {
      const offset = 4 * (row * image.width + x);
      expect
        .soft([...image.data.subarray(offset, offset + 3)], `frame ${frame} at ${x},${row}`)
        .toEqual(rgb);
    }
  }
});
test("samples a warped edge on the native side of a filter boundary", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/warp-filter-boundaries.milk", import.meta.url)
        .pathname,
    );
  await expect(status).toHaveText("Loaded warp-filter-boundaries.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const [frame, x, y, expectedRed] of [
    [19, 583, 156, 176],
    [23, 74, 156, 22],
    [33, 56, 201, 19],
    [50, 148, 372, 151],
    [96, 560, 351, 91],
  ] as const) {
    await page.evaluate((tick) => {
      while (window.mlekoGraph.stats().tick < tick) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    expect([image.width, image.height]).toEqual([640, 400]);
    const offset = 4 * (y * image.width + x);
    expect
      .soft([...image.data.subarray(offset, offset + 3)], `frame ${frame} at ${x},${y}`)
      .toEqual([expectedRed, 0, 0]);
  }
});

for (const fixture of [
  {
    name: "feedback-alpha",
    levels: [
      [2, 128, 128],
      [3, 191, 207],
    ],
  },
  {
    name: "fixed-warp-alpha",
    levels: [
      [1, 0, 0],
      [2, 64, 80],
      [3, 64, 80],
    ],
  },
] as const)
  test(
    "reads MilkDrop over and additive alpha on the next frame: " + fixture.name,
    async ({ page }) => {
      await page.addInitScript(observeGpu);
      await page.goto("/?probe&clock=manual");
      const status = page.getByRole("status");
      await expect(status).toHaveText("Ready");
      await page.addStyleTag({
        content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
      });
      await page
        .getByLabel("MilkDrop preset")
        .setInputFiles(
          new URL("../../../verification/fixtures/" + fixture.name + ".milk", import.meta.url)
            .pathname,
        );
      await expect(status).toHaveText("Loaded " + fixture.name + ".milk");
      expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
      // Native RGB levels when the authored warp or composite exposes feedback alpha.
      for (const [frame, left, right] of fixture.levels) {
        await page.evaluate((n) => {
          while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
        }, frame);
        const image = PNG.sync.read(await page.locator("canvas").screenshot());
        expect([image.width, image.height]).toEqual([640, 400]);
        for (const [x, value] of [
          [160, left],
          [480, right],
        ] as const) {
          const start = 4 * (200 * image.width + x);
          expect
            .soft([...image.data.subarray(start, start + 3)], `frame ${frame} x=${x}`)
            .toEqual([value, value, value]);
        }
      }
    },
  );

test("alternates shape instance draws without allocating new GPU resources", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/animated-shape-instances.milk", import.meta.url)
        .pathname,
    );
  await expect(status).toHaveText("Loaded animated-shape-instances.milk");
  const resources = () => page.evaluate(() => ({ ...window.mlekoProbe.stats }));
  const initial = await resources();
  expect(initial.fallback).toBe(false);
  const expected = [
    [
      [171, 68, 139],
      [171, 68, 139],
      [38, 51, 89],
      [171, 68, 139],
    ],
    [
      [98, 141, 99],
      [135, 28, 60],
      [98, 140, 99],
      [65, 25, 49],
    ],
    [
      [111, 96, 70],
      [240, 72, 139],
      [58, 89, 50],
      [101, 52, 66],
    ],
    [
      [110, 153, 102],
      [169, 28, 60],
      [137, 142, 99],
      [104, 25, 49],
    ],
  ];
  for (const [i, samples] of expected.entries()) {
    await page.evaluate((n) => {
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    }, i + 1);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    for (const [j, [x, y]] of (
      [
        [320, 200],
        [230, 200],
        [400, 200],
        [320, 90],
      ] as const
    ).entries()) {
      const offset = 4 * (640 * y + x);
      for (let c = 0; c < 3; c++)
        expect
          .soft(
            Math.abs(image.data[offset + c]! - samples[j]![c]!),
            `frame ${i + 1} pixel ${x},${y}`,
          )
          .toBeLessThanOrEqual(1);
    }
  }
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 240) window.mlekoGraph.step();
  });
  expect(await resources()).toEqual(initial);
});

test("samples the warped main image during composite blur allocation", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/composite-blur-allocation.milk", import.meta.url)
        .pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded composite-blur-allocation.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const frame of [1, 30]) {
    await page.evaluate((n) => {
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const i = 4 * (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2));
    expect.soft([...image.data.subarray(i, i + 3)], "frame " + frame).toEqual([64, 128, 191]);
  }
});

test("blends overlapping native border triangles when a radius crosses zero", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/folded-borders.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded folded-borders.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  for (const [x, y, color] of [
    [320, 200, [239, 0, 0]],
    [100, 200, [143, 128, 32]],
    [20, 200, [96, 128, 32]],
    [527, 255, [191, 64, 16]],
  ] as const) {
    const i = 4 * (y * image.width + x);
    expect.soft([...image.data.subarray(i, i + 3)]).toEqual(color);
  }
});

for (const fixture of [
  {
    file: "nearest-shape",
    frame: 2,
    row: 210,
    columns: [233, 234, 235, 287, 288],
    red: [0, 58, 255, 255, 0],
  },
  {
    file: "blur-shape-samplers",
    frame: 30,
    row: 200,
    columns: [102, 136, 422, 456],
    red: [227, 223, 255, 255],
  },
]) {
  test("matches native textured-shape sampling in " + fixture.file, async ({ page }) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    const file = fixture.file + ".milk";
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(new URL("../../../verification/fixtures/" + file, import.meta.url).pathname);
    await expect(page.getByRole("status")).toHaveText("Loaded " + file);
    expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
    await page.evaluate((frame) => {
      while (window.mlekoGraph.stats().tick < frame) window.mlekoGraph.step();
    }, fixture.frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    expect(fixture.columns.map((x) => image.data[4 * (fixture.row * image.width + x)])).toEqual(
      fixture.red,
    );
  });
}

for (const dots of [false, true]) {
  test("places a flat derivative waveform on the native rows, dots " + dots, async ({ page }) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    const source = readFileSync(
      new URL("../../../verification/fixtures/flat-derivative-wave.milk", import.meta.url),
      "utf8",
    );
    const file = "derivative.milk";
    await page.getByLabel("MilkDrop preset").setInputFiles({
      name: file,
      mimeType: "text/plain",
      buffer: Buffer.from(source.replace("bWaveDots=0", "bWaveDots=" + Number(dots))),
    });
    await expect(page.getByRole("status")).toHaveText("Loaded " + file);
    expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
    // The reference crosses the boundary between frames 41 and 42 at 640 × 400.
    const intensity = dots ? 32 : 64;
    for (const frame of [1, 41, 42, 61, 120]) {
      await page.evaluate((n) => {
        while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
      }, frame);
      const image = PNG.sync.read(await page.locator("canvas").screenshot());
      const colors = [198, 199, 200, 201, 202].map((y) => image.data[4 * (640 * y + 320)]);
      const strip = [intensity, 2 * intensity, intensity];
      expect
        .soft(colors, "frame " + frame)
        .toEqual(frame < 42 ? [...strip, 0, 0] : [0, ...strip, 0]);
    }
  });
}

for (const fixture of [
  {
    name: "motion-vector-coverage",
    x: 4,
    y: 6,
    nativeBlue: [
      [13, 51, 70, 33],
      [29, 86, 89, 32],
      [24, 50, 36, 9],
    ],
  },
  {
    name: "motion-vector-high-alpha",
    x: 10,
    y: 80,
    nativeBlue: [
      [7, 26, 29, 10],
      [25, 102, 118, 41],
      [27, 122, 125, 30],
      [10, 46, 36, 0],
    ],
  },
])
  test("matches native frame-two coverage for " + fixture.name, async ({ page }) => {
    await page.addInitScript(observeGpu);
    await page.goto("/?probe&clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/fixtures/" + fixture.name + ".milk", import.meta.url)
          .pathname,
      );
    await expect(page.getByRole("status")).toHaveText("Loaded " + fixture.name + ".milk");
    expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
    await page.evaluate(() => {
      while (window.mlekoGraph.stats().tick < 2) window.mlekoGraph.step();
    });
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    for (const [row, values] of fixture.nativeBlue.entries()) {
      for (const [column, expected] of values.entries()) {
        const at = 4 * ((row + fixture.y) * 640 + column + fixture.x) + 2;
        expect.soft(Math.abs(image.data[at]! - expected)).toBeLessThanOrEqual(2);
      }
    }
  });

test("matches projectM coverage on both axes of a rotated shape outline", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/rotated-outline-coverage.milk", import.meta.url)
        .pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded rotated-outline-coverage.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  for (const [x, y, red] of [
    [288, 135, 9],
    [341, 152, 13],
    [326, 256, 7],
    [263, 206, 7],
  ] as const) {
    expect(Math.abs(image.data[4 * (640 * y + x)]! - red)).toBeLessThanOrEqual(1);
  }
});

test("places spiro dots in the native cells on both sides of a pixel boundary", async ({
  page,
}) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/spiro-point-ties.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded spiro-point-ties.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const [frame, left, top] of [
    [4, 319, 199],
    [5, 319, 200],
    [7, 319, 200],
    [8, 320, 200],
  ] as const) {
    await page.evaluate((n) => {
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    }, frame);
    const { data, width } = PNG.sync.read(await page.locator("canvas").screenshot());
    const bright = [];
    for (let y = 198; y <= 202; y++)
      for (let x = 318; x <= 322; x++) if (data[4 * (y * width + x)]! > 128) bright.push([x, y]);
    expect.soft(bright, "frame " + frame).toEqual([
      [left, top],
      [left + 1, top],
      [left, top + 1],
      [left + 1, top + 1],
    ]);
  }
});

test("lights the native pixels where a spiro line crosses a pixel corner", async ({ page }) => {
  // projectM's flipped rows decide which column a centered-spiro line lights where it crosses
  // a row through the corner of two pixels' diamonds. In martin - gentle happiness's wave
  // these crossings fall at frames 35 and 41, and recur every six frames to frame 77.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/spiro-corner-tie.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded spiro-corner-tie.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const frame of [35, 41]) {
    await page.evaluate((n) => {
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const reference = PNG.sync.read(
      readFileSync(
        new URL(
          `../../../verification/classic/gentle-spiro-rows/fixture/${frame}.png`,
          import.meta.url,
        ),
      ),
    );
    const moved = [];
    for (let i = 0; i < image.data.length; i += 4)
      if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c]))
        moved.push([(i / 4) % image.width, Math.floor(i / 4 / image.width)]);
    expect.soft(moved, "frame " + frame).toEqual([]);
  }
});

test("covers motion-vector pixels as projectM does at an alpha of 894", async ({ page }) => {
  // ORB - Inferno draws its motion vectors at an alpha of 894 from frame 79, so one level of red
  // is a coverage step of 4.4e-6. projectM's line is one line two pixels wide, across which the
  // GPU interpolates the line's own position. This copy of Inferno copies the image in its warp,
  // so frame 79 shows the vectors on black. Drawn as the two halves of a quad, one pixel of the
  // second half, at (150, 377), was three levels darker than projectM's.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/motion-vector-quad.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded motion-vector-quad.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 79) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/inferno-line-quad/fixture/79.png", import.meta.url),
    ),
  );
  const differing = [];
  for (let i = 0; i < image.data.length; i += 4) {
    const levels = Math.max(
      ...[0, 1, 2].map((c) => Math.abs(image.data[i + c]! - reference.data[i + c]!)),
    );
    if (levels) differing.push([(i / 4) % image.width, Math.floor(i / 4 / image.width), levels]);
  }
  expect(differing).toEqual([]);
});

test("folds a literal after a blur term into the warp coordinate as projectM does", async ({
  page,
}) => {
  // ORB - Inferno samples its image at (uv-0.5)*(0.97 + rad*0.02) + 0.5 + GetBlur1(...)*0.1 - 0.01.
  // projectM's compiler folds the two literals into 0.49 and fuses the product with that. This
  // copy of Inferno writes that coordinate's x times 2^24, less its whole part, as frame 79's
  // colour. That shows any float32 step of difference where x is below 0.5. Without the fold
  // 35,373 pixels differ.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/literal-after-term.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded literal-after-term.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 79) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/inferno-literal-fold/fixture/79.png", import.meta.url),
    ),
  );
  let differing = 0;
  let lit = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing += 1;
    if (reference.data[i]! + reference.data[i + 1]! + reference.data[i + 2]! > 0) lit += 1;
  }
  expect(lit).toBe(88894);
  expect(differing).toBe(0);
});

test("darkens the first blur's edges by the coordinate projectM's quad interpolates", async ({
  page,
}) => {
  // Goody - Vertigo looks a pixel up at a position taken from the first blur. That blur's
  // vertical pass darkens toward the edges by 1 - max(x, y) of the interpolated coordinate.
  // Drawn as an oversized triangle, the coordinate was a float32 step from projectM's at most
  // columns, and at frame 70 one blur texel in row 98 of 100 fell the other side of a rounding
  // tie. The warp moved 62 pixels of frame 71 by it, and 208,460 of frame 90 differed.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/blur-edge-quad.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded blur-edge-quad.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const frame of [71, 90]) {
    await page.evaluate((frame) => {
      while (window.mlekoGraph.stats().tick < frame) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const reference = PNG.sync.read(
      readFileSync(
        new URL(
          `../../../verification/classic/vertigo-blur-quad/fixture/${frame}.png`,
          import.meta.url,
        ),
      ),
    );
    let differing = 0;
    let lit = 0;
    for (let i = 0; i < image.data.length; i += 4) {
      if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing += 1;
      if (reference.data[i]! + reference.data[i + 1]! + reference.data[i + 2]! > 0) lit += 1;
    }
    expect(lit, "frame " + frame).toBeGreaterThan(200000);
    expect(differing, "frame " + frame).toBe(0);
  }
});

test("rounds a blur sample's product with its range before adding the minimum", async ({
  page,
}) => {
  // ORB - Inferno keeps its first blur between 0.05 and 1, and its warp moves each pixel by a
  // tenth of a sample. projectM's GetBlur1 rounds the sample's product with 0.95 before adding
  // 0.05; fused, the sample was a float32 step away at one pixel in four. Frame 80 is the first
  // whose warp reads a blur that is not black: 6 of its pixels differed, and 59,959 of frame 120.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/blur-range-sample.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded blur-range-sample.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const [frame, lit] of [
    [80, 196258],
    [120, 245430],
  ] as const) {
    await page.evaluate((frame) => {
      while (window.mlekoGraph.stats().tick < frame) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const reference = PNG.sync.read(
      readFileSync(
        new URL(
          `../../../verification/classic/inferno-blur-range/fixture/${frame}.png`,
          import.meta.url,
        ),
      ),
    );
    let differing = 0;
    let found = 0;
    for (let i = 0; i < image.data.length; i += 4) {
      if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing += 1;
      if (reference.data[i]! + reference.data[i + 1]! + reference.data[i + 2]! > 0) found += 1;
    }
    expect(found, "frame " + frame).toBe(lit);
    expect(differing, "frame " + frame).toBe(0);
  }
});

test("rounds a held coordinate before an offset and fuses the offset's second lane", async ({
  page,
}) => {
  // Flexi + bdrv - what to do [Phat edit], showing its stored image. Its warp holds
  // `uv_y = 0.5 + (…-0.5)*0.99` and samples at `uv_y + float2(dx,dy)*texsize.zw*48`. projectM
  // rounds uv_y before anything is added to it; Metal folded the 0.5 into the next term. And
  // projectM fuses the scaled offset into the sum in the second lane only. Without the second
  // rule one texel differed at frames 8 and 35; without either, 146,983 pixels of frame 120.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/held-sum-lanes.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded held-sum-lanes.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const [frame, lit] of [
    [8, 228458],
    [35, 255970],
    [120, 256000],
  ] as const) {
    await page.evaluate((frame) => {
      while (window.mlekoGraph.stats().tick < frame) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const reference = PNG.sync.read(
      readFileSync(
        new URL(
          `../../../verification/classic/phat-held-sum/fixture/${frame}.png`,
          import.meta.url,
        ),
      ),
    );
    let differing = 0;
    let found = 0;
    for (let i = 0; i < image.data.length; i += 4) {
      if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing += 1;
      if (reference.data[i]! + reference.data[i + 1]! + reference.data[i + 2]! > 0) found += 1;
    }
    expect(found, "frame " + frame).toBe(lit);
    expect.soft(differing, "frame " + frame).toBe(0);
  }
});

test("samples the cells image exactly as projectM loads it", async ({ page }) => {
  // Flexi - cell tissue's warp draws the cells image alone, so frame 1 is that image filtered.
  // projectM decodes it with stb_image and SOIL then multiplies by an opaque alpha, as
  // (c*255+128)>>8, which takes a level from every channel value of 128 and above.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/soil-texture.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded soil-texture.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 1) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/soil-texture/fixture/1.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    for (let c = 0; c < 3; c++) if (image.data[i + c] !== reference.data[i + c]) differing++;
  expect(differing).toBe(0);
});

test("runs init equations on projectM's clock at load", async ({ page }) => {
  // Redi Jedi - i dont think those were portabello mushrooms sets lbbtime=time in its init
  // equations, and its outer border's hue grows with time-lbbtime. projectM loads the preset
  // between frames, when the reference clock reads 1/60, a frame before the first frame's 2/60.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/init-clock.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded init-clock.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 1) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/init-clock/fixture/1.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
  expect(differing).toBe(0);
});

test("fuses the noise product into the warp's blue lane as projectM does", async ({ page }) => {
  // Flexi - predator-prey-spirals [stahlregens gelatine finish] adds
  // `(tex2D(sampler_noise_lq, dither_uv).xyz-0.5)*0.04` to its warp colour, which the next
  // statement reads. projectM rounds the product in red and green and fuses it into blue. The
  // fixture's composite shows the stored image at its texel centres.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/blue-lane-fusion.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded blue-lane-fusion.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 30) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/blue-lane-fusion/fixture/30.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
  expect(differing).toBe(0);
});

test("takes a NaN through max and sign and divides by the stretch as projectM does", async ({
  page,
}) => {
  // Eo.S.+Phat Speak with the orb_rotation_mix_time_mod sets sx = sy = max(abs(zm),.99)*sign(zm)
  // from log(sqrt(2)-rd), which is NaN where rd passes sqrt(2). projectM gives max(NaN,.99) = .99
  // and sign(NaN) = -1, and divides by the stretch in its vertex shader. The fixture draws no
  // motion vectors, and its composite shows the stored image at its texel centres.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/orb-nan-stretch.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded orb-nan-stretch.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 30) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/orb-nan-stretch/fixture/30.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
  expect(differing).toBe(0);
});

test("subtracts a literal from a sampled term before a product as projectM does", async ({
  page,
}) => {
  // Hexcollie, Flexi, ORB, Eo.S. n DaNOnE - Pineal Massage's warp computes its blue as
  // t - (t - GetBlur3(uv_bg).z)*0.02 - 0.008 + noise, which projectM's compiler evaluates as
  // round(t - 0.008) - round((t - b)*0.02). The fixture writes that blue's second byte onwards
  // bit-exactly from frame 3, the first frame it differed.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/literal-first.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded literal-first.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 3) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/literal-first/fixture/3.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
  expect(differing).toBe(0);
});

test("rounds a Julia step's product lane before a constant offset as projectM does", async ({
  page,
}) => {
  // Flexi - working with infinity's warp samples the blur at a Julia step, float2(u*u - v*v,
  // 2*u*v) + float2(0.4,0.74), plus float2(0,1)*d. projectM rounds the fused product lane before
  // adding d.y, and folds d.x into the plain lane's literal. The fixture's composite shows the
  // stored image at its texel centres.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/julia-lanes.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded julia-lanes.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 30) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/julia-lanes/fixture/30.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
  expect(differing).toBe(0);
});

test("draws a derivative line on projectM's rows", async ({ page }) => {
  // Machine Code (Relief Block Mix) with a composite that shows the stored image. Its thick
  // derivative line runs along the screen's edge. At frame 1 a vertex lies 0.0011 of a pixel
  // past a row boundary, and at frame 39 another lies 0.006 of a 1/256-pixel step from a snap
  // tie, where a float32 step in its height moves the line's row at one column.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/derivative-line-rows.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded derivative-line-rows.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  for (const frame of [1, 39]) {
    await page.evaluate((n) => {
      while (window.mlekoGraph.stats().tick < n) window.mlekoGraph.step();
    }, frame);
    const image = PNG.sync.read(await page.locator("canvas").screenshot());
    const reference = PNG.sync.read(
      readFileSync(
        new URL(
          `../../../verification/classic/derivative-line-rows/fixture/${frame}.png`,
          import.meta.url,
        ),
      ),
    );
    let differing = 0;
    for (let i = 0; i < image.data.length; i += 4)
      if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
    expect.soft(differing, "frame " + frame).toBe(0);
  }
});

test("reads a name split across two equation lines as MilkDrop 2 does", async ({ page }) => {
  // martin - the Dome ps3 ends one frame-equation line with `is_` and starts the next with
  // `beat`. MilkDrop 2 joins the lines into `is_beat`; projectM rejects the preset. The reference
  // is projectM's frame 30 of a copy with the name whole on its first line.
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/split-name.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded split-name.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 30) window.mlekoGraph.step();
  });
  const image = PNG.sync.read(await page.locator("canvas").screenshot());
  const reference = PNG.sync.read(
    readFileSync(
      new URL("../../../verification/classic/split-names/fixture/30.png", import.meta.url),
    ),
  );
  let differing = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if ([0, 1, 2].some((c) => image.data[i + c] !== reference.data[i + c])) differing++;
  expect(differing).toBe(0);
});

test("matches native feedback where the warp equation leaves the real domain", async ({ page }) => {
  await page.addInitScript(observeGpu);
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.addStyleTag({
    content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
  });
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/fixtures/warp-nan.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded warp-nan.milk");
  expect(await page.evaluate(() => window.mlekoProbe.stats.fallback)).toBe(false);
  await page.evaluate(() => {
    while (window.mlekoGraph.stats().tick < 60) window.mlekoGraph.step();
  });
  const { data, width } = PNG.sync.read(await page.locator("canvas").screenshot());
  expect([220, 228, 236, 245, 260].map((x) => data[4 * (200 * width + x)])).toEqual([
    0, 0, 255, 255, 0,
  ]);
});
