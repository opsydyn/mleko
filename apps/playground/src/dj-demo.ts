import { Data } from "effect";
import type { DjAction, DjSide } from "./dj-controls";
import { brandName } from "./brand/brand";
import { TrackLoad } from "./track-load";

const rate = 48000;
/** Deck B runs faster, so the demo has a tempo to match. */
export const demoTempo = { A: 124, B: 128 } as const;
/** The length of each demo track, in its own bars. */
export const demoBars = 32;
export const demoCycleBars = 32;

const voices = {
  A: { root: 55, arp: [0, 7, 12, 3, 10, 7, 15, 12], hatLeft: 0.35 },
  B: { root: 49, arp: [12, 3, 7, 0, 10, 15, 7, 3], hatLeft: 0.65 },
} as const;
const fraction = (x: number) => x - Math.floor(x);

/** A kick on every beat, an offbeat hat, an offbeat bass and a panned arpeggio. */
export function synthesise(side: DjSide) {
  const bpm = demoTempo[side],
    { root, arp, hatLeft } = voices[side];
  const length = Math.round((demoBars * 240 * rate) / bpm);
  const left = new Float32Array(length),
    right = new Float32Array(length);
  const beatSeconds = 60 / bpm;
  let seed = side === "A" ? 0x1234567 : 0x7654321,
    lastNoise = 0;
  for (let i = 0; i < length; i++) {
    const beat = (i / rate) * (bpm / 60);
    const sinceKick = fraction(beat) * beatSeconds;
    const kick =
      Math.sin(2 * Math.PI * (45 * sinceKick + (110 / 28) * (1 - Math.exp(-28 * sinceKick)))) *
      Math.exp(-9 * sinceKick);
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const noise = seed / 0x80000000;
    const hat = (noise - lastNoise) * 0.5 * Math.exp(-60 * fraction(beat + 0.5) * beatSeconds);
    lastNoise = noise;
    const step = Math.floor(beat * 4),
      within = fraction(beat * 4),
      sinceStep = (within * beatSeconds) / 4;
    const bassPhase = 2 * Math.PI * root * sinceStep;
    const bass =
      step % 4 === 0
        ? 0
        : (Math.sin(bassPhase) + 0.3 * Math.sin(2 * bassPhase)) * (1 - within) ** 1.5;
    const note = arp[(step + 3 * Math.floor(step / 16)) % arp.length]!;
    const arpPhase = 2 * Math.PI * root * 4 * 2 ** (note / 12) * sinceStep;
    const pluck = (Math.sin(arpPhase) + Math.sin(3 * arpPhase) / 9) * (1 - within) ** 2;
    const arpLeft = step % 2 === 0 ? 0.8 : 0.2;
    const centre = 0.8 * kick + 0.35 * bass;
    left[i] = Math.tanh(centre + 0.36 * hatLeft * hat + 0.4 * arpLeft * pluck);
    right[i] = Math.tanh(centre + 0.36 * (1 - hatLeft) * hat + 0.4 * (1 - arpLeft) * pluck);
  }
  return { left, right };
}

/** 48 kHz 16-bit stereo, which every browser decodes. */
export function wav(left: Float32Array, right: Float32Array) {
  const bytes = new Uint8Array(44 + left.length * 4);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, left.length * 4, true);
  const sample = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + i * 4, sample(left[i]!), true);
    view.setInt16(46 + i * 4, sample(right[i]!), true);
  }
  return bytes;
}

export const demoTrackName = (side: DjSide) =>
  brandName + " demo " + side + " · " + demoTempo[side] + " BPM.wav";
/** A file the decks load exactly as they load one the user chose. */
export function demoFile(side: DjSide) {
  const { left, right } = synthesise(side);
  return new File([wav(left, right)], demoTrackName(side), { type: "audio/wav" });
}

/**
 * What the demo's tracks are tagged as. They are made here and carry no tags of their
 * own, and no picture, so each deck shows its genre.
 */
export const demoTags = (track: string) =>
  track === demoTrackName("A") || track === demoTrackName("B")
    ? { artist: brandName, genre: "Techno" }
    : undefined;

