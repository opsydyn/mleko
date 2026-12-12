import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { linear } from "@opsydyn/foldkit-viz/math/scale";
import { area } from "@opsydyn/foldkit-viz/shape/area";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Array as Arr, Boolean as Bool, Match, Option, Schema } from "effect";

import { round } from "./control.ts";
import { present } from "./decide.ts";
import { clamp } from "./motion.ts";
import { presses, type Press } from "./press.ts";
import { forced, forcedFocus, tokens } from "./skin.ts";
import { recess } from "./bezel.ts";

// A track's waveform as a seek bar: the whole track's loudness drawn end to end, the
// part already played lit, and a playhead that can be dragged.
export const WaveformEvent = UiSchema.TaggedEnum({
  // Where the user asked to go, from 0 at the start to 1 at the end.
  Sought: { position: Schema.Number },
});

const Message = UiSchema.TaggedEnum({
  Sought: { position: Schema.Number },
  Nudged: { by: Schema.Number },
});

// A column with no usable reading is drawn as silence.
const finiteOrSilent = (value: number) =>
  Bool.match(Number.isFinite(value), { onTrue: () => value, onFalse: () => 0 });

/**
 * Reduces `samples` to `columns` pairs of lowest and highest value. Keeping both ends of
 * every column, rather than an average, is what keeps a single loud hit visible.
 */
export const envelope = (samples: ArrayLike<number>, columns: number) => {
  const low = Array.from({ length: columns }, () => 0);
  const high = Array.from({ length: columns }, () => 0);
  const count = samples.length;
  // With no samples there is nothing to read, and every column stays at silence.
  for (let column = 0; column < columns && count > 0; column++) {
    const from = Math.floor((column * count) / columns);
    // A column narrower than one sample still reads the sample it falls on.
    const to = Math.max(from + 1, Math.floor(((column + 1) * count) / columns));
    let least = Infinity;
    let most = -Infinity;
    for (let index = from; index < to && index < count; index++) {
      const value = samples[index]!;
      least = Math.min(least, value);
      most = Math.max(most, value);
    }
    low[column] = finiteOrSilent(least);
    high[column] = finiteOrSilent(most);
  }
  return { low, high };
};

/** The envelope as one closed SVG path, a unit wide per column and `height` tall. */
export const waveformPath = (
  low: ReadonlyArray<number>,
  high: ReadonlyArray<number>,
  height: number,
) => {
  // Full scale stops a little short of the edges, so peaks are not clipped by the frame.
  const y = linear({ domain: [-1, 1], range: [height * 0.97, height * 0.03], clamp: true });
  // Each column is drawn across its full width, so a single column is still a bar.
  const edges = (values: ReadonlyArray<number>) =>
    values.flatMap((value, column): Array<readonly [number, number]> => [
      [column, y(value)],
      [column + 1, y(value)],
    ]);
  return Match.value(high.length).pipe(
    Match.when(0, () => ""),
    Match.orElse(() => area(edges(high), edges(low), { digits: 2 }) ?? ""),
  );
};

// The beat grid. A track's beats are followed through it by whoever analysed it, a
// stretch at a time, and are drawn here as a DJ counts them: in bars, in runs of four
// bars, and in phrases. The finer lines are only drawn where the bar is wide enough to
// keep them apart, so a whole track shows its phrases and a short loop its every beat.

/** A stretch of a track at one tempo, as a beat follower gives it. */
export interface GridSpan {
  /** The time in the track, in seconds, from which this holds, until the next span's. */
  readonly from: number;
  readonly bpm: number;
  /** A time, in seconds, that a beat falls on. It need not be within the stretch. */
  readonly beat: number;
}

