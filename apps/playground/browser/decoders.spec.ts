import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import type {
  compareDecoders,
  decodeAsItArrives,
  resamplerCost,
} from "../../../verification/fidelity/decoders";

// Whether WebCodecs' AudioDecoder, a frame at a time, gives the samples decodeAudioData
// gives for the whole file (docs/adr/0032-listening-like-a-streaming-service.md, slice 4a).

declare global {
  interface Window {
    decoderVerification: {
      compareDecoders: typeof compareDecoders;
      decodeAsItArrives: typeof decodeAsItArrives;
      resamplerCost: typeof resamplerCost;
    };
  }
}

let harness: Promise<string> | undefined;
async function bundle() {
  const entry = fileURLToPath(
    new URL("../../../verification/fidelity/decoders.ts", import.meta.url),
  );
  const result = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry, formats: ["iife"], name: "decoderVerification" },
    },
  });
  const [out] = Array.isArray(result) ? result : [result];
  if (!out || !("output" in out)) throw new Error("Expected the decoder harness");
  const chunk = out.output.find((item) => item.type === "chunk");
  if (!chunk) throw new Error("Missing the decoder harness's entry");
  return chunk.code;
}

const fixture = (name: string) => [...readFileSync(new URL(`fixtures/${name}`, import.meta.url))];

async function compare(page: Page, name: string, trimmed: boolean) {
  harness ??= bundle();
  await page.goto("/?library");
  await page.addScriptTag({ content: await harness });
  const result = await page.evaluate(
    ([bytes, trim]) =>
      window.decoderVerification.compareDecoders(new Uint8Array(bytes).buffer, trim),
    [fixture(name), trimmed] as const,
  );
  await test.info().attach(`${name}.json`, {
    body: JSON.stringify(result, null, 2),
    contentType: "application/json",
  });
  return result;
}

// A FLAC decodes to the same 16-bit numbers either way, at the same place. The two map
// them to floats differently: AudioDecoder as the number over 32768, and decodeAudioData
// a positive one over 32767. Mapped as decodeAudioData does, every sample is the same.
for (const name of ["chain-44100.flac", "chain-48000.flac"])
  test(`a frame at a time gives ${name}'s samples, once mapped as decodeAudioData maps them`, async ({
    page,
  }) => {
    const result = await compare(page, name, false);
    expect(result.lengths[1]).toBe(result.lengths[0]);
    expect(result.shift).toBe(0);
    for (const channel of result.channels) {
      expect(channel.compared).toBe(result.lengths[0]);
      expect(channel.symmetric).toBe(channel.compared);
      expect(channel.remapped).toBe(channel.compared);
      // Unmapped, the negative half is the same and the positive differs, by under 1/32767.
      expect(channel.exact).toBeLessThan(channel.compared);
      expect(channel.largest).toBeLessThan(1 / 32767);
    }
  });

// A 24-bit FLAC decodes to the same floats either way, as they come: each the whole number
// over 8388608, positive or negative. Nothing is mapped. Measured on 19 December 2026 in
// Chrome 159, on stereo tones with a little noise at 44.1 and 96 kHz.
for (const name of ["tone24-44100.flac", "tone24-96000.flac"])
  test(`a frame at a time gives ${name}'s samples as they come`, async ({ page }) => {
    const result = await compare(page, name, false);
    expect(result.lengths[1]).toBe(result.lengths[0]);
    expect(result.shift).toBe(0);
    for (const channel of result.channels) {
      expect(channel.compared).toBe(result.lengths[0]);
      expect(channel.exact).toBe(channel.compared);
      expect(channel.largest).toBe(0);
    }
  });

// An MP3 decodes to the same floats either way. A frame at a time gives the encoder's and
// the decoder's delay before the track and the encoder's padding after it, which the
// file's LAME notes say; decodeAudioData leaves them out. Trimmed by the notes, every
// sample is the same, from the first.
for (const name of ["chain-44100.mp3", "left-tone.mp3"])
  test(`a frame at a time gives ${name}'s samples, trimmed as its encoder's notes say`, async ({
    page,
  }) => {
    const untrimmed = await compare(page, name, false);
    expect(untrimmed.shift).toBe(untrimmed.trim!.start);
    expect(untrimmed.lengths[1]).toBeGreaterThan(untrimmed.lengths[0]!);
    const result = await compare(page, name, true);
    expect(result.trim).toEqual({ start: 1105, length: result.lengths[0] });
    expect(result.lengths[1]).toBe(result.lengths[0]);
    expect(result.shift).toBe(0);
    for (const channel of result.channels) {
      expect(channel.compared).toBe(result.lengths[0]);
      expect(channel.exact).toBe(channel.compared);
    }
  });

// As the Player will decode a track as it arrives: in pieces of any size, cut into frames
// as they come, decoded once the head says it can be. Every sample is decodeAudioData's.
for (const name of [
  "chain-44100.flac",
  "chain-48000.flac",
  "tone24-44100.flac",
  "tone24-96000.flac",
  "chain-44100.mp3",
  "left-tone.mp3",
])
  for (const chunk of [997, 65536])
    test(`${name}, arriving ${chunk} bytes at a time, decodes to decodeAudioData's samples`, async ({
      page,
    }) => {
      harness ??= bundle();
      await page.goto("/?library");
      await page.addScriptTag({ content: await harness });
      const result = await page.evaluate(
        ([bytes, size]) =>
          window.decoderVerification.decodeAsItArrives(new Uint8Array(bytes).buffer, size),
        [fixture(name), chunk] as const,
      );
      expect(result.lengths[1]).toBe(result.lengths[0]);
      expect(result.length).toBe(result.lengths[0]);
      expect(result.exact).toEqual([result.lengths[0], result.lengths[0]]);
      // It came as pieces, not as one.
      expect(result.pieces).toBeGreaterThan(10);
    });

