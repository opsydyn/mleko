import { expect, it } from "vitest";
import fc from "fast-check";
import { estimateBpm } from "@mleko/audio";
import {
  demoBars,
  demoCycle,
  demoCycleBars,
  demoFile,
  demoSetup,
  demoTags,
  demoTempo,
  demoTrackName,
  demoTracks,
  DemoTracks,
  synthesise,
  wav,
} from "./dj-demo";
import type { DjAction, DjSide } from "./dj-controls";
import { TrackLoad } from "./track-load";

const sides = ["A", "B"] as const;

// Each deck synthesises about a minute of stereo audio twice, alongside the browser builds.
it.each(sides)(
  "synthesises deck %s deterministically over whole bars within full scale",
  { timeout: 15_000 },
  (side) => {
    const first = synthesise(side),
      again = synthesise(side);
    expect(first.left.length).toBe(Math.round((demoBars * 240 * 48000) / demoTempo[side]));
    expect(first.right.length).toBe(first.left.length);
    // Compare the PCM directly so the matcher needn't enumerate millions of samples.
    for (const channel of ["left", "right"] as const) {
      const original = first[channel];
      expect(again[channel].length).toBe(original.length);
      expect(again[channel].findIndex((sample, i) => !Object.is(sample, original[i]))).toBe(-1);
    }
    let peak = 0,
      apart = 0;
    for (let i = 0; i < first.left.length; i++) {
      peak = Math.max(peak, Math.abs(first.left[i]!), Math.abs(first.right[i]!));
      apart = Math.max(apart, Math.abs(first.left[i]! - first.right[i]!));
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(1);
    // The decks' visuals read both channels, so the two must differ.
    expect(apart).toBeGreaterThan(0.05);
  },
);

it("gives each deck a tempo the analyser finds, close enough for Match to align them", () => {
  for (const side of sides)
    expect(estimateBpm(synthesise(side).left, 48000)).toBeCloseTo(demoTempo[side], 1);
  // Match refuses anything beyond the ±8% tempo fader.
  expect(Math.abs(100 * (demoTempo.A / demoTempo.B - 1))).toBeLessThan(8);
});

it("wraps samples as 48 kHz 16-bit stereo WAV, clamping what exceeds full scale", () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.tuple(
          fc.float({ min: -2, max: 2, noNaN: true }),
          fc.float({ min: -2, max: 2, noNaN: true }),
        ),
        {
          minLength: 1,
          maxLength: 64,
        },
      ),
      (frames) => {
        const bytes = wav(
          Float32Array.from(frames, ([l]) => l),
          Float32Array.from(frames, ([, r]) => r),
        );
        const view = new DataView(bytes.buffer);
        const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
        expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
        expect(bytes.length).toBe(44 + frames.length * 4);
        expect(view.getUint32(4, true)).toBe(bytes.length - 8);
        expect(view.getUint16(20, true)).toBe(1);
        expect(view.getUint16(22, true)).toBe(2);
        expect(view.getUint32(24, true)).toBe(48000);
        expect(view.getUint32(28, true)).toBe(48000 * 4);
        expect(view.getUint16(32, true)).toBe(4);
        expect(view.getUint16(34, true)).toBe(16);
        expect(view.getUint32(40, true)).toBe(frames.length * 4);
        frames.forEach(([l, r], i) => {
          const expected = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767) + 0;
          expect(view.getInt16(44 + i * 4, true)).toBe(expected(l));
          expect(view.getInt16(46 + i * 4, true)).toBe(expected(r));
        });
      },
    ),
  );
});

it("names each demo track as a WAV file of its deck", async () => {
  const file = demoFile("B");
  expect(file.name).toMatch(/\.wav$/);
  expect(file.name).toContain(String(demoTempo.B));
  expect(file.name).not.toBe(demoFile("A").name);
  expect(file.size).toBe(44 + synthesise("B").left.length * 4);
});

