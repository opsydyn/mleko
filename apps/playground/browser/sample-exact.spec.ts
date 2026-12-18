import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import type { decodeAt, playThrough } from "../../../verification/fidelity/offline-chain";

// The Player plays a file's own samples (docs/adr/0033-audio-at-the-devices-rate.md): a
// track at 1×, with the filter off and the faders where the Player leaves them, reaches the
// browser's output exactly as it was decoded. Rendered offline, so every sample is read.

declare global {
  interface Window {
    chainVerification: { decodeAt: typeof decodeAt; playThrough: typeof playThrough };
  }
}

/** Bundles one entry for the page, as a script of its own. */
async function bundle(path: string, name?: string) {
  const entry = fileURLToPath(new URL(path, import.meta.url));
  const result = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry, formats: ["iife"], name: name ?? "unused" },
    },
  });
  const [out] = Array.isArray(result) ? result : [result];
  if (!out || !("output" in out)) throw new Error(`Expected a bundle of ${path}`);
  const chunk = out.output.find((item) => item.type === "chunk");
  if (!chunk) throw new Error(`Missing the entry of ${path}`);
  return chunk.code;
}

let scripts: Promise<{ harness: string; processor: string }> | undefined;
async function install(page: Page) {
  scripts ??= (async () => ({
    harness: await bundle("../../../verification/fidelity/offline-chain.ts", "chainVerification"),
    processor: await bundle("../../../packages/audio/src/platter-processor.ts"),
  }))();
  const { harness, processor } = await scripts;
  // A page of the Player's own origin, so its worklet and decoder behave as the Player's do.
  await page.goto("/?library");
  await page.addScriptTag({ content: harness });
  return processor;
}

const fixture = (name: string) =>
  [...readFileSync(new URL(`fixtures/${name}`, import.meta.url))] as const;

for (const start of ["at once", "spun up"] as const)
  test(`a 48 kHz file started ${start} reaches the output as its own samples`, async ({ page }) => {
    const processor = await install(page);
    const file = fixture("chain-48000.flac");
    const result = await page.evaluate(
      ([bytes, code, how]) =>
        window.chainVerification.playThrough(new Uint8Array(bytes).buffer, 48000, code, how),
      [file, processor, start] as const,
    );
    await test.info().attach("chain.json", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
    expect(result.sampleRate).toBe(48000);
    expect(result.found, "the file found in the output").toBe(true);
    for (const [channel, played] of result.channels.entries()) {
      expect(played.silentAfter, `channel ${channel} silent after the file`).toBe(true);
      // Started at once, the worklet bridges from silence over 64 samples (1.33 ms), so a
      // start does not click. The bridge's last sample is the file's own, and so is all after.
      if (start === "at once")
        expect(played.exact, `channel ${channel}`).toBe(played.sourceLength - 63);
      // Spun up, the motor comes up to speed and settles onto the file's samples, in about
      // 0.36 s; from there on every sample is the file's own.
      else
        expect(played.exact, `channel ${channel}`).toBeGreaterThan(
          played.sourceLength - 0.5 * 48000,
        );
    }
  });

test("a 48 kHz file decodes to its own 16-bit samples in a 48 kHz context", async ({ page }) => {
  await install(page);
  const decoded = await page.evaluate(
    (bytes) => window.chainVerification.decodeAt(new Uint8Array(bytes).buffer, 48000),
    fixture("chain-48000.flac"),
  );
  expect(decoded).toEqual({ sampleRate: 48000, length: 72000, onGrid: [true, true] });
});

// Today's loss, which ADR 0033 removes: a CD-rate file in the Player's 48 kHz context is
// resampled on decode, and its samples are no longer the file's.
test("a 44.1 kHz file is resampled in a 48 kHz context, and leaves its 16-bit grid", async ({
  page,
}) => {
  await install(page);
  const file = fixture("chain-44100.flac");
  const [own, player] = await page.evaluate(
    (bytes) =>
      Promise.all([
        window.chainVerification.decodeAt(new Uint8Array(bytes).buffer, 44100),
        window.chainVerification.decodeAt(new Uint8Array(bytes).buffer, 48000),
      ]),
    file,
  );
  expect(own).toEqual({ sampleRate: 44100, length: 22050, onGrid: [true, true] });
  expect(player).toEqual({ sampleRate: 48000, length: 24000, onGrid: [false, false] });
});
