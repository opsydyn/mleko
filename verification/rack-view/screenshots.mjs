// node verification/rack-view/screenshots.mjs BUILD OUTPUT-DIRECTORY
//
// The Rack view in the running session, with a track loaded on deck A, in each theme and
// in forced colours, at a desktop width and a narrow one. It also asks for a light colour
// scheme and reports whether the page changed: the playground has no light scheme.
import { chromium } from "@playwright/test";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { extname, resolve, sep } from "node:path";
import { PNG } from "pngjs";

const [build, output] = process.argv.slice(2);
if (!build || !output) throw Error("Expected the playground build directory and an output directory");
const root = resolve(build);
mkdirSync(output, { recursive: true });
const track = new URL("../../apps/playground/browser/fixtures/left-tone.mp3", import.meta.url)
  .pathname;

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

let browser;
try {
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu"] });
  const open = async (size, look, scheme = "dark") => {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
    await page.emulateMedia({ forcedColors: look.forced, colorScheme: scheme });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator("#status").filter({ hasText: "Ready" }).waitFor();
    if (look.skin === "Mleko") await page.locator("#skin-toggle").click();
    await page.getByLabel("MP3 audio").setInputFiles(track);
    await page.locator("#status").filter({ hasText: "ready" }).waitFor();
    await page.getByRole("button", { name: "Rack", exact: true }).click();
    await page.locator("#status").filter({ hasText: "Rack ready" }).waitFor();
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
      await page.close();
    }
  // Light against dark, the rack only: its pictures move, so the screens are left out.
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
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