interface Desk {
  crossfader: number;
  playing: Record<DjSide, boolean>;
  low: Record<DjSide, number>;
  /** The bar at which each playing deck started. */
  since: Record<DjSide, number>;
  longest: number;
}
function apply(desk: Desk, bar: number, action: DjAction) {
  if (action._tag === "Crossfade") desk.crossfader = action.value;
  else if (action._tag === "Play") {
    desk.playing[action.side] = !desk.playing[action.side];
    desk.since[action.side] = bar;
  } else if (action._tag === "Cue") {
    if (desk.playing[action.side])
      desk.longest = Math.max(desk.longest, bar - desk.since[action.side]);
    desk.playing[action.side] = false;
  } else if (action._tag === "Adjust" && action.control === "low")
    desk.low[action.side] = action.value;
}
function afterSetup(): Desk {
  const desk: Desk = {
    crossfader: 0.7,
    playing: { A: false, B: false },
    low: { A: 3, B: 3 },
    since: { A: 0, B: 0 },
    longest: 0,
  };
  for (const action of demoSetup) apply(desk, 0, action);
  return desk;
}

it("sets up deck A alone on air with deck B matched, silent in the bass and waiting", () => {
  const desk = afterSetup();
  expect(desk).toMatchObject({
    crossfader: 0,
    playing: { A: true, B: false },
    low: { A: 0, B: -24 },
  });
  expect(demoSetup.findIndex((a) => a._tag === "MatchBpm" && a.side === "B")).toBeGreaterThan(-1);
  // Match sets B's pitch, so A's must already be at rest.
  expect(
    demoSetup.findIndex((a) => a._tag === "Adjust" && a.side === "A" && a.control === "pitch"),
  ).toBeLessThan(demoSetup.findIndex((a) => a._tag === "MatchBpm"));
});

it("runs in bar order and returns the desk to where the cycle began, so it can repeat", () => {
  const cycle = demoCycle();
  for (let i = 1; i < cycle.length; i++)
    expect(cycle[i]!.bar).toBeGreaterThanOrEqual(cycle[i - 1]!.bar);
  expect(cycle[0]!.bar).toBeGreaterThan(0);
  expect(cycle.at(-1)!.bar).toBeLessThanOrEqual(demoCycleBars);
  const desk = afterSetup();
  const start = structuredClone({ ...desk, since: undefined, longest: undefined });
  for (const step of cycle) apply(desk, step.bar, step.action);
  expect({ ...desk, since: undefined, longest: undefined }).toEqual(start);
});

it("hands over to B and back, swapping the bass at the midpoint of each fade", () => {
  const desk = afterSetup();
  const seen: string[] = [];
  let previous = desk.crossfader,
    direction = 0;
  for (const { bar, action } of demoCycle()) {
    apply(desk, bar, action);
    if (action._tag === "Crossfade") {
      const turn = Math.sign(action.value - previous);
      // One sweep each way, with no reversal inside a fade.
      if (turn !== direction) seen.push(turn > 0 ? "to B" : "to A");
      direction = turn;
      previous = action.value;
      expect(action.value).toBeGreaterThanOrEqual(0);
      expect(action.value).toBeLessThanOrEqual(1);
    }
    if (action._tag === "Adjust") expect(desk.crossfader).toBeCloseTo(0.5, 10);
    // Two kicks never sound together: at most one deck has its bass open.
    expect(Number(desk.low.A === 0) + Number(desk.low.B === 0)).toBeLessThanOrEqual(1);
    // A deck is only stopped once the crossfader has left it.
    if (action._tag === "Cue") expect(desk.crossfader).toBe(action.side === "A" ? 1 : 0);
    // A deck only starts while the crossfader is fully on the other.
    if (action._tag === "Play") expect(desk.crossfader).toBe(action.side === "A" ? 1 : 0);
  }
  expect(seen).toEqual(["to B", "to A"]);
});

it("never asks a deck to play past the end of its track, over repeated cycles", () => {
  const desk = afterSetup();
  for (let lap = 0; lap < 3; lap++)
    for (const step of demoCycle()) apply(desk, lap * demoCycleBars + step.bar, step.action);
  expect(desk.longest).toBeGreaterThan(0);
  expect(desk.longest).toBeLessThan(demoBars);
});

