import { readFileSync } from "node:fs";
import { expect, it } from "@effect/vitest";
import fc from "fast-check";

import { arrivingFrames, encodedFrames } from "./encoded-frames";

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

const files = ["chain-44100.flac", "chain-48000.flac", "chain-44100.mp3", "left-tone.mp3"].map(
  fixture,
);

/** A file, or the first of it, cut where `cuts` say, each a share of its length. */
const piecesOf = (bytes: Uint8Array, cuts: ReadonlyArray<number>) => {
  const at = [...new Set(cuts.map((cut) => Math.floor(cut * bytes.length)))].sort((a, b) => a - b);
  return [0, ...at, bytes.length]
    .slice(1)
    .map((to, index, ends) => bytes.subarray(index === 0 ? 0 : ends[index - 1], to));
};

/** Gives `bytes` to a splitter piece by piece, and gathers all it gives. */
const arrive = (pieces: ReadonlyArray<Uint8Array>) => {
  const splitter = arrivingFrames();
  const given = pieces.map((piece) => splitter.push(piece));
  const ended = splitter.end();
  return {
    heads: [...given, ended].flatMap((part) => (part.head ? [part.head] : [])),
    frames: [...given, ended].flatMap((part) => part.frames),
    last: ended.head,
  };
};

const file = fc.oneof(
  // A whole fixture, or a fixture that stops short anywhere, even in its head.
  fc
    .tuple(fc.constantFrom(...files), fc.double({ min: 0, max: 1, noNaN: true }))
    .map(([bytes, share]) => bytes.subarray(0, Math.max(1, Math.floor(share * bytes.length)))),
  fc.constantFrom(...files),
  fc.uint8Array({ maxLength: 4000 }),
);
const cuts = fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 40 });

it("gives the frames, head and trim of the whole file, however its bytes arrive", () => {
  fc.assert(
    fc.property(file, cuts, (bytes, at) => {
      const whole = encodedFrames(bytes);
      const arrived = arrive(piecesOf(bytes, at));
      expect(arrived.frames.map(({ from, to }) => ({ from, to }))).toEqual(whole?.frames ?? []);
      for (const frame of arrived.frames)
        expect(frame.bytes).toEqual(bytes.slice(frame.from, frame.to));
      if (whole === undefined) {
        expect(arrived.heads).toEqual([]);
        return;
      }
      const { frames: _, ...head } = whole;
      expect(arrived.last).toEqual(head);
      // Before the end, the head is the same, but for a trim only the end can count.
      const { trim: __, ...early } = head;
      for (const given of arrived.heads)
        expect({ ...given, trim: undefined }).toEqual({ ...early, trim: undefined });
    }),
    { numRuns: 300 },
  );
});

// Byte by byte, every place a piece can end is tried, the edge of each header among them.
for (const name of ["chain-44100.flac", "chain-48000.flac", "chain-44100.mp3", "left-tone.mp3"])
  it(`gives ${name}'s frames, byte by byte, each as soon as it can be known whole`, () => {
    const bytes = fixture(name);
    const whole = encodedFrames(bytes)!;
    const splitter = arrivingFrames();
    const given: Array<{ from: number; to: number; at: number }> = [];
    for (let at = 0; at < bytes.length; at++)
      for (const frame of splitter.push(bytes.subarray(at, at + 1)).frames)
        given.push({ from: frame.from, to: frame.to, at: at + 1 });
    for (const frame of splitter.end().frames)
      given.push({ from: frame.from, to: frame.to, at: bytes.length });
    expect(given.map(({ from, to }) => ({ from, to }))).toEqual(whole.frames);
    for (const frame of given.slice(0, -1))
      // An MP3 frame comes with its last byte. A FLAC frame ends where the next header
      // starts, so it comes once that header can be read: within its longest, 16 bytes.
      if (whole.codec === "mp3") expect(frame.at).toBe(frame.to);
      else expect(frame.at - frame.to).toBeLessThanOrEqual(16);
  });
