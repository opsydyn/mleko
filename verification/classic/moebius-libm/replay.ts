// usage: bun replay.ts PRESET [--chrome]
// Prints q1 to q8 as float32 bits after each of 120 frames. By default the evaluator's sin, cos,
// tan, asin, acos, atan, atan2, exp, log, log10 and pow are macOS libm's, which projectM calls;
// with --chrome the same code runs in Chrome, as Widmo does.
import { dlopen, FFIType } from "bun:ffi";
import { readFileSync } from "node:fs";

const [file, mode] = process.argv.slice(2);
const text = readFileSync(file!, "latin1");
const entry = new URL("./frames.ts", import.meta.url).pathname;
type Replay = (text: string) => string[];
let lines: string[];
if (mode === "--chrome") {
  const { chromium } = await import("@playwright/test");
  const built = await Bun.build({ entrypoints: [entry], target: "browser" });
  const code = await built.outputs[0]!.text();
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  await page.addScriptTag({ content: code });
  lines = await page.evaluate(
    (milk) => (globalThis as unknown as { replayFrames: Replay }).replayFrames(milk),
    text,
  );
  await browser.close();
} else {
  const d = FFIType.f64;
  const one = { args: [d], returns: d } as const;
  const two = { args: [d, d], returns: d } as const;
  const { symbols } = dlopen("/usr/lib/libSystem.B.dylib", {
    sin: one,
    cos: one,
    tan: one,
    asin: one,
    acos: one,
    atan: one,
    exp: one,
    log: one,
    log10: one,
    pow: two,
    atan2: two,
  });
  // The evaluator reads these when its module loads, so replace them first.
  Object.assign(Math, symbols);
  await import(entry);
  lines = (globalThis as unknown as { replayFrames: Replay }).replayFrames(text);
}
console.log(lines.join("\n"));
