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

const kHz = (rate: number) => `${rate / 1000} kHz`;

for (const rate of [48000, 44100] as const)
  for (const start of ["at once", "spun up"] as const)
    test(`a ${kHz(rate)} file started ${start} reaches its own context's output as its own samples`, async ({
      page,
    }) => {
      const processor = await install(page);
      const file = fixture(`chain-${rate}.flac`);
      const result = await page.evaluate(
        ([bytes, at, code, how]) =>
          window.chainVerification.playThrough(new Uint8Array(bytes).buffer, at, code, how),
        [file, rate, processor, start] as const,
      );
      await test.info().attach("chain.json", {
        body: JSON.stringify(result, null, 2),
        contentType: "application/json",
      });
      expect(result.sampleRate).toBe(rate);
      expect(result.found, "the file found in the output").toBe(true);
      for (const [channel, played] of result.channels.entries()) {
        expect(played.silentAfter, `channel ${channel} silent after the file`).toBe(true);
        // Started at once, the worklet bridges from silence over 64 samples, so a start
        // does not click. The bridge's last sample is the file's own, and so is all after.
        if (start === "at once")
          expect(played.exact, `channel ${channel}`).toBe(played.sourceLength - 63);
        // Spun up, the motor comes up to speed and settles onto the file's samples, in
        // about 0.36 s; from there on every sample is the file's own.
        else
          expect(played.exact, `channel ${channel}`).toBeGreaterThan(
            played.sourceLength - 0.5 * rate,
          );
      }
    });

for (const [rate, length] of [
  [48000, 72000],
  [44100, 66150],
] as const)
  test(`a ${kHz(rate)} file decodes to its own 16-bit samples in a context at its rate`, async ({
    page,
  }) => {
    await install(page);
    const decoded = await page.evaluate(
      ([bytes, at]) => window.chainVerification.decodeAt(new Uint8Array(bytes).buffer, at),
      [fixture(`chain-${rate}.flac`), rate] as const,
    );
    expect(decoded).toEqual({ sampleRate: rate, length, onGrid: [true, true] });
  });

// Why the Player runs at the device's own rate: in a context at any other, a file is
// resampled as it is decoded, and its samples are no longer the file's.
test("a 44.1 kHz file is resampled in a 48 kHz context, and leaves its 16-bit grid", async ({
  page,
}) => {
  await install(page);
  const decoded = await page.evaluate(
    (bytes) => window.chainVerification.decodeAt(new Uint8Array(bytes).buffer, 48000),
    fixture("chain-44100.flac"),
  );
  expect(decoded).toEqual({ sampleRate: 48000, length: 72000, onGrid: [false, false] });
});

// The Player runs its audio at the output device's own rate, as a context left to choose
// does, so a file at that rate is decoded as it is. A browser test's device may run at
// either rate; whichever it is, the Player's track is at it.
test("the Player decodes a picked file at the output device's own rate", async ({ page }) => {
  await page.goto("/?probe&clock=manual");
  await expect(page.getByRole("status")).toHaveText("Ready");
  const device = await page.evaluate(async () => {
    const probe = new AudioContext();
    const rate = probe.sampleRate;
    await probe.close();
    return rate;
  });
  await page
    .getByLabel("MP3 audio")
    .setInputFiles(new URL("fixtures/chain-44100.flac", import.meta.url).pathname);
  await expect(page.getByRole("status")).toContainText("chain-44100.flac ready");
  const decoded = await page.evaluate(
    () =>
      (performance.getEntriesByName("mleko:decoded").at(-1) as PerformanceMark | undefined)?.detail,
  );
  expect(decoded).toMatchObject({ rate: device });
});
