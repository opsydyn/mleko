import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";

for (const profile of ["authentic", "enhanced"]) {
  test(`Mleko ${profile} accumulates sub-byte feedback at its selected precision`, async ({
    page,
  }) => {
    await page.goto("/?probe&clock=manual&profile=" + profile);
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
    });
    const preset = [
      "MILKDROP_PRESET_VERSION=201",
      "PSVERSION_WARP=2",
      "PSVERSION_COMP=2",
      "[preset00]",
      "fWaveAlpha=0",
      "mv_a=0",
      "warp_1=\x60shader_body { ret=GetPixel(uv_orig)+uv_orig.x*0.001; }",
      "comp_1=\x60shader_body { ret=GetPixel(uv); }",
    ].join("\n");
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles({ name: "ramp.milk", mimeType: "text/plain", buffer: Buffer.from(preset) });
    await expect(status).toHaveText("Loaded ramp.milk");
    await page.evaluate(() => {
      const g = window.widmoGraph;
      for (let i = g.stats().tick; i < 100; i++) g.step();
    });
    const { width, data } = PNG.sync.read(await page.locator("canvas").screenshot());
    const red = Array.from({ length: width }, (_, x) => data[4 * (width * 200 + x)]!);
    if (profile === "authentic") {
      expect(new Set(red)).toEqual(new Set([0]));
    } else {
      expect(Math.min(...red)).toBeLessThanOrEqual(1);
      expect(red[320]).toBeGreaterThanOrEqual(12);
      expect(red[320]).toBeLessThanOrEqual(14);
      expect(Math.max(...red)).toBeGreaterThanOrEqual(24);
      expect(Math.max(...red)).toBeLessThanOrEqual(26);
      expect(new Set(red).size).toBeGreaterThanOrEqual(24);
    }
  });
}

test("Enhanced bounds recursive warp colour before the next frame samples it", async ({ page }) => {
  await page.goto("/?probe&clock=manual&profile=enhanced");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const preset = [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_WARP=2",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    "mv_a=0",
    "per_frame_1=q1=equal(frame,0);",
    // Store out-of-range red and green, then move both back towards mid-grey.
    "warp_1=\x60shader_body { ret=GetPixel(uv_orig)+float3(0.5-q1*0.75,q1*1.75-0.5,0.25); }",
    "comp_1=\x60shader_body { ret=GetPixel(uv); }",
  ].join("\n");
  await page.getByLabel("MilkDrop preset").setInputFiles({
    name: "bounds.milk",
    mimeType: "text/plain",
    buffer: Buffer.from(preset),
  });
  await expect(status).toHaveText("Loaded bounds.milk");
  await page.evaluate(() => {
    const graph = window.widmoGraph;
    for (let i = graph.stats().tick; i < 2; i++) graph.step();
  });
  const { width, height, data } = PNG.sync.read(await page.locator("canvas").screenshot());
  const center = 4 * (Math.floor(height / 2) * width + Math.floor(width / 2));
  expect([...data.slice(center, center + 3)]).toEqual([128, 128, 128]);
});

for (const native of [false, true]) {
  test(`Enhanced preserves overlapping shapes in preset order with native geometry ${native}`, async ({
    page,
  }) => {
    await page.goto(
      "/?probe&clock=manual&profile=enhanced" + (native ? "&scale=reference&geometry=native" : ""),
    );
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    const preset = [
      "MILKDROP_PRESET_VERSION=201",
      "PSVERSION_COMP=2",
      "[preset00]",
      "fWaveAlpha=0",
      "mv_a=0",
      "shapecode_0_enabled=1",
      "shapecode_0_num_inst=2",
      "shapecode_0_rad=2",
      "shapecode_0_border_a=1",
      // Opaque red, then half-opacity blue. Reversing the draws would leave only red.
      "shape_0_per_frame1=r=1-instance;g=0;b=instance;a=1-instance*0.5;r2=r;g2=g;b2=b;a2=a;",
      "comp_1=\x60shader_body { ret=GetPixel(uv); }",
    ].join("\n");
    await page.getByLabel("MilkDrop preset").setInputFiles({
      name: "overlap.milk",
      mimeType: "text/plain",
      buffer: Buffer.from(preset),
    });
    await expect(status).toHaveText("Loaded overlap.milk");
    if (native) {
      await page.setViewportSize({ width: 2560, height: 1440 });
      await page.locator("canvas").evaluate((canvas) => {
        canvas.style.cssText =
          "position:fixed!important;inset:0!important;width:2560px!important;height:1440px!important;max-width:none!important;max-height:none!important";
      });
    }
    const passes = await page.evaluate(() => {
      const proto = GPUCommandEncoder.prototype;
      const begin = proto.beginRenderPass;
      let count = 0;
      proto.beginRenderPass = function (descriptor) {
        count++;
        return begin.call(this, descriptor);
      };
      try {
        window.widmoGraph.step();
        return count;
      } finally {
        proto.beginRenderPass = begin;
      }
    });
    // Warp with geometry, history copy, composite, presentation.
    // Native adds the display replay, its row flip and a resumed warp pass.
    expect(passes).toBe(native ? 7 : 4);
    const { width, height, data } = PNG.sync.read(await page.locator("canvas").screenshot());
    const center = 4 * (Math.floor(height / 2) * width + Math.floor(width / 2));
    // Full-opacity red under half-opacity blue, captured on the 0779f9f baseline.
    expect([...data.slice(center, center + 3)]).toEqual([127, 0, 127]);
  });
}

