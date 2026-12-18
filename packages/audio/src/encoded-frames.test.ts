import { readFileSync } from "node:fs";
import { expect, it } from "@effect/vitest";

import { encodedFrames } from "./encoded-frames";

const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../../apps/playground/browser/fixtures/${name}`, import.meta.url)),
  );

it("cuts a FLAC into frames that follow one another to the file's end", () => {
  const bytes = fixture("chain-44100.flac");
  const stream = encodedFrames(bytes)!;
  expect(stream).toMatchObject({ codec: "flac", sampleRate: 44100, numberOfChannels: 2 });
  // Its description is the marker, and the stream's description block marked as the last.
  expect([...stream.description!.subarray(0, 5)]).toEqual([0x66, 0x4c, 0x61, 0x43, 0x80]);
  expect(stream.description!.length).toBe(42);
  // 1.5 s in blocks of 1,024 samples is 65 frames, the last of them short.
  expect(stream.frames).toHaveLength(65);
  for (const [index, frame] of stream.frames.entries()) {
    expect(frame.to).toBeGreaterThan(frame.from);
    expect(frame.from).toBe(stream.frames[index - 1]?.to ?? frame.from);
  }
  expect(stream.frames.at(-1)!.to).toBe(bytes.length);
  expect(stream.trim).toBeUndefined();
});

it("cuts an MP3 into its frames of sound, and reads the delay and padding its encoder noted", () => {
  const bytes = fixture("chain-44100.mp3");
  const stream = encodedFrames(bytes)!;
  expect(stream).toMatchObject({ codec: "mp3", sampleRate: 44100, numberOfChannels: 2 });
  // The notes count 59 frames of sound, after their own frame, which is left out.
  expect(stream.frames).toHaveLength(59);
  for (const [index, frame] of stream.frames.entries())
    expect(frame.from).toBe(stream.frames[index - 1]?.to ?? frame.from);
  // 576 samples of the encoder's delay and 529 of the decoder's, and 1.5 s of the track.
  expect(stream.trim).toEqual({ start: 1105, length: 66150 });
});

it("finds no frames in what is neither an MP3 nor a FLAC", () => {
  expect(encodedFrames(new TextEncoder().encode("not a track at all"))).toBeUndefined();
  expect(encodedFrames(new Uint8Array(0))).toBeUndefined();
  // A FLAC cut before its description ends has no description to give a decoder.
  expect(encodedFrames(fixture("chain-44100.flac").subarray(0, 30))).toBeUndefined();
});
