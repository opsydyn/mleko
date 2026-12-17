import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { opensAs, readFolder } from "./read.ts";

const ascii = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
const frame = [0xff, 0xfb, 0x90, 0];
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
/** An ID3v2.3 tag holding one text frame. */
const tagged = (id: string, text: string) => {
  const body = [3, ...new TextEncoder().encode(text)];
  const one = [...ascii(id), 0, 0, 0, body.length, 0, 0, ...body];
  return [...ascii("ID3"), 3, 0, 0, 0, 0, 0, one.length, ...one];
};
/** An ID3v2.3 tag holding a front cover. */
const pictured = () => {
  const body = [0, ...ascii("image/png"), 0, 3, 0, ...png];
  const one = [...ascii("APIC"), 0, 0, 0, body.length, 0, 0, ...body];
  return [...ascii("ID3"), 3, 0, 0, 0, 0, 0, one.length, ...one];
};

const root = mkdtempSync(join(tmpdir(), "mleko-read-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const folder = (name: string, files: Readonly<Record<string, ReadonlyArray<number>>>) => {
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name, path)), { recursive: true });
    writeFileSync(join(root, name, path), Uint8Array.from(bytes));
  }
  return join(root, name);
};

describe("how a file begins", () => {
  it("says whether it is the kind its name says", () => {
    expect(opensAs("mp3", Uint8Array.from(frame))).toBe(true);
    expect(opensAs("mp3", Uint8Array.from(ascii("ID3")))).toBe(true);
    expect(opensAs("mp3", Uint8Array.from([0xff, 0x1f]))).toBe(false);
    expect(opensAs("mp3", Uint8Array.from([0xff]))).toBe(false);
    expect(opensAs("mp3", Uint8Array.from(ascii("fLaC")))).toBe(false);
    expect(opensAs("flac", Uint8Array.from(ascii("fLaC")))).toBe(true);
    expect(opensAs("flac", Uint8Array.from(ascii("fLa")))).toBe(false);
    expect(opensAs("wav", Uint8Array.from(ascii("RIFF0000WAVE")))).toBe(true);
    expect(opensAs("wav", Uint8Array.from(ascii("RIFF0000WEBP")))).toBe(false);
    expect(opensAs("wav", new Uint8Array())).toBe(false);
  });
});

describe("a folder read", () => {
  it("finds the music and the pictures in it and under it, in order, as paths from it", async () => {
    const read = await readFolder(
      folder("a", {
        "b/Two.MP3": frame,
        "b/c/Three.flac": ascii("fLaC"),
        "One.wav": ascii("RIFF0000WAVE"),
        "b/Cover.PNG": png,
      }),
    );
    expect(read.tracks.map((each) => [each.path, each.kind])).toEqual([
      ["One.wav", "wav"],
      ["b/Two.MP3", "mp3"],
      ["b/c/Three.flac", "flac"],
    ]);
    expect(read.images).toEqual([{ path: "b/Cover.PNG" }]);
    expect(read.passed).toEqual([]);
  });

  it("names a file by its bytes' hash, as the server does", async () => {
    const read = await readFolder(folder("hash", { "a.mp3": frame, "b.mp3": frame }));
    const hash = `sha256-${createHash("sha256").update(Uint8Array.from(frame)).digest("hex")}`;
    expect(read.tracks.map((each) => each.hash)).toEqual([hash, hash]);
  });

  it("says what a file's tags say: whether it has a title, and a picture of its own", async () => {
    const read = await readFolder(
      folder("tags", {
        "bare.mp3": frame,
        "blank.mp3": [...tagged("TIT2", "  "), ...frame],
        "pictured.mp3": [...pictured(), ...frame],
        "titled.mp3": [...tagged("TIT2", "A Title"), ...frame],
      }),
    );
    expect(read.tracks.map((each) => [each.path, each.titled, each.pictured])).toEqual([
      ["bare.mp3", false, false],
      ["blank.mp3", false, false],
      ["pictured.mp3", false, true],
      ["titled.mp3", true, false],
    ]);
  });

  it("passes over what is not music, what is not what it is named, and what is too large", async () => {
    const read = await readFolder(
      folder("passed", {
        "notes.txt": ascii("words"),
        "renamed.flac": frame,
        "long.mp3": [...frame, ...new Array<number>(3 * 1024 * 1024).fill(0)],
        "at the limit.mp3": [...frame, ...new Array<number>(2 * 1024 * 1024 - 4).fill(0)],
        "not a picture.jpg": ascii("words"),
        ".hidden.mp3": frame,
        ".kept/away.mp3": frame,
      }),
      2 * 1024 * 1024,
    );
    expect(read.tracks.map((each) => each.path)).toEqual(["at the limit.mp3"]);
    expect(read.images).toEqual([]);
    expect(read.passed).toEqual([
      { path: "long.mp3", why: "3 MB, over the 2 MB taken" },
      { path: "notes.txt", why: "not a kind of file the Player plays" },
      { path: "renamed.flac", why: "named .flac, and does not begin as one" },
    ]);
  });
});
