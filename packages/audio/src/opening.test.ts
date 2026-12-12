import fc from "fast-check";
import { expect, it } from "vitest";
import { openingBytes } from "./opening";

// Small files and a small opening, so the shapes are plain to see.
const audio = 100;
const file = (head: ArrayLike<number>, length: number) => {
  const bytes = new Uint8Array(length);
  bytes.set(head);
  return bytes;
};
const text = (value: string) => Array.from(value, (letter) => letter.charCodeAt(0));
/** A FLAC metadata block's header: last-block flag, type, and 24-bit length. */
const block = (last: boolean, length: number) => [
  (last ? 0x80 : 0) | 6,
  (length >> 16) & 0xff,
  (length >> 8) & 0xff,
  length & 0xff,
];
const id3 = (size: number) => [
  ...text("ID3"),
  4,
  0,
  0,
  (size >> 21) & 0x7f,
  (size >> 14) & 0x7f,
  (size >> 7) & 0x7f,
  size & 0x7f,
];

it("opens an MP3 from its first frame", () => {
  expect(openingBytes(file([0xff, 0xfb], 1000), audio)).toBe(audio);
});

it("counts an MP3's ID3 tag as no part of its opening", () => {
  const bytes = file([...id3(50), ...Array(50).fill(0), 0xff, 0xfb], 1000);
  expect(openingBytes(bytes, audio)).toBe(60 + audio);
});

it("opens a FLAC after all its metadata, however large its cover", () => {
  const head = [...text("fLaC"), ...block(false, 34), ...Array(34).fill(0), ...block(true, 400)];
  // The marker, a 34-byte STREAMINFO and a 400-byte picture, each with its header.
  expect(openingBytes(file(head, 2000), audio)).toBe(4 + 38 + 404 + audio);
});

it("decodes a file whole where it gains nothing from an opening", () => {
  // Too short: under three openings of audio.
  expect(openingBytes(file([0xff, 0xfb], 299), audio)).toBeUndefined();
  // A WAV, whose header gives the length of all its samples.
  expect(openingBytes(file(text("RIFF"), 1000), audio)).toBeUndefined();
  // A FLAC whose metadata runs past the end of the file.
  expect(openingBytes(file([...text("fLaC"), ...block(false, 5000)], 1000), audio)).toBeUndefined();
});

it("never opens past a file's end, nor before its audio starts", () => {
  fc.assert(
    fc.property(fc.uint8Array({ minLength: 0, maxLength: 600 }), (bytes) => {
      const opening = openingBytes(bytes, audio);
      if (opening !== undefined) {
        expect(opening).toBeGreaterThanOrEqual(audio);
        expect(opening).toBeLessThanOrEqual(bytes.length);
      }
    }),
  );
});

it("opens a file from its head alone, where the head reaches the cut", () => {
  // The first 150 bytes of a 1,000-byte MP3: the opening is all there.
  expect(openingBytes(file([0xff, 0xfb], 150), audio, 1000)).toBe(audio);
  // The first 80 bytes are not enough to cut it from.
  expect(openingBytes(file([0xff, 0xfb], 80), audio, 1000)).toBeUndefined();
  // A file too short to gain from an opening, however much of it is in hand.
  expect(openingBytes(file([0xff, 0xfb], 150), audio, 299)).toBeUndefined();
  // A FLAC whose cover runs past the head.
  expect(
    openingBytes(file([...text("fLaC"), ...block(false, 5000)], 150), audio, 9000),
  ).toBeUndefined();
});

it("never opens past what is in hand of a longer file", () => {
  fc.assert(
    fc.property(fc.uint8Array({ minLength: 0, maxLength: 600 }), fc.nat(5000), (bytes, more) => {
      const opening = openingBytes(bytes, audio, bytes.length + more);
      if (opening !== undefined) expect(opening).toBeLessThanOrEqual(bytes.length);
    }),
  );
});
