import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { compare } from "./pixels";
import { observeGpu } from "./gpu-probe";

const pack = process.env.WIDMO_REPAIR_PACK;
const manifest = process.env.WIDMO_REPAIR_REFERENCE;
if (Boolean(pack) !== Boolean(manifest))
  throw new Error("Supply the repair pack and native reference manifest together");
if (pack && manifest) {
  const entries: { name: string; reference: string }[] = JSON.parse(readFileSync(manifest, "utf8"));
  if (new Set(entries.map((entry) => entry.name)).size !== 11 || entries.length !== 11)
    throw new Error("Expected eleven unique recovered references");
  test("a newer drop clears the pending offer, including for a one-byte edit", async ({ page }) => {
    const name = "martin - liquid gold.milk";
    const original = readFileSync(join(pack, "Milkdrop-Original", name));
    await page.goto("/?clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    const offer = page.getByRole("button", { name: "Load repaired copy", exact: true });
    await page
      .getByLabel("MilkDrop preset")
      .setInputFiles({ name: "renamed.milk", mimeType: "text/plain", buffer: original });
    await expect(offer).toBeVisible();
    await page.locator("canvas").drop({
      files: {
        name,
        mimeType: "text/plain",
        buffer: Buffer.concat([original, Buffer.from(" ")]),
      },
    });
    await expect(page.getByRole("status")).toContainText("Unexpected equation token");
    await expect(offer).toHaveCount(0);
    await expect(page.locator("#now-playing")).not.toContainText("liquid gold");
  });
  test("a DJ deck B repair loads on the selected deck", async ({ page }) => {
    await page.goto("/?clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.getByRole("button", { name: "DJ", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("DJ Program ready");
    const name = "martin - liquid gold";
    await page
      .getByLabel("Load preset for deck B")
      .setInputFiles(join(pack, "Milkdrop-Original", name + ".milk"));
    await page.getByRole("button", { name: "Load repaired copy", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Loaded " + name + " (repaired).milk");
    await expect(page.locator("#dj-desk").getByTitle(name + " (repaired).milk")).toBeVisible();
  });
  for (const entry of entries)
    for (const path of ["picker", "drop"]) {
      test(path + " offers the audited repair for " + entry.name, async ({ page }, info) => {
        await page.addInitScript(observeGpu);
        await page.goto("/?probe&clock=manual");
        const status = page.getByRole("status");
        await expect(status).toHaveText("Ready");
        await page.addStyleTag({
          content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
        });
        const playing = page.locator("#now-playing");
        const prior = await playing.innerText();
        const file = join(pack, "Milkdrop-Original", entry.name + ".milk");
        if (path === "picker") await page.getByLabel("MilkDrop preset").setInputFiles(file);
        else await page.locator("canvas").drop({ files: file });
        const experimental = entry.name.includes("Starover");
        const label = "Load repaired copy" + (experimental ? " (experimental)" : "");
        const button = page.getByRole("button", { name: label, exact: true });
        await expect(button).toBeVisible();
        await expect(playing).toHaveText(prior);
        await button.click();
        await expect(status).toHaveText(
          "Loaded " +
            entry.name +
            (experimental ? " (experimental repair).milk" : " (repaired).milk"),
        );
        await expect(button).toHaveCount(0);
        expect(await page.evaluate(() => window.widmoProbe.stats.fallback)).toBe(false);
        const checkpoints: Record<number, ReturnType<typeof compare>> = {};
        for (const frame of [1, 30, 60, 90, 120]) {
          await page.evaluate((n) => {
            while (window.widmoGraph.stats().tick < n) window.widmoGraph.step();
          }, frame);
          const metrics = compare(
            PNG.sync.read(await page.locator("canvas").screenshot()),
            PNG.sync.read(readFileSync(join(entry.reference, frame + ".png"))),
            "rgb",
          );
          checkpoints[frame] = metrics;
          expect(metrics.mae).toBeLessThanOrEqual(3);
          expect(metrics.changed).toBeLessThanOrEqual(0.03);
          expect(metrics.precision ?? 1).toBeGreaterThanOrEqual(0.9);
          expect(metrics.recall ?? 1).toBeGreaterThanOrEqual(0.9);
        }
        await info.attach("checkpoints", {
          body: JSON.stringify({ name: entry.name, path, checkpoints }),
          contentType: "application/json",
        });
      });
    }
}
test("a familiar filename alone cannot offer a repair", async ({ page }) => {
  await page.goto("/?clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByLabel("MilkDrop preset").setInputFiles({
    name: "martin - liquid gold.milk",
    mimeType: "text/plain",
    buffer: Buffer.from("[preset00]\nper_frame_1=k1=is_\nper_frame_2=beat*2;"),
  });
  await expect(page.getByRole("status")).toContainText("Unexpected equation token");
  await expect(page.getByRole("button", { name: /Load repaired copy/ })).toHaveCount(0);
});
