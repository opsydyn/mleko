import { readFileSync } from "node:fs";
import { expect, it } from "@effect/vitest";
import { sourceFormat } from "@mleko/audio";

import { noPath, signalPath, waitingOn } from "./signal-path";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../browser/fixtures/${name}`, import.meta.url)));

const lit = (path: ReturnType<typeof signalPath>) =>
  path.items.filter((item) => item.lit).map((item) => item.text);

it("reads a FLAC's rate and depth, and an MP3's rate, from their opening bytes", () => {
  expect(sourceFormat(fixture("chain-44100.flac"))).toEqual({
    codec: "flac",
    sampleRate: 44100,
    bitsPerSample: 16,
  });
  expect(sourceFormat(fixture("chain-48000.flac"))).toMatchObject({ sampleRate: 48000 });
  expect(sourceFormat(fixture("chain-44100.mp3"))).toEqual({ codec: "mp3", sampleRate: 44100 });
  // Too little to say, and not a file it knows.
  expect(sourceFormat(fixture("chain-44100.flac").subarray(0, 8))).toBeUndefined();
  expect(sourceFormat(new TextEncoder().encode("RIFF....WAVEfmt "))).toBeUndefined();
});

it("says a CD-rate FLAC on a 44.1 kHz device is played as it is", () => {
  const path = signalPath({ codec: "flac", sampleRate: 44100, bitsPerSample: 16 }, 44100);
  expect(lit(path)).toEqual(["44.1k", "16bit", "DIRECT"]);
  expect(path.label).toBe("Signal path: 44.1 kHz, 16-bit, played as is");
});

it("says a 96 kHz FLAC on a 48 kHz device is resampled once, and to what", () => {
  const path = signalPath({ codec: "flac", sampleRate: 96000, bitsPerSample: 24 }, 48000);
  expect(lit(path)).toEqual(["96k", "24bit", "→48k"]);
  expect(path.label).toBe("Signal path: 96 kHz, 24-bit, resampled to 48 kHz");
});

it("names an MP3's codec where a FLAC's depth goes, since it has none of its own", () => {
  const path = signalPath({ codec: "mp3", sampleRate: 48000 }, 44100);
  expect(lit(path)).toEqual(["48k", "MP3", "→44.1k"]);
  expect(path.label).toBe("Signal path: 48 kHz, MP3, resampled to 44.1 kHz");
});

it("says only the rate it plays at where the file's head could not be read", () => {
  const path = signalPath(undefined, 48000);
  expect(lit(path)).toEqual(["→48k"]);
  expect(path.label).toBe("Signal path: played at 48 kHz");
});

it("keeps four annunciators in every case, so the display keeps its shape", () => {
  const paths = [
    noPath,
    signalPath(undefined, 44100),
    signalPath({ codec: "mp3", sampleRate: 44100 }, 44100),
    signalPath({ codec: "flac", sampleRate: 192000, bitsPerSample: 24 }, 44100),
    signalPath({ codec: "flac", sampleRate: 48000, bitsPerSample: 16 }, 48000, 44100),
  ];
  for (const path of paths) expect(path.items).toHaveLength(4);
  expect(lit(noPath)).toEqual([]);
  expect(lit(paths[3]!)).toEqual(["192k", "24bit", "→44.1k"]);
});

// A device changed mid-session to another rate is resampled to by the browser, after the
// Player: the display says so, and "DIRECT" goes out (docs/adr/0033-audio-at-the-devices-rate.md).
it("says the browser resamples to a device changed to another rate since the Player opened", () => {
  const asIs = signalPath({ codec: "flac", sampleRate: 48000, bitsPerSample: 16 }, 48000, 44100);
  expect(lit(asIs)).toEqual(["48k", "16bit", "OUT 44.1k"]);
  expect(asIs.label).toBe(
    "Signal path: 48 kHz, 16-bit, played at 48 kHz, resampled by the browser to 44.1 kHz",
  );
  const twice = signalPath({ codec: "flac", sampleRate: 96000, bitsPerSample: 24 }, 48000, 44100);
  expect(lit(twice)).toEqual(["96k", "24bit", "→48k", "OUT 44.1k"]);
  expect(twice.label).toBe(
    "Signal path: 96 kHz, 24-bit, resampled to 48 kHz, then by the browser to 44.1 kHz",
  );
  expect(signalPath(undefined, 48000, 96000).label).toBe(
    "Signal path: played at 48 kHz, resampled by the browser to 96 kHz",
  );
  // Back at the Player's own rate, nothing more is said.
  expect(signalPath({ codec: "mp3", sampleRate: 48000 }, 48000, 48000).label).toBe(
    "Signal path: 48 kHz, MP3, played as is",
  );
});

// A deck sought past what has come waits there for the audio, and the display says so
// (docs/adr/0032-listening-like-a-streaming-service.md).
it("lights WAIT, and says so, while a deck waits at a place sought past what has come", () => {
  const path = signalPath({ codec: "flac", sampleRate: 44100, bitsPerSample: 16 }, 44100);
  const waiting = waitingOn(path, true);
  expect(lit(waiting)).toEqual(["44.1k", "16bit", "DIRECT", "WAIT"]);
  expect(waiting.label).toBe("Signal path: 44.1 kHz, 16-bit, played as is, waiting for the audio");
  const playing = waitingOn(path, false);
  expect(lit(playing)).toEqual(["44.1k", "16bit", "DIRECT"]);
  expect(playing.label).toBe(path.label);
  // Its place is kept, unlit, so the display keeps its shape.
  expect(waitingOn(noPath, false).items).toHaveLength(5);
});
