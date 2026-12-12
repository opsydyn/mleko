import type { Html } from "effect/ui/html";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match } from "effect";

import { given } from "./decide.ts";
import { clamp } from "./motion.ts";
import {
  areaOf,
  graphScreen,
  graphSkin,
  gridLine,
  legend,
  pathOf,
  plot,
  type Point,
} from "./graph.ts";

// A filter's frequency response on a small screen. The line is what the knobs set, worked
// out from the classic analogue designs, so it follows the knobs at once with no audio
// running. What the sound engine measures, when there is any, is a faint trace behind it.

export type FilterMode = "Lowpass" | "Highpass" | "Bandpass";

export interface Filter {
  readonly mode: FilterMode;
  /** In hertz. */
  readonly cutoff: number;
  /** From 0 to 1: none, to the edge of ringing on its own. */
  readonly resonance: number;
  /** 2 poles cut 12 dB an octave; 4 poles, 24. */
  readonly poles: 2 | 4;
}

const lowest = 20;
const highest = 20000;

/** Frequencies spaced evenly to the ear, from 20 Hz to 20 kHz: where a response is read. */
export const responseFrequencies = (count = 128) =>
  Array.from(
    { length: count },
    (_, i) => lowest * (highest / lowest) ** (i / Math.max(1, count - 1)),
  );

const finite = (value: number, otherwise: number) =>
  Bool.match(Number.isFinite(value), { onTrue: () => value, onFalse: () => otherwise });

// Complex numbers, as pairs: the filters are worked out in the analogue domain, at s = jw.
type Complex = readonly [number, number];
const times = ([a, b]: Complex, [c, d]: Complex): Complex => [a * c - b * d, a * d + b * c];
const size = ([a, b]: Complex) => Math.hypot(a, b);

// Two poles: a state-variable filter, its Q from 0.71 (no peak) up to about 23.
const twoPole = (mode: FilterMode, w: number, resonance: number) => {
  const q = Math.SQRT1_2 * 2 ** (5 * resonance);
  const below = size([1 - w * w, w / q]);
  const above = Match.value(mode).pipe(
    Match.when("Lowpass", () => 1),
    Match.when("Highpass", () => w * w),
    Match.when("Bandpass", () => w / q),
    Match.exhaustive,
  );
  return above / below;
};

// Four poles: a transistor ladder, four one-pole stages with the output fed back to the
// input. As its resonance is turned up it loses bass, as the real circuit does.
const feedback = 3.9;
const ladder = (w: number, resonance: number) => {
  const stage: Complex = [1, w];
  const fourth = times(times(stage, stage), times(stage, stage));
  return size([fourth[0] + feedback * resonance, fourth[1]]);
};
const fourPole = (mode: FilterMode, w: number, resonance: number) =>
  Match.value(mode).pipe(
    Match.when("Lowpass", () => 1 / ladder(w, resonance)),
    Match.when("Highpass", () => w ** 4 / ladder(w, resonance)),
    // A ladder has no band-pass of its own: two two-pole band-passes in a row stand in.
    Match.when("Bandpass", () => twoPole("Bandpass", w, resonance) ** 2),
    Match.exhaustive,
  );

const decibels = (gain: number) => 20 * Math.log10(Math.max(gain, 1e-6));

/** The response the knobs set, in decibels at each frequency: no audio needed. */
export function idealResponse(
  filter: Filter,
  frequencies: ReadonlyArray<number> = responseFrequencies(),
): ReadonlyArray<number> {
  const cutoff = Math.min(40000, Math.max(10, finite(filter.cutoff, 1000)));
  const resonance = clamp(finite(filter.resonance, 0));
  const response = Match.value(filter.poles).pipe(
    Match.when(4, () => fourPole),
    Match.orElse(() => twoPole),
  );
  return frequencies.map((hz) => decibels(response(filter.mode, hz / cutoff, resonance)));
}

// The screen's scale: a resonant peak fits above 0 dB, and a steep cut runs off the bottom.
const ceiling = 18;
const floor = -48;
// A level past either end of the scale is drawn a little way off the screen, which clips
// it, so a deep cut falls out of sight as on an analyser rather than running along the
// bottom edge as if the filter stopped cutting there.
const overrun = 0.1;

