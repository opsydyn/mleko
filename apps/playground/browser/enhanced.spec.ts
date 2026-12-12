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