// More lines than this is no grid, only a wash: a tempo no track has was given.
const mostBeats = 20000;
const positive = (value: number) => Number.isFinite(value) && value > 0;
// The beats of one stretch, in seconds, between `start` and `end`. None is closer to
// `last`, the beat before the stretch, than half a beat: that would be the same beat,
// heard by both stretches.
const stretchBeats = (span: GridSpan, count: number, start: number, end: number, last: number) => {
  const step = 60 / (span.bpm * count);
  const from = Math.max(start, last + step / 2);
  const first = span.beat + Math.ceil((from - span.beat) / step - 1e-9) * step;
  const fit = Math.ceil((end - first) / step - 1e-9);
  const length = Bool.match(positive(step) && fit <= mostBeats, {
    onTrue: () => Math.max(0, fit),
    onFalse: () => 0,
  });
  return Array.from({ length }, (_, index) => first + index * step);
};
const lastOf = (beats: ReadonlyArray<number>) =>
  Option.getOrElse(Arr.last(beats), () => Number.NEGATIVE_INFINITY);
const allBeats = (spans: ReadonlyArray<GridSpan>, duration: number, count: number) =>
  spans.reduce<ReadonlyArray<number>>((beats, span, index) => {
    // The first stretch is counted back to the track's start.
    const start = Math.max(0, Math.min(index, 1) * span.from);
    const end = Math.min(duration, Option.getOrElse(Arr.get(spans, index + 1), () => span).from);
    const until = Bool.match(index === spans.length - 1, {
      onTrue: () => duration,
      onFalse: () => end,
    });
    return [...beats, ...stretchBeats(span, count, start, until, lastOf(beats))];
  }, []);

/**
 * Where each beat of a track falls, from 0 at its start to 1 at its end, in order.
 * `spans` is the beat as it was followed through the track, in order of `from`, and
 * `duration` the track's length in seconds. `count` is how many beats the DJ counts to
 * each one found: 2 for double time, 0.5 for half. Give the result to `Waveform`'s grid.
 */
export const gridBeats = (
  spans: ReadonlyArray<GridSpan>,
  duration: number,
  count = 1,
): ReadonlyArray<number> =>
  Bool.match(positive(duration), {
    onTrue: () =>
      allBeats(spans, duration, count).map((seconds) =>
        clamp(Math.round((seconds / duration) * 1e7) / 1e7),
      ),
    onFalse: () => [],
  });

/**
 * Which of `beats` is nearest `position`, both from 0 to 1, counted from 0. It is the
 * `downbeat` for a grid whose bars are counted from where the DJ says bar 1 is.
 */
export const gridBeatAt = (beats: ReadonlyArray<number>, position: number) =>
  beats.reduce(
    (near, at, index) =>
      Bool.match(Math.abs(at - position) < Math.abs(beats[near]! - position), {
        onTrue: () => index,
        onFalse: () => near,
      }),
    0,
  );

const GridSchema = Schema.Struct({
  /** Where each beat falls, from 0 to 1 and in order, as `gridBeats` gives them. */
  beats: Schema.Array(Schema.Number),
  /** Which of `beats` opens a bar, counted from 0. Bars are counted both ways from it. */
  downbeat: Schema.optionalKey(Schema.Number),
  /** Beats in a bar. 4 unless given. */
  bar: Schema.optionalKey(Schema.Number),
  /** Bars in a phrase. 16 unless given. */
  phrase: Schema.optionalKey(Schema.Number),
});
type Grid = typeof GridSchema.Type;

const tierNames = ["Beat", "Bar", "Section", "Phrase"] as const;
type Tier = (typeof tierNames)[number];
const whole = (value: number) => Math.max(1, Math.round(value));
const remainder = (value: number, by: number) => ((value % by) + by) % by;

/**
 * A grid's beats sorted by what each opens: a phrase, a run of four bars, a bar, or
 * only itself. Each beat is in one tier, the highest it belongs to. `spaced` is how
 * many lines the track would hold at that tier's spacing, which is what decides whether
 * there is room to draw it.
 */
export const gridTiers = ({ beats, downbeat = 0, bar = 4, phrase = 16 }: Grid) => {
  const every = [1, bar, bar * 4, bar * phrase].map(whole);
  const ranks = beats.map((_, index) =>
    every.findLastIndex((step) => remainder(index - Math.round(downbeat), step) === 0),
  );
  return tierNames.map((tier, rank) => ({
    tier,
    spaced: Math.ceil(beats.length / every[rank]!),
    lines: beats.filter((_, index) => ranks[index] === rank),
  }));
};