// A track at another rate than the deck's, resampled a piece at a time by the Player's own
// resampler (docs/adr/0033-audio-at-the-devices-rate.md), against decodeAudioData's
// whole decode, which the browser resamples by its own. The two resamplers differ, so the
// samples are not equal: they are as long, and close. The chain fixtures' left channel
// holds tones, and they agree within 85 dB. Their right holds noise up to the top of the
// band, -48 dB of it above 20.3 kHz, where the two resamplers' filters differ: Chrome's
// passes more of it. Below 15 kHz, through the same low-pass, both channels agree to
// within 94 dB in their root mean square. An MP3 brought down from 48 kHz agrees a little
// less closely. The floors are the worst measured on 18 December 2026, less 5 dB. A
// channel that agrees exactly, as a silent one does, has no decibels to give, and passes.
for (const [name, rate] of [
  ["chain-44100.flac", 48000],
  ["chain-44100.mp3", 48000],
  ["chain-48000.flac", 44100],
  ["left-tone.mp3", 44100],
] as const)
  test(`${name}, arriving as pieces, resamples to ${rate} Hz close to decodeAudioData`, async ({
    page,
  }) => {
    harness ??= bundle();
    await page.goto("/?library");
    await page.addScriptTag({ content: await harness });
    const result = await page.evaluate(
      ([bytes, deck]) =>
        window.decoderVerification.decodeAsItArrives(new Uint8Array(bytes).buffer, 997, deck),
      [fixture(name), rate] as const,
    );
    test.info().annotations.push({ type: "result", description: JSON.stringify(result) });
    // As long as the browser's own, to the sample, and from as many pieces.
    expect(result.lengths[1]).toBe(result.lengths[0]);
    expect(result.length).toBe(result.lengths[0]);
    expect(result.pieces).toBeGreaterThan(10);
    const decibels = (value: number | null) => value ?? Number.NEGATIVE_INFINITY;
    const [left, right] = result.apart;
    expect(decibels(left!.most)).toBeLessThan(-73);
    expect(decibels(left!.rms)).toBeLessThan(-92);
    expect(decibels(right!.rms)).toBeLessThan(-52);
    for (const channel of result.inBand) {
      expect(decibels(channel.most)).toBeLessThan(-63);
      expect(decibels(channel.rms)).toBeLessThan(-89);
    }
  });

// A 24-bit FLAC, resampled the same way. Its tones are near full scale, both channels, so
// the two resamplers' gap is larger than on the chain fixtures: the largest -66.7 dB, and
// -88.5 dB in its root mean square, measured on 19 December 2026. A 16-bit copy of the
// same tones differed by as much, so it is the tones, not the bits. The floors are those
// less 5 dB.
for (const [name, rate] of [
  ["tone24-44100.flac", 48000],
  ["tone24-96000.flac", 48000],
  ["tone24-96000.flac", 44100],
] as const)
  test(`${name}, arriving as pieces, resamples to ${rate} Hz close to decodeAudioData`, async ({
    page,
  }) => {
    harness ??= bundle();
    await page.goto("/?library");
    await page.addScriptTag({ content: await harness });
    const result = await page.evaluate(
      ([bytes, deck]) =>
        window.decoderVerification.decodeAsItArrives(new Uint8Array(bytes).buffer, 997, deck),
      [fixture(name), rate] as const,
    );
    test.info().annotations.push({ type: "result", description: JSON.stringify(result) });
    expect(result.lengths[1]).toBe(result.lengths[0]);
    expect(result.length).toBe(result.lengths[0]);
    expect(result.pieces).toBeGreaterThan(10);
    for (const channel of [...result.apart, ...result.inBand]) {
      expect(channel.most!).toBeLessThan(-61);
      expect(channel.rms!).toBeLessThan(-83);
    }
  });

// What the resampler costs in the Player's own browser, a second of 48 kHz audio at a time.
// Measured on 19 December 2026, on an Apple M4 Pro in Chrome 159, a 122 s track took
// 4.4 ms a second in stereo and 2.2 ms in mono, its longest piece under 4 ms
// (docs/adr/0033-audio-at-the-devices-rate.md, step 5). The bounds are about twice that,
// for a machine busy with the rest of the suite. Tripling one side's filtering fails them.
for (const stereo of [true, false])
  test(`resampling ${stereo ? "stereo" : "mono"} costs under ${stereo ? 8 : 5} ms a second of audio`, async ({
    page,
  }) => {
    harness ??= bundle();
    await page.goto("/?library");
    await page.addScriptTag({ content: await harness });
    const cost = await page.evaluate(
      (both) => window.decoderVerification.resamplerCost(60, both),
      stereo,
    );
    test.info().annotations.push({ type: "ms a second", description: cost.perSecond.toFixed(2) });
    expect(cost.perSecond).toBeLessThan(stereo ? 8 : 5);
  });
