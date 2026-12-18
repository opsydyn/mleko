import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import type { compareDecoders, decodeAsItArrives } from "../../../verification/fidelity/decoders";

// Whether WebCodecs' AudioDecoder, a frame at a time, gives the samples decodeAudioData
// gives for the whole file (docs/adr/0032-listening-like-a-streaming-service.md, slice 4a).

declare global {
  interface Window {
    decoderVerification: {
      compareDecoders: typeof compareDecoders;
      decodeAsItArrives: typeof decodeAsItArrives;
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
for (const name of ["chain-44100.flac", "chain-48000.flac", "chain-44100.mp3", "left-tone.mp3"])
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