const stages = ["starting audio", "decoding", "analysing"] as const;
// A deck's latest load, of its own demo track or of some other file.
const load = (side: DjSide) =>
  fc
    .tuple(fc.boolean(), fc.string({ maxLength: 12 }), fc.constantFrom(...stages))
    .chain(([ours, other, stage]) => {
      const name = ours ? demoTrackName(side) : other + ".mp3";
      return fc.constantFrom<TrackLoad>(
        TrackLoad.Idle(),
        TrackLoad.Loading({ name, stage }),
        TrackLoad.Ready({ name }),
        TrackLoad.Failed({ name, reason: "No audio in " + other }),
      );
    });
const deck = (side: DjSide) => fc.record({ holds: fc.boolean(), load: load(side) });
const decks = fc.record({ A: deck("A"), B: deck("B") });

it("goes on once both decks hold their demo tracks, whatever their latest loads say", () => {
  fc.assert(
    fc.property(load("A"), load("B"), (a, b) => {
      const tracks = demoTracks({ A: { holds: true, load: a }, B: { holds: true, load: b } });
      return tracks._tag === "Loaded";
    }),
  );
});

it("stops at once with a deck's own reason when its demo track fails to load", () => {
  const failed = TrackLoad.Failed({
    name: demoTrackName("B"),
    reason: "Worker script failed to load",
  });
  expect(
    demoTracks({
      A: { holds: false, load: TrackLoad.Loading({ name: demoTrackName("A"), stage: "decoding" }) },
      B: { holds: false, load: failed },
    }),
  ).toEqual(DemoTracks.Failed({ reason: "Deck B · Worker script failed to load" }));
  // The verdict follows the loads alone: a failure is the demo's only when the demo
  // track is the one that failed and the deck does not already hold it.
  fc.assert(
    fc.property(decks, (desk) => {
      const tracks = demoTracks(desk);
      const failing = (["A", "B"] as const).filter((side) => {
        const { holds, load } = desk[side];
        return !holds && load._tag === "Failed" && load.name === demoTrackName(side);
      });
      if (failing.length === 0) return tracks._tag !== "Failed";
      const side = failing[0]!;
      const reason = (desk[side].load as Extract<TrackLoad, { _tag: "Failed" }>).reason;
      return tracks._tag === "Failed" && tracks.reason === "Deck " + side + " · " + reason;
    }),
  );
});

it("tells how far each missing track has got, so a load that moves on is not a stall", () => {
  const loading = (side: DjSide, stage: (typeof stages)[number]) => ({
    holds: false,
    load: TrackLoad.Loading({ name: demoTrackName(side), stage }),
  });
  const progress = (desk: Parameters<typeof demoTracks>[0]) => {
    const tracks = demoTracks(desk);
    return tracks._tag === "Waiting" ? tracks.progress : tracks._tag;
  };
  expect(progress({ A: loading("A", "decoding"), B: loading("B", "analysing") })).toBe(
    "deck A decoding · deck B analysing",
  );
  // A deck that already holds its track is not waited on; one whose latest load is of
  // something else has not started on the demo's yet.
  expect(
    progress({
      A: { holds: true, load: TrackLoad.Ready({ name: demoTrackName("A") }) },
      B: { holds: false, load: TrackLoad.Ready({ name: "mine.mp3" }) },
    }),
  ).toBe("deck B waiting to start");
  // Each step a load reaches reads differently from the one before.
  for (let i = 1; i < stages.length; i++)
    expect(progress({ A: loading("A", stages[i]!), B: loading("B", "analysing") })).not.toBe(
      progress({ A: loading("A", stages[i - 1]!), B: loading("B", "analysing") }),
    );
});

it("tags its own tracks with a genre to draw, and no one else's", () => {
  for (const side of sides) {
    expect(demoTags(demoTrackName(side))?.genre).toBe("Techno");
  }
  expect(demoTags("night signal.mp3")).toBeUndefined();
});
