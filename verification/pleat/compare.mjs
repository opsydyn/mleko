// Compare two pairs of production builds in the same Chrome installation.
// Pass the two old dist directories and a new evidence directory. See LAYOUTS.md.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { PNG } from "pngjs";
import { preview } from "vite";

const [oldPlayer, oldShowcase, output] = process.argv.slice(2);
if (!output) throw new Error("Expected OLD_PLAYER_DIST OLD_SHOWCASE_DIST NEW_DIRECTORY");
await mkdir(output);

const views = [
  ["desktop", 1440, 960],
  ["phone", 390, 844],
  ["low", 844, 390],
  ["square", 1024, 1024],
  ["cases", 960, 1100],
  ["forced", 1280, 800],
];

async function serve(directory) {
  const server = await preview({
    configFile: false,
    publicDir: false,
    appType: "mpa",
    build: { outDir: resolve(directory) },
    preview: { host: "127.0.0.1", port: 0 },
  });
  return {
    url: "http://127.0.0.1:" + server.httpServer.address().port,
    close: () => server.close(),
  };
}

async function capture(browser, player, showcase, [name, width, height], folder) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
    forcedColors: name === "forced" ? "active" : "none",
  });
  const shots = new Map();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const click = (label) => page.getByRole("button", { name: label, exact: true }).click();
  async function save(state, live = false) {
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    // Allow the desk's ResizeObserver and its first measurement to settle.
    await page.waitForTimeout(400);
    if (name === "forced") {
      expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
    }
    const image = await page.screenshot({
      path: join(folder, name + "-" + state + ".png"),
      animations: "disabled",
      fullPage: state.startsWith("showcase") && name !== "forced",
      // Live GPU frames advance independently. Preserve their layout and all overlays.
      style: live ? "canvas {visibility:hidden!important}" : undefined,
    });
    const boxes = await page
      .locator(
        "main,header,footer,button,[role=slider],[role=group],[data-layout],canvas,nav,h1,h2",
      )
      .evaluateAll((nodes) =>
        nodes
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            const style = getComputedStyle(el);
            const { x, y, width, height } = el.getBoundingClientRect();
            return [
              el.localName,
              el.id,
              el.getAttribute("aria-label"),
              x,
              y,
              width,
              height,
              style.color,
              style.backgroundColor,
              style.fontSize,
              style.display,
            ];
          }),
      );
    shots.set(state, { image, boxes });
  }
  try {
    await page.goto(player + "/?clock=manual");
    await expect(page.getByRole("status")).toHaveText("Ready");
    if (name === "cases") {
      for (const theme of ["Standard", "Mleko"]) {
        if (theme === "Mleko") await click("Mleko theme");
        for (const kit of [
          "Stack",
          "Rhythm box",
          "Flight case",
          "Mono synth",
          "Tape echo",
          "Hi-fi",
        ]) {
          await click("Player setup");
          await page
            .getByRole("slider", { name: "Case", exact: true })
            .getByText(kit, { exact: true })
            .click();
          await click("Player setup");
          await save(theme + "-" + kit.replace(" ", "-"));
        }
      }
    } else {
      await save("player");
      if (name === "desktop") {
        await page.keyboard.press("Tab");
        await save("focus");
      }
      await click("Mleko theme");
      await expect(page.getByRole("status")).toHaveText("Loaded Mleko.milk");
      await save("brand");
      await click("DJ");
      await expect(page.locator(".dj-desk")).toBeVisible();
      await save("dj-brand", true);
      await click("Mleko theme");
      await expect(page.locator("main")).toHaveAttribute("data-skin", "Standard");
      await save("dj", true);
      if (name === "desktop" || name === "phone") {
        await click("Disco mode");
        await expect(page.getByRole("button", { name: "Hide controls" })).toBeVisible();
        await save("disco", true);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("button", { name: "Disco mode", exact: true })).toBeFocused();
        await click("Rack");
        await expect(page.locator("#rack-view")).toBeVisible();
        await save("rack", true);
      }
    }
    if (["desktop", "phone", "forced"].includes(name)) {
      // Compare the live waveform and meter at their initial frame.
      const start = new Date("2026-12-13T12:00:00Z");
      await page.clock.install({ time: start });
      await page.clock.pauseAt(new Date(start.getTime() + 10000));
      for (const route of ["", "icons", "knob"]) {
        await page.goto(showcase + "/" + (route ? route + "/" : ""));
        if (route === "icons") await expect(page.locator("main svg").first()).toBeVisible();
        else await expect(page.getByRole("slider").first()).toBeVisible();
        const state = "showcase-" + (route || "index");
        await save(state);
        // Chrome can lose forced colours during a full-page capture. Scroll
        // the actual viewport instead, including the final partial screen.
        if (name === "forced") {
          const end = await page.evaluate(
            () => document.documentElement.scrollHeight - innerHeight,
          );
          for (let y = 0; y < end; y += height) {
            await page.evaluate((top) => window.scrollTo(0, top), y + height);
            await save(state + "-" + (y + height));
          }
        }
      }
    }
    expect(errors).toEqual([]);
    await writeFile(
      join(folder, name + ".json"),
      JSON.stringify(
        Object.fromEntries([...shots].map(([key, shot]) => [key, shot.boxes])),
        null,
        2,
      ),
    );
    return shots;
  } finally {
    await page.close();
  }
}

function changes(before, after) {
  const a = PNG.sync.read(before),
    b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height) throw new Error("Capture dimensions changed");
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4)
    if (a.data.readUInt32LE(i) !== b.data.readUInt32LE(i)) count++;
  return count;
}

const servers = [];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-gpu", "--disable-gpu-rasterization"],
});
try {
  for (const dir of [oldPlayer, oldShowcase, "apps/playground/dist", "apps/showcase/dist"])
    servers.push(await serve(dir));
  const [oldApp, oldSite, app, site] = servers;
  const before = join(output, "before"),
    after = join(output, "after");
  await mkdir(before);
  await mkdir(after);
  const rows = [];
  for (const view of views) {
    const original = await capture(browser, oldApp.url, oldSite.url, view, before);
    const current = await capture(browser, app.url, site.url, view, after);
    expect([...current.keys()]).toEqual([...original.keys()]);
    for (const [name, prev] of original) {
      const next = current.get(name);
      const row = {
        view: view[0],
        name,
        pixels: changes(prev.image, next.image),
        sameLayout: JSON.stringify(prev.boxes) === JSON.stringify(next.boxes),
      };
      rows.push(row);
      console.log(row.view, row.name, row.pixels, row.sameLayout);
    }
  }
  await writeFile(
    join(output, "comparison.json"),
    JSON.stringify({ chrome: browser.version(), rows }, null, 2),
  );
  if (rows.some((row) => row.pixels || !row.sameLayout)) process.exitCode = 1;
} finally {
  await browser.close();
  await Promise.all(servers.map((server) => server.close()));
}
