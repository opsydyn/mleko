import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { linear } from "@opsydyn/foldkit-viz/math/scale";
import { area } from "@opsydyn/foldkit-viz/shape/area";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match, Option, Schema } from "effect";

import { round } from "./control.ts";
import { clamp } from "./motion.ts";
import { presses, type Press } from "./press.ts";
import { tokens } from "./skin.ts";
import { recess } from "./surface.ts";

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
  ),
  // What is still to come, dim.
  ahead: layer.pipe(Style.merge(Style.make({ fill: tokens.accent, opacity: "0.32" }))),
  // What has been played, lit, and cut off at the playhead.
  played: layer.pipe(
    Style.merge(
      Style.make({
        fill: tokens.accent,
        clipPath: `inset(0 calc((1 - ${progress}) * 100%) 0 0)`,
        filter: `drop-shadow(0 0 3px color-mix(in srgb, ${tokens.accent} 60%, transparent))`,
      }),
    ),
  ),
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
  }),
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
    return h.div
      .attrs({
        role: "slider",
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
      .children(drawing(styles.ahead), drawing(styles.played), h.div.pipe(css(styles.playhead)));
  },
});