// The grid is drawn 1000 wide and 100 tall, and stretched over the bar.
const gridWidth = 1000;
const across = (line: number) => Math.round(line * gridWidth * 100) / 100;
// A beat is a tick at each edge, so the waveform between them stays clear. Anything
// that opens a bar is a line from top to bottom.
const strokes: Readonly<Record<Tier, (x: number) => string>> = {
  Beat: (x) => `M${x} 0V12M${x} 88V100`,
  Bar: (x) => `M${x} 0V100`,
  Section: (x) => `M${x} 0V100`,
  Phrase: (x) => `M${x} 0V100`,
};
/** A tier's lines as one SVG path, 1000 wide and 100 tall. */
export const gridPath = (tier: Tier, lines: ReadonlyArray<number>) =>
  lines.map((line) => strokes[tier](across(line))).join("");
// A flag at the head of each phrase line, so a phrase is found at a glance.
const flagPath = (lines: ReadonlyArray<number>) =>
  lines.map((line) => `M${across(line)} 0V9`).join("");

// Lines closer together than this are a texture, not a grid.
const apart = 6;
/** The width a tier needs before it is drawn: room for each of its lines to stand apart. */
export const gridRoom = (spaced: number) => `${spaced * apart}px`;

// Marks. A place the DJ has kept in the track, a hot cue say, stands on the bar as it does
// on a deck's display: a hairline through the waveform in the colour of the pad that
// holds it, under a tab at the bar's top edge that finds it at a glance.
const MarkSchema = Schema.Struct({
  /** Where in the track, from 0 at its start to 1 at its end. */
  at: Schema.Number,
  /** Any CSS colour: the colour of the key or pad the place is kept on. */
  color: Schema.String,
});
type Mark = typeof MarkSchema.Type;
/**
 * The marks there is a place for, each held within the track. A mark at no place, which
 * a track of no length gives, is not drawn.
 */
export const placedMarks = (marks: ReadonlyArray<Mark>): ReadonlyArray<Mark> =>
  marks
    .filter(({ at }) => Number.isFinite(at))
    .map(({ at, color }) => ({ at: round(clamp(at)), color }));

// Places kept seconds apart stand closer on a narrow bar than their tabs are wide, and
// the tab of one would hide the next. So a mark whose neighbour before it is closer than
// a tab hangs its tab a step lower than that neighbour's, and a run of such marks comes
// down as a flight of steps, three steps deep and then from the top again.
//
// How close two marks stand depends on the bar's width, which only the page knows. Each
// mark is told how far back its neighbours are, and the page counts those that crowd it.
/** A mark looks this many neighbours back, so a flight this long and one more is told apart. */
export const markReach = 6;
// As far as no bar is wide: a neighbour that is not there never crowds.
const nowhere = 2;
/**
 * For each mark, in the order they stand along the track, how far back each neighbour
 * before it is that could crowd it: for the nearest, the gap to it; for each one further,
 * the widest gap on the way there, as a share of the track. A mark is in a flight with its
 * k-th neighbour back only when every gap between them is closer than a tab, which is
 * when that widest gap is.
 */
export const markNeighbours = (
  places: ReadonlyArray<number>,
): ReadonlyArray<ReadonlyArray<number>> =>
  places.map((_, index) => {
    // The gap behind each neighbour back, nearest first.
    const gaps = Array.from({ length: markReach }, (_, step) =>
      Bool.match(index - step - 1 >= 0, {
        onTrue: () => round(places[index - step]! - places[index - step - 1]!),
        onFalse: () => nowhere,
      }),
    );
    return gaps.map((_, step) => Math.max(...gaps.slice(0, step + 1)));
  });
/** The marks in the order they stand along the track, those at one place as they were given. */
export const marksInOrder = (marks: ReadonlyArray<Mark>): ReadonlyArray<Mark> =>
  placedMarks(marks)
    .map((mark, index) => ({ mark, index }))
    .toSorted((a, b) => a.mark.at - b.mark.at || a.index - b.index)
    .map(({ mark }) => mark);