for (const profile of ["authentic", "enhanced"]) {
  test(`Mleko ${profile} preserves the selected precision through three blur levels`, async ({
    page,
  }) => {
    await page.goto("/?probe&clock=manual&profile=" + profile);
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/mleko-blur/blur-ramp.milk", import.meta.url).pathname,
      );
    await expect(status).toHaveText("Loaded blur-ramp.milk");
    await page.addStyleTag({
      content:
        "canvas{position:fixed!important;left:0;top:0;width:640px!important;height:400px!important}",
    });
    await page.evaluate(() => {
      window.widmoGraph.step();
      window.widmoGraph.step();
    });
    const { width, height, data } = PNG.sync.read(await page.locator("canvas").screenshot());
    for (const channel of [0, 1, 2]) {
      const row = Array.from(
        { length: width },
        (_, x) => data[4 * (Math.floor(height / 2) * width + x) + channel]!,
      );
      const levels = new Set(row).size;
      if (profile === "authentic") expect(Math.max(...row)).toBe(0);
      else {
        expect(levels).toBeGreaterThan(120);
        expect(row[Math.floor(width / 2)]).toBeGreaterThan(85);
        expect(row[Math.floor(width / 2)]).toBeLessThan(120);
      }
    }
  });
}

test("Enhanced clamps encoded blur samples to the authored range", async ({ page }) => {
  await page.goto("/?probe&clock=manual&profile=enhanced");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  const preset = [
    "MILKDROP_PRESET_VERSION=201",
    "PSVERSION_WARP=2",
    "PSVERSION_COMP=2",
    "[preset00]",
    "fWaveAlpha=0",
    "mv_a=0",
    "b1ed=0",
    "b1n=0.25",
    "b1x=0.75",
    "warp_1=\x60shader_body { ret=float3(0.,1.,0.5); }",
    "comp_1=\x60shader_body { ret=tex2D(sampler_blur1,uv).xyz*0.5+0.25; }",
  ].join("\n");
  await page.getByLabel("MilkDrop preset").setInputFiles({
    name: "blur-range.milk",
    mimeType: "text/plain",
    buffer: Buffer.from(preset),
  });
  await expect(status).toHaveText("Loaded blur-range.milk");
  await page.evaluate(() => {
    window.widmoGraph.step();
    window.widmoGraph.step();
  });
  const { width, height, data } = PNG.sync.read(await page.locator("canvas").screenshot());
  const center = 4 * (Math.floor(height / 2) * width + Math.floor(width / 2));
  expect([...data.slice(center, center + 2)]).toEqual([64, 191]);
  expect([127, 128]).toContain(data[center + 2]);
});

for (const profile of ["authentic&aa=display", "enhanced", "enhanced&aa=display"]) {
  test(`Polygon and thin wave coverage with ${profile}`, async ({ page }) => {
    await page.goto("/?probe&clock=manual&profile=" + profile);
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.addStyleTag({
      content:
        "canvas{position:fixed!important;left:0;top:0;width:640px!important;height:400px!important}",
    });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/mleko-aa/edges.milk", import.meta.url).pathname,
      );
    await expect(status).toHaveText("Loaded edges.milk");
    await page.evaluate(() => window.widmoGraph.step());
    const { width, data } = PNG.sync.read(await page.locator("canvas").screenshot());
    const partial = [0, 1].map((c) => {
      let n = 0;
      for (let i = c; i < data.length; i += 4) if (data[i]! > 8 && data[i]! < 247) n++;
      return n;
    });
    expect(data[4 * (200 * width + 166)]).toBeGreaterThan(250);
    if (profile === "enhanced&aa=display") {
      for (const [channel, baseline] of [3106410, 211650].entries()) {
        let sum = 0;
        for (let i = channel; i < data.length; i += 4) sum += data[i]!;
        expect(Math.abs(sum / baseline - 1)).toBeLessThan(0.01);
      }
      expect(partial[0]).toBeGreaterThan(100);
      expect(partial[1]).toBeGreaterThan(100);
      // Rebuild the final pass at a new size, then reproduce the first frame.
      for (const size of [480, 640]) {
        await page.locator("canvas").evaluate((canvas, width) => {
          canvas.style.setProperty("width", width + "px", "important");
          window.widmoGraph.step();
        }, size);
        const resized = PNG.sync.read(await page.locator("canvas").screenshot());
        expect(resized.width).toBe(size);
        if (size === width) expect(resized.data.equals(data)).toBe(true);
      }
    } else {
      expect(partial).toEqual([0, 0]);
    }
  });
}