/** How long the demo waits on a track that stays on one step of its load. */
export const demoStallMs = 30_000;

/** Where the demo's two tracks stand while it waits for them. */
type DemoTracks = Data.TaggedEnum<{
  Loaded: {};
  /** Still on their way. `progress` says how far each has got, and changes as they move. */
  Waiting: { readonly progress: string };
  Failed: { readonly reason: string };
}>;
export const DemoTracks = Data.taggedEnum<DemoTracks>();

/**
 * The demo's tracks, from whether each deck holds its demo track yet and how that deck's
 * latest load stands. A deck whose load of its demo track failed stops the demo at once,
 * with that deck's own reason.
 */
export function demoTracks(
  decks: Record<DjSide, { readonly holds: boolean; readonly load: TrackLoad }>,
): DemoTracks {
  const missing = (["A", "B"] as const).filter((side) => !decks[side].holds);
  if (missing.length === 0) return DemoTracks.Loaded();
  const ours = (side: DjSide, name: string) => name === demoTrackName(side);
  for (const side of missing) {
    const load = decks[side].load;
    if (load._tag === "Failed" && ours(side, load.name))
      return DemoTracks.Failed({ reason: "Deck " + side + " · " + load.reason });
  }
  const step = (side: DjSide) =>
    TrackLoad.$match(decks[side].load, {
      Loading: ({ name, stage }) => (ours(side, name) ? stage : "waiting to start"),
      Idle: () => "waiting to start",
      Ready: () => "waiting to start",
      Failed: () => "waiting to start",
    });
  return DemoTracks.Waiting({
    progress: missing.map((side) => "deck " + side + " " + step(side)).join(" · "),
  });
}

const adjust = (
  side: DjSide,
  control: "gain" | "high" | "mid" | "low" | "filter" | "level" | "pitch",
  value: number,
): DjAction => ({
  _tag: "Adjust",
  side,
  control,
  value,
});
const closedBass = -24;

/** Applied once both tracks are loaded: A alone on air, B matched and waiting at its start. */
export const demoSetup: ReadonlyArray<DjAction> = [
  { _tag: "Crossfade", value: 0 },
  ...(["A", "B"] as const).flatMap((side) => [
    { _tag: "Cue", side } as const,
    adjust(side, "pitch", 0),
    adjust(side, "gain", 0),
    adjust(side, "high", 0),
    adjust(side, "mid", 0),
    adjust(side, "low", side === "A" ? 0 : closedBass),
    adjust(side, "filter", 0),
    adjust(side, "level", 1),
  ]),
  { _tag: "MatchBpm", side: "B" },
  { _tag: "Play", side: "A" },
];

interface DemoStep {
  /** Bars of deck A's tempo since the cycle began. */
  readonly bar: number;
  readonly action: DjAction;
}
const fadeSteps = 16;
function fade(from: number, to: number, start: number, bars: number): DemoStep[] {
  const count = bars * fadeSteps;
  return Array.from({ length: count }, (_, i) => ({
    bar: start + (i + 1) / fadeSteps,
    action: { _tag: "Crossfade", value: from + ((to - from) * (i + 1)) / count },
  }));
}
/** The incoming deck enters with its bass closed. The basses swap halfway through the fade. */
function handOver(incoming: DjSide, start: number): DemoStep[] {
  const outgoing = incoming === "A" ? "B" : "A",
    target = incoming === "B" ? 1 : 0;
  return [
    { bar: start + 4, action: { _tag: "Play", side: incoming } },
    ...fade(1 - target, 0.5, start + 4, 4),
    { bar: start + 8, action: adjust(outgoing, "low", closedBass) },
    { bar: start + 8, action: adjust(incoming, "low", 0) },
    ...fade(0.5, target, start + 8, 4),
    { bar: start + 12, action: { _tag: "Cue", side: outgoing } },
  ];
}
/** One lap: A to B, then B back to A. It ends in the state it began in. */
export const demoCycle = (): DemoStep[] => [...handOver("B", 0), ...handOver("A", 16)];