const xOf = (hz: number) => (Math.log(hz / lowest) / Math.log(highest / lowest)) * plot.width;

/** Levels at evenly spaced frequencies, as points across a screen `width` by `height`. */
export function responsePoints(
  levels: ReadonlyArray<number>,
  box: { readonly width: number; readonly height: number },
): ReadonlyArray<Point> {
  const last = Math.max(1, levels.length - 1);
  return levels.map((db, i) => ({
    x: (i / last) * box.width,
    y:
      Math.min(
        1 + overrun,
        Math.max(-overrun, (ceiling - finite(db, floor * 2)) / (ceiling - floor)),
      ) * box.height,
  }));
}

const round = (value: number, places: number) =>
  String(Math.round(value * 10 ** places) / 10 ** places);

/** A frequency as a panel prints it: "80 Hz", "440 Hz", "1.2 kHz", "12 kHz". */
export const formatFrequency = (hz: number) =>
  Match.value(Math.max(0, finite(hz, 0))).pipe(
    Match.when(
      (value) => Math.round(value) < 1000,
      (value) => `${Math.round(value)} Hz`,
    ),
    Match.when(
      (value) => value < 9950,
      (value) => `${round(value / 1000, 1)} kHz`,
    ),
    Match.orElse((value) => `${Math.round(value / 1000)} kHz`),
  );

const modeNames: Record<FilterMode, string> = {
  Lowpass: "Low-pass",
  Highpass: "High-pass",
  Bandpass: "Band-pass",
};

/** What a screen reader says: "Low-pass filter, 24 dB per octave, cutoff 1.2 kHz, …". */
export const filterName = (filter: Filter) =>
  `${modeNames[filter.mode]} filter, ${filter.poles * 6} dB per octave, ` +
  `cutoff ${formatFrequency(filter.cutoff)}, resonance ${Math.round(clamp(finite(filter.resonance, 0)) * 100)}%`;

// Where the graticule's lines fall: each decade, and 0 dB.
const decades = [
  [100, "100"],
  [1000, "1k"],
  [10000, "10k"],
] as const;

/**
 * A frequency response on a small screen. `response` is the line: from `idealResponse`, or
 * the caller's own maths. `measured`, if given, is what the sound really did, drawn faintly
 * behind it. Both are decibels at `responseFrequencies()`. It only displays, and is one
 * picture to a screen reader: name it with `filterName`.
 */
export const ResponseCurve = <M>(
  h: Html.H<M>,
  options: {
    readonly response: ReadonlyArray<number>;
    readonly measured?: ReadonlyArray<number> | undefined;
    readonly label: string;
    /** The trace's colour, as any CSS colour. */
    readonly ink?: string | undefined;
  },
) => {
  const points = responsePoints(options.response, plot);
  const zero = (ceiling / (ceiling - floor)) * plot.height;
  return graphScreen(h, { name: options.label, ink: options.ink }, [
    ...decades.flatMap(([hz, text]) => [
      gridLine(h, `decade-${hz}`, [xOf(hz), 0, xOf(hz), plot.height]),
      legend(h, `legend-${hz}`, { x: xOf(hz) + 2, y: plot.height - 2 }, text),
    ]),
    gridLine(h, "zero", [0, zero, plot.width, zero], true),
    legend(h, "legend-zero", { x: 2, y: zero - 2 }, "0 dB"),
    given(options.measured, (measured) =>
      h.path
        .key("measured")
        .attrs({ d: pathOf(responsePoints(measured, plot)), "data-part": "measured" })
        .pipe(css(graphSkin.echo)),
    ),
    h.path
      .key("area")
      .attr("d", areaOf(points, plot.height * (1 + overrun)))
      .pipe(css(graphSkin.area)),
    h.path
      .key("trace")
      .attrs({ d: pathOf(points), "data-part": "response" })
      .pipe(css(graphSkin.trace)),
  ]);
};