test("Scaled Enhanced keeps one wave's relative coverage through resize", async ({ page }) => {
  await page.goto("/?probe&clock=manual&profile=enhanced&scale=reference");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/mleko-scale/line.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded line.milk");
  const rows = [];
  for (const height of [1080, 1440, 2160, 720, 1080]) {
    await page.setViewportSize({ width: (height * 16) / 9, height });
    await page.locator("canvas").evaluate((canvas, h) => {
      canvas.style.cssText =
        "position:fixed!important;z-index:2147483647;left:0;top:0;width:" +
        (h * 16) / 9 +
        "px!important;height:" +
        h +
        "px!important;max-width:none!important;max-height:none!important";
      window.widmoGraph.step();
    }, height);
    const { width, data } = PNG.sync.read(await page.locator("canvas").screenshot());
    expect(width).toBe((height * 16) / 9);
    let red = 0;
    for (let i = 0; i < data.length; i += 4) red += data[i]!;
    rows.push(Number((red / 255 / (width / 2)).toFixed(2)));
  }
  for (const [i, expected] of [1, 4 / 3, 2, 2 / 3, 1].entries()) {
    expect(Math.abs(rows[i]! - expected)).toBeLessThan(0.1);
  }
});

for (const [profile, stable] of [
  ["enhanced&scale=reference&aa=display", true],
  ["authentic&scale=reference", false],
  ["enhanced", false],
] as const) {
  test(`Feedback across a same-aspect display resize with ${profile}`, async ({ page }) => {
    await page.goto("/?probe&clock=manual&profile=" + profile);
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    const source = [
      "MILKDROP_PRESET_VERSION=201",
      "PSVERSION_WARP=2",
      "PSVERSION_COMP=2",
      "[preset00]",
      "fWaveAlpha=0",
      "mv_a=0",
      "warp_1=`shader_body {ret=GetPixel(uv_orig)+float3(0.1,0,0);}",
      "comp_1=`shader_body {ret=GetPixel(uv);ret.g=texsize.x/3840;}",
    ].join("\n");
    await page.getByLabel("MilkDrop preset").setInputFiles({
      name: "resize.milk",
      mimeType: "text/plain",
      buffer: Buffer.from(source),
    });
    await expect(status).toHaveText("Loaded resize.milk");
    for (const [i, width] of [640, 1280, 640].entries()) {
      const height = (width * 9) / 16;
      await page.setViewportSize({ width, height });
      await page.locator("canvas").evaluate((canvas, w) => {
        canvas.style.cssText =
          "position:fixed!important;inset:0!important;z-index:2147483647;width:" +
          w +
          "px!important;height:" +
          (w * 9) / 16 +
          "px!important";
        window.widmoGraph.step();
      }, width);
      const image = PNG.sync.read(await page.locator("canvas").screenshot());
      expect([image.width, image.height]).toEqual([width, height]);
      const offset = 4 * ((width * height) / 2 + width / 2);
      expect(Math.abs(image.data[offset]! - 25.5 * (stable ? i + 1 : 1))).toBeLessThan(2);
      expect(
        Math.abs(image.data[offset + 1]! - (stable ? 127.5 : (width * 255) / 3840)),
      ).toBeLessThan(2);
    }
  });
}