// Where along the bar a pointer is. It may run past either end during a drag.
const fraction = (event: PointerEvent, node: HTMLElement) => {
  const box = node.getBoundingClientRect();
  return Match.value(box.width).pipe(
    Match.when(0, () => 0),
    Match.orElse((width) => (event.clientX - box.left) / width),
  );
};
// The bar's position on screen is only known to the element, so presses are read there.
/** Presses on `node`, with where along it the pointer is. */
export const seeks = (node: HTMLElement) => {
  let latest: number | undefined;
  return presses(node, (event) => fraction(event, node), {
    move(event) {
      latest = fraction(event, node);
    },
    take() {
      const value = latest;
      latest = undefined;
      return value;
    },
  });
};
export const Seek = Mount.makeStream("WaveformSeek", {}, seeks);

const nudges: Readonly<Record<string, number>> = {
  ArrowRight: 0.01,
  ArrowUp: 0.01,
  ArrowLeft: -0.01,
  ArrowDown: -0.01,
  PageUp: 0.1,
  PageDown: -0.1,
};

// The release needs no report: the last movement already said where.
const soughtBy = (press: Press<number, number>) =>
  Match.value(press).pipe(
    Match.tag("Up", () => Component.noop),
    Match.orElse(({ value }) => Message.Sought({ position: value })),
  );
const nudgedBy = (key: string) =>
  Option.getOrUndefined(
    Option.map(Option.fromUndefinedOr(nudges[key]), (by) => Message.Nudged({ by })),
  );
const keyed = (key: string) =>
  Match.value(key).pipe(
    Match.when("Home", () => Message.Sought({ position: 0 })),
    Match.when("End", () => Message.Sought({ position: 1 })),
    Match.orElse(() => nudgedBy(key)),
  );

const progress = Var.number("waveform-progress");
const filling = When.data("fill");
const room = Var.string("waveform-grid-room", { fallback: "0px" });
const phraseInk = `color-mix(in srgb, ${tokens.accent} 40%, #ffffff)`;
const markAt = Var.number("waveform-mark-at");
const markInk = Var.string("waveform-mark-ink", { fallback: "#ffffff" });
// The tab is this wide, and the mark stays this far inside the bar, so a place kept at
// the very start or end of a track still shows its whole tab.
const markTab = 7;
// How far back each neighbour is, and the step a tab comes down for each that crowds it.
const markBack = Array.from({ length: markReach }, (_, index) =>
  Var.number(`waveform-mark-back-${index + 1}`),
);
const markStep = 4;
const markFlight = 3;
// A step for each neighbour back that is in this mark's flight: one whose widest gap on
// the way is narrower than a tab. Past the flight's depth the tabs start from the top.
const markDrop = `mod(calc(${markBack
  .map((back) => `clamp(0px, calc((${markTab}px - ${back} * 100cqi) * 9999), ${markStep}px)`)
  .join(" + ")}), ${markStep * markFlight}px)`;
