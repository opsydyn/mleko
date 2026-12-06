// Proves effect-knobs works as a package, not only as workspace source: packs it,
// installs the tarball into a copy of `fixture/` outside the workspace beside its
// peers, typechecks and builds that project, and drives the built page in a browser.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

import { chromium } from "@playwright/test";

const here = import.meta.dirname;
const root = join(here, "../..");
const work = mkdtempSync(join(tmpdir(), "effect-knobs-fixture-"));

function run(cwd: string, ...command: ReadonlyArray<string>) {
  const [program, ...rest] = command;
  const result = spawnSync(program!, rest, { cwd, encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    throw new Error(`${command.join(" ")} failed in ${cwd}`);
  }
}
const only = (directory: string, start: string) => {
  const [found, ...others] = readdirSync(directory).filter(
    (name) => name.startsWith(start) && name.endsWith(".tgz"),
  );
  if (found === undefined || others.length > 0) {
    throw new Error(`Expected one ${start}*.tgz in ${directory}`);
  }
  return join(directory, found);
};

try {
  // Builds, lints the package's shape, and checks its types resolve as a consumer would see them.
  run(here, "bun", "run", "pack:check");
  cpSync(join(here, "fixture"), work, {
    recursive: true,
    filter: (path) => !path.includes("node_modules") && !path.endsWith("/dist"),
  });
  const vendor = join(work, "vendor");
  run(here, "bun", "pm", "pack", "--destination", vendor);
  cpSync(only(vendor, "opsydyn-effect-knobs-"), join(vendor, "effect-knobs.tgz"));
  cpSync(only(join(root, "vendor/pleat"), "pleat-core-"), join(vendor, "pleat-core.tgz"));
  cpSync(only(join(root, "vendor/pleat"), "pleat-ui-"), join(vendor, "pleat-ui.tgz"));

  run(work, "bun", "install");
  run(work, "bun", "run", "typecheck");
  run(work, "bun", "run", "build");

  const dist = join(work, "dist");
  const types: Readonly<Record<string, string>> = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
  };
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
    const file = join(dist, normalize(pathname === "/" ? "index.html" : pathname));
    if (!file.startsWith(dist) || !existsSync(file)) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    const errors: Array<string> = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/`);

    // The drawn knob has its skin: it takes up room and its parts are painted.
    const knob = page.getByRole("slider", { name: "Gain" });
    const box = await knob.boundingBox();
    if (box === null || box.width < 90 || box.height < 90) {
      throw new Error(`The knob is not drawn at its size: ${JSON.stringify(box)}`);
    }
    await knob.focus();
    await page.keyboard.press("ArrowUp");
    const gain = await page.locator("#gain").textContent();
    if (gain !== "0.5") throw new Error(`One arrow key should give 0.5 dB, not ${gain}`);

    // The headless button has the library's behaviour on the fixture's own element.
    const cue = page.getByRole("button", { name: "Cue" });
    await cue.focus();
    await page.keyboard.down("Enter");
    const held = await cue.textContent();
    await page.keyboard.up("Enter");
    const released = await cue.textContent();
    if (held !== "down" || released !== "up") {
      throw new Error(`The headless button read "${held}" then "${released}"`);
    }

    // A sleeve loads its picture with the page's own loader, and shows it once it has.
    const pictured = page.getByRole("img", {
      name: /^Pictured: Night Signal by Kestrel\. Artwork\.$/,
    });
    await pictured.waitFor({ timeout: 5000 });
    const cover = await pictured.boundingBox();
    if (cover === null || cover.width < 90 || Math.abs(cover.width - cover.height) > 1) {
      throw new Error(`The cover is not a square at its size: ${JSON.stringify(cover)}`);
    }
    // One without a picture draws its genre: a painted ground, and the name on a plate.
    const plain = page.getByRole("group", { name: "Plain" });
    const face = plain.getByRole("img", { name: "No artwork. Genre: Techno." });
    const ground = await face
      .locator("[data-part=ground]")
      .evaluate((node) => getComputedStyle(node).backgroundImage);
    const plate = await face.locator("[data-part=plate]").textContent();
    const title = await plain.locator("[data-part=headline]").textContent();
    if (!ground.includes("gradient") || plate !== "Techno" || title !== "Night Signal") {
      throw new Error(`The strip drew "${ground}", "${plate}" and "${title}"`);
    }
    if (errors.length > 0) throw new Error(`The page reported errors: ${errors.join("; ")}`);
    if (process.env.FIXTURE_SCREENSHOT)
      await page.screenshot({ path: process.env.FIXTURE_SCREENSHOT });
  } finally {
    await browser.close();
    server.close();
  }
  console.log("effect-knobs installs, typechecks, builds and runs from its tarball");
} finally {
  rmSync(work, { recursive: true, force: true });
}
