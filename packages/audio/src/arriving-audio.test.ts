import { readFileSync } from "node:fs";
import { expect, it } from "@effect/vitest";

import { streamable } from "./arriving-audio";
import { arrivingFrames } from "./encoded-frames";

const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../../apps/playground/browser/fixtures/${name}`, import.meta.url)),
  );

/** The head a file's first `bytes` give, as the Player will first see it. */
const headOf = (bytes: Uint8Array, first = 4096) =>
  arrivingFrames().push(bytes.subarray(0, first)).head!;

it("streams a 16-bit FLAC that says how long it is, for as long as it says", () => {
  const head = headOf(fixture("chain-44100.flac"), 9000);
  expect(head).toMatchObject({ codec: "flac", bitsPerSample: 16, totalSamples: 66150 });
  expect(streamable(head, 44100)).toEqual({ head, rate: 44100, own: 66150, length: 66150 });
});

it("streams an MP3 whose notes give its trim, known from its first frames", () => {
  const head = headOf(fixture("chain-44100.mp3"));
  expect(head.trim).toEqual({ start: 1105, length: 66150 });
  expect(streamable(head, 44100)).toEqual({ head, rate: 44100, own: 66150, length: 66150 });
});

it("streams a track at another rate than the deck's, as long as it is at the deck's", () => {
  const flac = headOf(fixture("chain-44100.flac"), 9000);
  // 66150 samples at 44.1 kHz are 1.5 s, which is 72000 at 48 kHz.
  expect(streamable(flac, 48000)).toEqual({ head: flac, rate: 48000, own: 66150, length: 72000 });
  const mp3 = headOf(fixture("chain-44100.mp3"));
  expect(streamable(mp3, 48000)).toMatchObject({ own: 66150, length: 72000 });
});

it("keeps to today's path what was not proved, saying why", () => {
  const flac = headOf(fixture("chain-44100.flac"), 9000);
  const mp3 = headOf(fixture("chain-44100.mp3"));
  expect(streamable({ ...flac, sampleRate: 44101 }, 48000)).toBe(
    "its rate, 44101 Hz, cannot be resampled to the deck's 48000 Hz",
  );
  expect(streamable({ ...flac, bitsPerSample: 24 }, 44100)).toMatchObject({ own: 66150 });
  expect(streamable({ ...flac, bitsPerSample: 20 }, 44100)).toBe("it has 20 bits a sample");
  expect(streamable({ ...flac, bitsPerSample: 32 }, 44100)).toBe("it has 32 bits a sample");
  const { totalSamples: _, ...unsized } = flac;
  expect(streamable(unsized, 44100)).toBe("it does not say how long it is");
  expect(streamable({ ...flac, numberOfChannels: 6 }, 44100)).toBe("it has 6 channels");
  const { trim: __, ...untrimmed } = mp3;
  expect(streamable(untrimmed, 44100)).toBe("it has no encoder's notes to trim it by");
});

it("keeps to today's path an MP3 whose notes do not count all of the file", () => {
  const bytes = fixture("chain-44100.mp3");
  const head = headOf(bytes);
  // The notes count the file from their own frame, after its tag, to its end.
  expect(head.span!.from + head.span!.bytes).toBe(bytes.length);
  expect(streamable(head, 44100, bytes.length)).toEqual({
    head,
    rate: 44100,
    own: 66150,
    length: 66150,
  });
  // Twice as long, as two files joined end to end are.
  expect(streamable(head, 44100, bytes.length * 2)).toBe("its notes do not count all of it");
});