const layer = Style.make({
  position: "absolute",
  inset: "0",
  width: "100%",
  height: "100%",
  pointerEvents: "none",
});
const styles = {
  // The bar sits in the same recess as every other gauge.
  root: recess.pipe(
    Style.merge(
      Style.make({
        position: "relative",
        display: "block",
        // The grid asks how wide the bar is, to know which of its lines there is room for.
        containerType: "inline-size",
        width: "100%",
        height: "64px",
        overflow: "hidden",
        touchAction: "none",
        userSelect: "none",
        cursor: "pointer",
        outline: "none",
      }),
    ),
    Style.when(When.focusVisible, { outline: `2px solid ${tokens.accent}`, outlineOffset: "3px" }),
    // Filling, the bar is as tall as its container lets it be, and never shorter than a key.
    Style.when(filling, { height: "100%", minHeight: "24px" }),
    // In forced colours the bar is the page's own ground, ruled off by a line in its text.
    Style.when(forced, { background: "Canvas", border: "1px solid CanvasText", boxShadow: "none" }),
    Style.when(forcedFocus, { outline: "2px solid Highlight" }),
  ),
  // What is still to come, dim. SVG paint keeps its colours in forced colours, so the
  // shape names its own: what is to come in the text colour, at full strength to be read.
  ahead: layer.pipe(
    Style.merge(Style.make({ fill: tokens.accent, opacity: "0.32" })),
    Style.when(forced, { fill: "CanvasText", opacity: "1" }),
  ),
  // What has been played, lit, and cut off at the playhead.
  played: layer.pipe(
    Style.merge(
      Style.make({
        fill: tokens.accent,
        clipPath: `inset(0 calc((1 - ${progress}) * 100%) 0 0)`,
        filter: `drop-shadow(0 0 3px color-mix(in srgb, ${tokens.accent} 60%, transparent))`,
      }),
    ),
    // What has played is what is in hand: the system's highlight, with no glow.
    Style.when(forced, { fill: "Highlight", filter: "none" }),
  ),
  // One tier of the grid. It is as tall as the bar where the bar is wider than the room
  // the tier needs, and has no height at all where it is narrower.
  grid: Style.make({
    position: "absolute",
    top: "0",
    left: "0",
    width: "100%",
    height: `clamp(0px, calc((100cqw - ${room}) * 9999), 100%)`,
    overflow: "hidden",
    pointerEvents: "none",
    fill: "none",
    strokeWidth: "1px",
    stroke: "#ffffff",
  }).pipe(Style.when(forced, { stroke: "CanvasText", strokeOpacity: "1" })),
  flag: Style.make({ strokeWidth: "3px", strokeOpacity: "1" }),
  // A kept place: a hairline the height of the bar, dimmer than its tab so the waveform
  // reads through it. It lies under the playhead, which passes over it.
  mark: Style.make({
    position: "absolute",
    top: "0",
    bottom: "0",
    left: `clamp(${markTab / 2}px, calc(${markAt} * 100%), calc(100% - ${markTab / 2}px))`,
    width: "1px",
    marginLeft: "-0.5px",
    background: `color-mix(in srgb, ${markInk} 62%, transparent)`,
    pointerEvents: "none",
    // System colours alone, so the browser keeps them: the text colour, as the grid is.
  }).pipe(Style.when(forced, { background: "CanvasText" })),
  // Its tab, hung from the bar's top edge and cut to a point at the line.
  tab: Style.make({
    position: "absolute",
    top: markDrop,
    left: `${0.5 - markTab / 2}px`,
    width: `${markTab}px`,
    height: "6px",
    background: markInk,
    clipPath: "polygon(0 0, 100% 0, 100% 45%, 50% 100%, 0 45%)",
    filter: "drop-shadow(0 1px 1px rgb(0 0 0 / 0.7))",
  }).pipe(Style.when(forced, { background: "CanvasText", filter: "none" })),
  playhead: Style.make({
    position: "absolute",
    top: "0",
    bottom: "0",
    left: `calc(${progress} * 100%)`,
    width: "2px",
    marginLeft: "-1px",
    background: "#ffffff",
    boxShadow: "0 0 6px rgb(255 255 255 / 0.9)",
    pointerEvents: "none",
    // The browser drops its glow and grounds it in Canvas: a line in the text colour with a
    // ground-coloured edge, seen over the played part and the part to come alike.
  }).pipe(Style.when(forced, { background: "CanvasText", outline: "1px solid Canvas" })),
};
const tierStyles: Readonly<Record<Tier, Style.Style>> = {
  Beat: Style.make({ strokeOpacity: "0.42" }),
  Bar: Style.make({ strokeOpacity: "0.16" }),
  Section: Style.make({ strokeOpacity: "0.34" }),
  Phrase: Style.make({ stroke: phraseInk, strokeOpacity: "0.8" }),
};
const flagged: Readonly<Record<Tier, (lines: ReadonlyArray<number>) => ReadonlyArray<string>>> = {
  Beat: () => [],
  Bar: () => [],
  Section: () => [],
  Phrase: (lines) => [flagPath(lines)],
};
const height = 100;