test("Reference feedback keeps a native 4K composite and bounds wide and portrait textures", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const sizes: string[] = [];
    Object.assign(window, { sizes });
    const create = GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createTexture = function (descriptor) {
      const texture = create.call(this, descriptor);
      sizes.push([texture.format, texture.width, texture.height].join(":"));
      return texture;
    };
  });
  await page.goto("/?probe&clock=manual&profile=enhanced&scale=reference");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/mleko-scale/line.milk", import.meta.url).pathname,
    );
  await expect(page.getByRole("status")).toHaveText("Loaded line.milk");
  for (const [w, h, rw, rh] of [
    [3840, 2160, 1920, 1080],
    [720, 1280, 1080, 1920],
    [1920, 270, 3840, 540],
  ] as const) {
    const sizes = await page.locator("canvas").evaluate(
      (canvas, [width, height]) => {
        const log = (window as Window & { sizes?: string[] }).sizes!;
        log.length = 0;
        canvas.style.cssText =
          "position:fixed!important;width:" +
          width +
          "px!important;height:" +
          height +
          "px!important;max-width:none!important;max-height:none!important";
        window.widmoGraph.step();
        return log.slice();
      },
      [w, h],
    );
    expect(sizes.filter((s) => s === "rgba16float:" + rw + ":" + rh).length).toBeGreaterThanOrEqual(
      3,
    );
    expect(sizes).toContain("rgba8unorm:" + Math.max(w, rw) + ":" + Math.max(h, rh));
  }
});

test("Reference native geometry resolves the polygon and single-pixel wave after resize", async ({
  page,
}) => {
  await page.goto("/?probe&clock=manual&profile=enhanced&scale=reference&geometry=native");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Ready");
  await page
    .getByLabel("MilkDrop preset")
    .setInputFiles(
      new URL("../../../verification/mleko-geometry/native.milk", import.meta.url).pathname,
    );
  await expect(status).toHaveText("Loaded native.milk");
  for (const height of [1080, 2160, 1080]) {
    await page.setViewportSize({ width: (height * 16) / 9, height });
    await page.locator("canvas").evaluate((canvas, h) => {
      canvas.style.cssText =
        "position:fixed!important;z-index:2147483647;left:0;top:0;width:" +
        (h * 16) / 9 +
        "px!important;height:" +
        h +
        "px!important;max-width:none!important;max-height:none!important";
      window.widmoGraph.step();
    }, height);
    const { width, data } = PNG.sync.read(await page.locator("canvas").screenshot());
    expect(width).toBe((height * 16) / 9);
    let partial = 0,
      green = 0,
      red = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 5 && data[i]! < 250) partial++;
      if (data[i]! === 255) red++;
      green += data[i + 1]! / 255;
    }
    expect(red).toBeGreaterThan(height * height * 0.05);
    expect(green / width).toBeGreaterThan(1.25);
    expect(partial).toBeLessThan(20);
    expect(green / width).toBeLessThan(1.35);
  }
});

for (const [mode, gain] of [
  ["fine", 1],
  ["balanced", 0.25],
] as const) {
  test(`Fine feedback retains an above-grid pulse with authored decay at ${mode} strength`, async ({
    page,
  }) => {
    await page.goto("/?probe&clock=manual&profile=enhanced&scale=reference&feedback=" + mode);
    const status = page.getByRole("status");
    await expect(status).toHaveText("Ready");
    await page.setViewportSize({ width: 3840, height: 2160 });
    await page.locator("canvas").evaluate((canvas) => {
      canvas.style.cssText =
        "position:fixed!important;inset:0!important;width:3840px!important;height:2160px!important;max-width:none!important;max-height:none!important";
    });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles(
        new URL("../../../verification/mleko-band/pulse.milk", import.meta.url).pathname,
      );
    await expect(status).toHaveText("Loaded pulse.milk");
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.widmoGraph.step());
      const { data, width } = PNG.sync.read(await page.locator("canvas").screenshot());
      const at = 4 * (width * 1080 + 1920);
      const decay = 0.9 ** (i + 1);
      expect(Math.abs(data[at + 1]! - 64 * decay)).toBeLessThan(2);
      expect(Math.abs((data[at]! + data[at + 4]!) / 2 - 127.5 * decay)).toBeLessThan(2);
      // The gain applies once, even after several recursive steps.
      const contrast = Math.abs(data[at]! - data[at + 4]!);
      expect(Math.abs(contrast - 153 * decay * gain)).toBeLessThan(2);
    }
    // A same-aspect resize keeps reference decay but discards obsolete subpixels.
    for (const [i, w] of [2560, 3840].entries()) {
      await page.locator("canvas").evaluate((canvas, width) => {
        canvas.style.setProperty("width", width + "px", "important");
        canvas.style.setProperty("height", (width * 9) / 16 + "px", "important");
        window.widmoGraph.step();
      }, w);
      const { data, width, height } = PNG.sync.read(await page.locator("canvas").screenshot());
      expect(width).toBe(w);
      const at = 4 * (width * (height / 2) + width / 2);
      expect(Math.abs(data[at]! - 127.5 * 0.9 ** (i + 4))).toBeLessThan(2);
      expect(Math.abs(data[at]! - data[at + 4]!)).toBeLessThan(2);
    }
  });
}
