import { id3v2Length } from "./id3";

// A track can start playing before all of it is decoded. The browser decodes the opening
// bytes of an MP3 or a FLAC to the very samples the whole file gives there, so a deck can
// play the opening while the rest decodes, and swap the whole in underneath it.

/** How much audio to decode first: a mebibyte, some 7 s of FLAC or 26 s of 320 kbps MP3. */
const openingAudio = 1024 * 1024;

const ascii = (bytes: Uint8Array, at: number, text: string) =>
  [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

/** Where a FLAC's frames start: after its marker and every metadata block, cover art included. */
function flacAudio(bytes: Uint8Array, from: number): number | undefined {
  let at = from + 4;
  for (;;) {
    if (at + 4 > bytes.length) return undefined;
    const last = (bytes[at]! & 0x80) !== 0;
    at += 4 + ((bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (last) return at;
  }
}

/** Where a file's audio starts, if it is an MP3 or a FLAC. */
function audioStart(bytes: Uint8Array): number | undefined {
  const from = id3v2Length(bytes.subarray(0, 10));
  if (ascii(bytes, from, "fLaC")) return flacAudio(bytes, from);
  // An MPEG audio frame starts with eleven set bits.
  const mpeg = bytes[from] === 0xff && ((bytes[from + 1] ?? 0) & 0xe0) === 0xe0;
  return mpeg ? from : undefined;
}

/**
 * How many of a file's bytes to decode first, or undefined where the whole should be
 * decoded at once: a format that cannot be cut short, or a file too short to gain from it.
 * `bytes` may be only the file's head, with `total` its whole length: the cut is then
 * given only where the head reaches it.
 */
export function openingBytes(
  bytes: Uint8Array,
  audio = openingAudio,
  total = bytes.length,
): number | undefined {
  const start = audioStart(bytes);
  if (start === undefined || total < start + 3 * audio) return undefined;
  return start + audio <= bytes.length ? start + audio : undefined;
}