export const Waveform = Html.component({
  name: "Waveform",
  props: Schema.Struct({
    label: Schema.String,
    /** Where the track is, in words, e.g. "0:30 of 2:00". */
    valueText: Schema.String,
    /** The lowest and highest sample of each column, as `envelope` returns them. */
    low: Schema.Array(Schema.Number),
    high: Schema.Array(Schema.Number),
    /** How much of the track has played, from 0 to 1. */
    progress: Schema.Number,
    /**
     * The track's beats, drawn over it as bars and phrases. Leave it out for no grid.
     * Lines that would crowd are left undrawn, so it suits any width and any length.
     */
    grid: Schema.optionalKey(GridSchema),
    /**
     * Whether the bar takes the height its container gives it, down to 24px, rather than
     * its own 64px. A panel with little room lets its waveform give way first.
     */
    fill: Schema.optionalKey(Schema.Boolean),
    /**
     * Places kept in the track, hot cues say, each drawn as a line under a tab in its
     * own colour. They are for the eye: pressing one seeks there, as pressing the bar does.
     */
    marks: Schema.optionalKey(Schema.Array(MarkSchema)),
  }),
  message: Message,
  events: WaveformEvent,
  model: Schema.Null,
}).make({
  init: () => null,
  update: {
    Sought: ($, { position }) => $.emit(WaveformEvent.Sought({ position: clamp(position) })),
    // Rounded, so a run of key steps does not gather stray digits.
    Nudged: ($, { by }) =>
      $.emit(WaveformEvent.Sought({ position: round(clamp($.props.progress + by)) })),
  },
  view: (h) => {
    const { low, high } = h.props;
    const at = clamp(h.props.progress);
    const path = waveformPath(low, high, height);
    const drawing = (style: Style.Style) =>
      h.svg
        .attrs({
          viewBox: `0 0 ${Math.max(1, high.length)} ${height}`,
          preserveAspectRatio: "none",
          "aria-hidden": "true",
        })
        .pipe(css(style))
        .children(h.path.attr("d", path));
    // Each tier that has a line of its own, finest first, so the phrases lie on top.
    const stroke = (d: string) => h.path.attrs({ d, "vector-effect": "non-scaling-stroke" });
    const tiers = Option.fromUndefinedOr(h.props.grid).pipe(
      Option.map(gridTiers),
      Option.getOrElse((): ReturnType<typeof gridTiers> => []),
      Arr.filter((tier) => tier.lines.length > 0),
    );
    const grid = tiers.map(({ tier, spaced, lines }) =>
      h.svg
        .attrs({
          viewBox: `0 0 ${gridWidth} ${height}`,
          preserveAspectRatio: "none",
          "aria-hidden": "true",
          "data-part": "grid",
          "data-tier": tier,
        })
        .pipe(css(styles.grid, tierStyles[tier], Var.bind(room, gridRoom(spaced))))
        .children(
          stroke(gridPath(tier, lines)),
          ...flagged[tier](lines).map((d) => stroke(d).pipe(css(styles.flag))),
        ),
    );
    const kept = marksInOrder(h.props.marks ?? []);
    const neighbours = markNeighbours(kept.map(({ at: place }) => place));
    const marks = kept.map(({ at: place, color }, index) =>
      h.div
        .attrs({ "data-part": "mark", "aria-hidden": "true" })
        .pipe(
          css(
            styles.mark,
            Var.bind(markAt, place),
            Var.bind(markInk, color),
            ...markBack.map((back, step) => Var.bind(back, neighbours[index]![step]!)),
          ),
        )
        .children(h.div.pipe(css(styles.tab))),
    );
    return h.div
      .attrs({
        role: "slider",
        "data-grid": present(tiers.length > 0),
        "data-fill": present(h.props.fill === true),
        tabindex: "0",
        "aria-label": h.props.label,
        "aria-orientation": "horizontal",
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-valuenow": String(Math.round(at * 100)),
        "aria-valuetext": h.props.valueText,
      })
      .pipe(css(styles.root, Var.bind(progress, round(at))))
      .onMount(Seek().pipe(Mount.map(soughtBy)))
      .on("keydown", ({ key }) => keyed(key), { preventDefault: true })
      .children(
        drawing(styles.ahead),
        drawing(styles.played),
        ...grid,
        ...marks,
        h.div.pipe(css(styles.playhead)),
      );
  },
});
