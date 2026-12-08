import type { Html } from "effect/ui/html";
import { css } from "@pleat/ui";
import { Match } from "effect";

import { given } from "./decide.ts";
import { clamp } from "./motion.ts";
import { areaOf, graphScreen, graphSkin, gridLine, pathOf, plot, type Point } from "./graph.ts";

// An attack, decay, sustain, release envelope, drawn as an analogue one moves: each stage
// bends as a capacitor charges or drains, not in straight lines. Display only.

/** Times in milliseconds; the sustain level from 0 to 1. */
export interface Envelope {
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
}

export type Stage = "Attack" | "Decay" | "Sustain" | "Release";

/** Where a playing note is: its stage, and how far through it, from 0 to 1. */
export interface Playhead {
  readonly stage: Stage;
  readonly progress: number;
}

interface Box {
  readonly width: number;
  readonly height: number;
}

// The sustain is a level, not a time: it is held for a fixed share of the width.
const hold = 0.22;
// Each timed stage is as wide as the log of its time, so a 2 ms click and a 4 s swell can
// both be read on one screen. A stage of no time still gets a sliver, as no real circuit
// moves in no time.
const sliver = 0.3;
const weight = (ms: number) => sliver + Math.log10(1 + Math.max(0, ms || 0));
// How hard each stage bends. An analogue attack charges towards a level above its peak
// and is cut off there, so it rises quickly and rounds over; decay and release drain.
const charge = 1.5;
const drain = 4;
const samples = 16;

const level = (envelope: Envelope) => clamp(envelope.sustain || 0);

/** How wide each stage is drawn: attack, decay, sustain and release, summing to `width`. */
export function stageWidths(envelope: Envelope, width: number) {
  const timed = [envelope.attack, envelope.decay, envelope.release].map(weight);
  const total = timed.reduce((sum, each) => sum + each, 0);
  const [attack, decay, release] = timed.map((each) => (each / total) * width * (1 - hold));
  return [attack!, decay!, width * hold, release!] as const;
}

// Each stage's level, from 0 to 1, at `u` of the way through it.
const rise = (u: number) => (1 - Math.exp(-charge * u)) / (1 - Math.exp(-charge));
const fall = (from: number, to: number, u: number) =>
  to + (from - to) * ((Math.exp(-drain * u) - Math.exp(-drain)) / (1 - Math.exp(-drain)));

const shapeOf = (envelope: Envelope, box: Box) => {
  const [attack, decay] = stageWidths(envelope, box.width);
  const sustain = level(envelope);
  // Each stage's start and end, worked out from the ends so the corners land exactly.
  const peak = attack;
  const settled = attack + decay;
  const released = box.width - stageWidths(envelope, box.width)[3];
  const y = (value: number) => box.height * (1 - value) + 0;
  return {
    Attack: (u: number): Point => ({ x: peak * u, y: y(rise(u)) }),
    Decay: (u: number): Point => ({ x: peak + (settled - peak) * u, y: y(fall(1, sustain, u)) }),
    Sustain: (u: number): Point => ({ x: settled + (released - settled) * u, y: y(sustain) }),
    Release: (u: number): Point => ({
      x: released + (box.width - released) * u,
      y: y(fall(sustain, 0, u)),
    }),
  };
};

/** The curve as points, from silence through each stage back to silence. */
export function envelopePoints(envelope: Envelope, box: Box): ReadonlyArray<Point> {
  const shape = shapeOf(envelope, box);
  const steps = Array.from({ length: samples + 1 }, (_, i) => i / samples);
  return [
    ...steps.map(shape.Attack),
    ...steps.slice(1).map(shape.Decay),
    shape.Sustain(1),
    ...steps.slice(1).map(shape.Release),
  ];
}

/** Where on the curve a playing note is. Progress outside 0 to 1 is held at its ends. */
export const envelopeAt = (envelope: Envelope, box: Box, playhead: Playhead): Point =>
  shapeOf(envelope, box)[playhead.stage](clamp(playhead.progress || 0));

const round = (value: number, places: number) =>
  String(Math.round(value * 10 ** places) / 10 ** places);

/** A time as an engineer writes it: "2.5 ms", "200 ms", "1.2 s", "13 s". */
export const formatTime = (ms: number) =>
  Match.value(Math.max(0, ms || 0)).pipe(
    Match.when(
      (value) => value < 9.95,
      (value) => `${round(value, 1)} ms`,
    ),
    Match.when(
      (value) => Math.round(value) < 1000,
      (value) => `${Math.round(value)} ms`,
    ),
    Match.when(
      (value) => value < 9950,
      (value) => `${round(value / 1000, 1)} s`,
    ),
    Match.orElse((value) => `${Math.round(value / 1000)} s`),
  );

/** What a screen reader says: "Envelope: attack 10 ms, decay 200 ms, sustain 60%, …". */
export const envelopeName = (envelope: Envelope, label = "Envelope") =>
  `${label}: attack ${formatTime(envelope.attack)}, decay ${formatTime(envelope.decay)}, ` +
  `sustain ${Math.round(level(envelope) * 100)}%, release ${formatTime(envelope.release)}`;

/**
 * An envelope on a small screen, with a dot where a playing note is if given one. It only
 * displays, and is one picture to a screen reader, named for its values.
 */
export const EnvelopeCurve = <M>(
  h: Html.H<M>,
  options: {
    readonly envelope: Envelope;
    readonly playhead?: Playhead | undefined;
    /** What the envelope shapes, e.g. "Filter envelope". "Envelope" if not given. */
    readonly label?: string | undefined;
    /** The trace's colour, as any CSS colour. */
    readonly ink?: string | undefined;
  },
) => {
  const points = envelopePoints(options.envelope, plot);
  const [attack, decay, , release] = stageWidths(options.envelope, plot.width);
  // Faint lines where each stage hands over to the next.
  const stages = [attack, attack + decay, plot.width - release].map((x, i) =>
    gridLine(h, `stage-${i}`, [x, 0, x, plot.height]),
  );
  return graphScreen(h, { name: envelopeName(options.envelope, options.label), ink: options.ink }, [
    ...stages,
    gridLine(h, "floor", [0, plot.height, plot.width, plot.height], true),
    h.path.key("area").attr("d", areaOf(points)).pipe(css(graphSkin.area)),
    h.path
      .key("trace")
      .attrs({ d: pathOf(points), "data-part": "envelope" })
      .pipe(css(graphSkin.trace)),
    given(options.playhead, (playhead) => {
      const at = envelopeAt(options.envelope, plot, playhead);
      return h.circle
        .key("playhead")
        .attrs({ cx: String(at.x), cy: String(at.y), r: "3", "data-part": "playhead" })
        .pipe(css(graphSkin.dot));
    }),
  ]);
};
