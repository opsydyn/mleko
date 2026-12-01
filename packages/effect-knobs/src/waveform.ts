import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { linear } from "@opsydyn/foldkit-viz/math/scale";
import { area } from "@opsydyn/foldkit-viz/shape/area";
import { Style, Var, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Schema } from "effect";

import { round } from "./control";
import { clamp } from "./motion";
import { presses } from "./press";
import { tokens } from "./skin";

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

/**
 * Reduces `samples` to `columns` pairs of lowest and highest value. Keeping both ends of
 * every column, rather than an average, is what keeps a single loud hit visible.
 */
export function envelope(samples: ArrayLike<number>, columns: number) {
  const low = Array.from({ length: columns }, () => 0);
  const high = Array.from({ length: columns }, () => 0);
  const count = samples.length;
  if (count === 0) return { low, high };
  for (let column = 0; column < columns; column++) {
    const from = Math.floor((column * count) / columns);
    // A column narrower than one sample still reads the sample it falls on.
    const to = Math.max(from + 1, Math.floor(((column + 1) * count) / columns));
    let least = Infinity;
    let most = -Infinity;
    for (let index = from; index < to && index < count; index++) {
      const value = samples[index]!;
      if (value < least) least = value;
      if (value > most) most = value;
    }
    low[column] = Number.isFinite(least) ? least : 0;
    high[column] = Number.isFinite(most) ? most : 0;
  }
  return { low, high };
}

/** The envelope as one closed SVG path, a unit wide per column and `height` tall. */
export function waveformPath(
  low: ReadonlyArray<number>,
  high: ReadonlyArray<number>,
  height: number,
) {
  if (high.length === 0) return "";
  // Full scale stops a little short of the edges, so peaks are not clipped by the frame.
  const y = linear({ domain: [-1, 1], range: [height * 0.97, height * 0.03], clamp: true });
  // Each column is drawn across its full width, so a single column is still a bar.
  const edges = (values: ReadonlyArray<number>) =>
    values.flatMap((value, column): Array<readonly [number, number]> => [
      [column, y(value)],
      [column + 1, y(value)],
    ]);
  return area(edges(high), edges(low), { digits: 2 }) ?? "";
}

// Where along the bar a pointer is. It may run past either end during a drag.
const fraction = (event: PointerEvent, node: HTMLElement) => {
  const box = node.getBoundingClientRect();
  return box.width === 0 ? 0 : (event.clientX - box.left) / box.width;
};
// The bar's position on screen is only known to the element, so presses are read there.
export const Seek = Mount.makeStream("WaveformSeek", {}, (node: HTMLElement) => {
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
});

const nudges: Readonly<Record<string, number>> = {
  ArrowRight: 0.01,
  ArrowUp: 0.01,
  ArrowLeft: -0.01,
  ArrowDown: -0.01,
  PageUp: 0.1,
  PageDown: -0.1,
};

const progress = Var.number("waveform-progress");
const layer = Style.make({
  position: "absolute",
  inset: "0",
  width: "100%",
  height: "100%",
  pointerEvents: "none",
});
const styles = {
  root: Style.make({
    position: "relative",
    display: "block",
    width: "100%",
    height: "64px",
    borderRadius: "8px",
    overflow: "hidden",
    // The same dark glass as the other displays.
    background: "linear-gradient(180deg, #0b1211, #050908)",
    boxShadow:
      "inset 0 1px 4px rgb(0 0 0 / 0.9), inset 0 0 0 1px rgb(255 255 255 / 0.04), 0 0.5px 0 rgb(255 255 255 / 0.12)",
    touchAction: "none",
    userSelect: "none",
    cursor: "pointer",
    outline: "none",
  }).pipe(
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
      .onMount(
        Seek().pipe(
          Mount.map((press) =>
            // The release needs no report: the last movement already said where.
            press._tag === "Up" ? Component.noop : Message.Sought({ position: press.value }),
          ),
        ),
      )
      .on(
        "keydown",
        ({ key }) => {
          const by = nudges[key];
          if (by !== undefined) return Message.Nudged({ by });
          if (key === "Home") return Message.Sought({ position: 0 });
          if (key === "End") return Message.Sought({ position: 1 });
          return undefined;
        },
        { preventDefault: true },
      )
      .children(drawing(styles.ahead), drawing(styles.played), h.div.pipe(css(styles.playhead)));
  },
});
