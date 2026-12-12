// node verification/rack-view/screenshots.mjs BUILD OUTPUT-DIRECTORY [beat | phase-3 | tv]
//
// The Rack view in the running session, with a track loaded on deck A, in each theme and
// in forced colours, at a desktop width and a narrow one. It also asks for a light colour
// scheme and reports whether the page changed: the playground has no light scheme.
// With "beat", as phase 2 is shown: the track is a click each half second, so the Beat
// finds a tempo, and the Beat is patched into the Mix's fade as a Pulse, with Screen.
// With "phase-3": Milk C taken out, a Line in put in its place and patched into Milk A,
// hearing a tone in place of an audio interface; then Disco, in the same look and size.
// With "tv": every screen an old television, then Disco on one.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { once } from "node:events";
import { extname, resolve, sep } from "node:path";
import { PNG } from "pngjs";

const [build, output, mode] = process.argv.slice(2);
const beat = mode === "beat";
const phase3 = mode === "phase-3";
const tv = mode === "tv";
if (!build || !output)
  throw Error("Expected the playground build directory and an output directory");
const root = resolve(build);
mkdirSync(output, { recursive: true });
const fixtures = mkdtempSync(resolve(tmpdir(), "rack-shots-"));
const clicks = resolve(fixtures, "clicks-120.mp3");
// 30 ms of 1 kHz each half second: 120 bpm, for the analyser to find.
if (beat)
  execFileSync("ffmpeg", [
    ...["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i"],
    "aevalsrc=0.6*sin(2*PI*1000*t)*between(mod(t\\,0.5)\\,0\\,0.03):s=48000:d=30",
    ...["-ac", "2", "-c:a", "libmp3lame", "-b:a", "192k", clicks],
  ]);
const track = beat
  ? clicks
  : new URL("../../apps/playground/browser/fixtures/left-tone.mp3", import.meta.url).pathname;

const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const target = resolve(root, "." + (path === "/" ? "/index.html" : path));
  if (!target.startsWith(root + sep) || !existsSync(target)) return res.writeHead(404).end();
  const mime = { ".js": "application/javascript", ".css": "text/css", ".html": "text/html" };
  res.setHeader("Content-Type", mime[extname(target)] || "application/octet-stream");
  createReadStream(target).pipe(res);
});

const widths = { desktop: { width: 1440, height: 900 }, narrow: { width: 600, height: 900 } };
const looks = [
  { name: "standard", skin: "Standard", forced: "none" },
  { name: "mleko", skin: "Mleko", forced: "none" },
  { name: "forced", skin: "Standard", forced: "active" },
];

class Skip extends Error {}
let browser;
try {
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu"] });
  const open = async (size, look, scheme = "dark") => {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
    await page.emulateMedia({ forcedColors: look.forced, colorScheme: scheme });
    if (phase3)
      await page.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          const context = new AudioContext();
          const tone = context.createOscillator();
          const out = context.createMediaStreamDestination();
          tone.connect(out);
          tone.start();
          return out.stream;
        };
      });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator("#status").filter({ hasText: "Ready" }).waitFor();
    if (look.skin === "Mleko") await page.locator("#skin-toggle").click();
    await page.getByLabel("MP3 audio").setInputFiles(track);
    await page.locator("#status").filter({ hasText: "ready" }).waitFor();
    await page.getByRole("button", { name: "Rack", exact: true }).click();
    await page.locator("#status").filter({ hasText: "Rack ready" }).waitFor();
    if (beat) {
      const module = page.locator('[data-rack-module="beat"]');
      await module.getByRole("img", { name: "On the beat" }).waitFor({ state: "attached" });
      await module.getByRole("slider", { name: "Shape" }).focus();
      await page.keyboard.press("ArrowUp");
      await page.getByRole("slider", { name: "Blend" }).focus();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowUp");
      await page.getByRole("button", { name: "Beat out" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Mix fade in" }).focus();
      await page.keyboard.press("Enter");
    }
    if (phase3) {
      const press = async (name) => {
        await page.getByRole("button", { name, exact: true }).focus();
        await page.keyboard.press("Enter");
      };
      // The modules list is in the drawer, opened from its key and shut again with Escape.
      await page.locator("[data-lists-key] button").click();
      await page.locator("[data-drawer][data-drawer-open]").waitFor();
      await page.waitForFunction(() => document.activeElement?.closest("[data-drawer]"));
      await press("Remove Milk C");
      await press("Add Line in");
      await page.locator('[data-rack-module="line"]').waitFor();
      await page.keyboard.press("Escape");
      await page.locator("[data-drawer]:not([data-drawer-open])").waitFor({ state: "attached" });
      // The focus goes back to the drawer's key a frame after it shuts: wait for it, so the
      // next key press is not taken by the key.
      await page.waitForFunction(() => document.activeElement?.closest("[data-lists-key]"));
      await press("Line in out");
      await press("Milk A audio in, taking Track out by default");
      await page.locator("#status").filter({ hasText: "Line in · listening" }).waitFor();
    }
    if (tv) {
      await page
        .locator('[data-rack-module="outputs"]')
        .getByRole("slider", { name: "TV" })
        .focus();
      for (const _ of [1, 2, 3]) await page.keyboard.press("ArrowUp");
    }
    // A cable held over the rack, so the held cable and its lit sockets show too.
    await page.locator('[data-port="milk-b-out"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    return page;
  };
  for (const [width, size] of Object.entries(widths))
    for (const look of looks) {
      const page = await open(size, look);
      const file = resolve(output, `${look.name}-${width}.jpg`);
      await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 82 });
      console.log(file);
      if (phase3 || tv) {
        await page.keyboard.press("Escape");
        await page.locator("[data-disco-enter] button").click();
        await page.locator('[data-screen="Main"][data-disco="Shown"]').waitFor();
        await page.waitForTimeout(800);
        const disco = resolve(output, `disco-${look.name}-${width}.jpg`);
        await page.screenshot({ path: disco, type: "jpeg", quality: 82 });
        console.log(disco);
      }
      await page.close();
    }
  // Light against dark, the rack only: its pictures move, so the screens are left out. With
  // the Beat's lamp blinking, two runs differ whatever the scheme, so phase 2 skips this.
  if (beat || tv) throw new Skip();
  const rack = async (scheme) => {
    const page = await open(widths.desktop, looks[0], scheme);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const shot = PNG.sync.read(await page.locator("[data-rack]").screenshot());
    await page.close();
    return shot;
  };
  const [dark, light] = [await rack("dark"), await rack("light")];
  let differ = 0;
  for (let i = 0; i < dark.data.length; i++) if (dark.data[i] !== light.data[i]) differ++;
  console.log("light against dark, rack bytes that differ:", differ, "of", dark.data.length);
} catch (cause) {
  if (!(cause instanceof Skip)) throw cause;
  console.log("light against dark: not compared, as the pictures or the Beat's lamp move");
} finally {
  await browser?.close();
  if (server.listening) server.close();
  rmSync(fixtures, { recursive: true, force: true });
}
