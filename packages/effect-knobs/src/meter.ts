import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match } from "effect";

import type { Orientation } from "./control.ts";
import { given, present } from "./decide.ts";
import { forced } from "./skin.ts";
import { recess } from "./surface.ts";

// A level meter: a ladder of lamps that climbs with the signal, green through amber to
// red. It only displays. The level is an amplitude, where 1 is full scale.

// The scale runs this far below full scale; anything quieter lights nothing.
const floorDb = -48;
const decibels = (amplitude: number) => 20 * Math.log10(amplitude);

/** Where `amplitude` falls on the meter, from 0 at the bottom of the scale to 1 at full scale. */
export const meterTravel = (amplitude: number): number =>
  // Not a number is not above zero either, so it reads as silence.
  Bool.match(amplitude > 0, {
    onTrue: () => Math.min(1, Math.max(0, 1 - decibels(amplitude) / floorDb)),
    onFalse: () => 0,
  });

/** How many of `count` segments a meter at `travel` lights. Any signal on the scale lights one. */
export const litSegments = (travel: number, count: number) =>
  Bool.match(travel <= 0, {
    onTrue: () => 0,
    onFalse: () => Math.min(count, Math.max(1, Math.round(travel * count))),
  });

/** The level in words, for assistive technology. */
export const meterText = (amplitude: number) =>
  Bool.match(meterTravel(amplitude) === 0, {
    onTrue: () => "silent",
    onFalse: () => `${decibels(Math.min(1, amplitude)).toFixed(1)} dB`,
  });

// How long a reading takes to fall to about a third once the signal has gone.
const fallMs = 300;

/**
 * The level to show after `deltaMs`, given what was shown and what is measured now. A
 * meter jumps up to a louder signal and sinks back from it, so a short hit can be seen.
 */
export function meterFall(shown: number, measured: number, deltaMs: number) {
  const sunk = shown * Math.exp(-Math.max(0, deltaMs) / fallMs);
  const level = Math.max(measured, sunk);
  return Bool.match(level < 1e-3, { onTrue: () => 0, onFalse: () => level });
}

export interface Peak {
  readonly level: number;
  /** Milliseconds since the peak was set. */
  readonly age: number;
}
const holdMs = 600;
// Once released, a held peak loses this share of its excess every second.
const release = 0.985;

/**
 * The peak to show after `deltaMs` at `level`. A new high takes over at once; otherwise
 * the old one is held for a moment and then falls toward the level.
 */
export function holdPeak(peak: Peak, level: number, deltaMs: number): Peak {
  const age = peak.age + Math.max(0, deltaMs);
  const falling = (): Peak => {
    const fallen =
      level + (peak.level - level) * Math.pow(1 - release, Math.max(0, deltaMs) / 1000);
    return {
      level: Bool.match(fallen - level < 1e-4, { onTrue: () => level, onFalse: () => fallen }),
      age,
    };
  };
  const held = (): Peak =>
    Bool.match(age < holdMs, {
      onTrue: (): Peak => ({ level: peak.level, age }),
      onFalse: falling,
    });
  return Bool.match(level >= peak.level, {
    onTrue: (): Peak => ({ level, age: 0 }),
    onFalse: held,
  });
}

const lit = When.data("lit");
const peaked = When.data("peak");
// The ladder sits in the same recess as every other gauge, with tighter corners.
const ladder = recess.pipe(
  Style.merge(Style.make({ display: "flex", gap: "2px", padding: "3px", borderRadius: "4px" })),
  Style.when(forced, { background: "Canvas", border: "1px solid CanvasText", boxShadow: "none" }),
);
const directions = {
  // The first segment is the quietest: at the bottom, or on the left.
  Vertical: Style.make({ flexDirection: "column-reverse", width: "100%", height: "100%" }),
  Horizontal: Style.make({ flexDirection: "row", width: "100%", height: "100%" }),
};
const segment = Style.make({
  flex: "1 1 0",
  minWidth: "2px",
  minHeight: "2px",
  borderRadius: "1px",
});
// Each zone shows a trace of its colour unlit, and glows when lit.
const zone = (color: string) =>
  segment.pipe(
    Style.merge(Style.make({ background: `color-mix(in srgb, ${color} 16%, #0c0c0d)` })),
    Style.when(lit, { background: color, boxShadow: `0 0 5px ${color}` }),
    // The held peak is a single bright segment above the level.
    Style.when(peaked, { background: color, boxShadow: `0 0 4px ${color}`, opacity: "0.85" }),
    // In forced colours the browser grounds every lamp in Canvas and drops its glow, so
    // the ladder is drawn in the system's colours: each lamp an outline, filled in the
    // text colour when lit, and the held peak in the highlight. The zones' colours go.
    Style.when(forced, {
      boxSizing: "border-box",
      background: "Canvas",
      border: "1px solid CanvasText",
      boxShadow: "none",
    }),
    Style.when(When.all(forced, lit), { background: "CanvasText", boxShadow: "none" }),
    Style.when(When.all(forced, peaked), {
      background: "Highlight",
      borderColor: "Highlight",
      boxShadow: "none",
      opacity: "1",
    }),
  );
// In forced colours the zones keep their warning by their edges, as their colours go. A
// lamp is about 6px wide, so each mark is a pixel or two: amber's edge is twice green's,
// and lit, a ring of the ground inside it sets it apart from a filled green lamp; red is
// amber's lamp with a line round it in the gap, which joins up round the whole red zone.
const warmEdge = Style.make({}).pipe(
  Style.when(forced, { border: "2px solid CanvasText" }),
  Style.when(When.all(forced, lit), { outline: "1px solid Canvas", outlineOffset: "-2px" }),
);
const hotEdge = warmEdge.pipe(
  Style.when(forced, { position: "relative" }),
  Style.when(When.all(forced, When.after), {
    content: '""',
    position: "absolute",
    inset: "-4px",
    border: "1px solid CanvasText",
    pointerEvents: "none",
  }),
);
const zones = {
  safe: zone("#39e06a"),
  warm: zone("#ffc53d").pipe(Style.merge(warmEdge)),
  hot: zone("#ff4d4d").pipe(Style.merge(hotEdge)),
};
// The top sixth is red and the third below it amber, as on most mixers.
const zoneOf = (index: number, count: number) =>
  Match.value({
    hot: index >= count - Math.max(1, Math.round(count / 6)),
    warm: index >= count - Math.max(2, Math.round(count / 2.4)),
  }).pipe(
    Match.when({ hot: true }, () => zones.hot),
    Match.when({ warm: true }, () => zones.warm),
    Match.orElse(() => zones.safe),
  );

/**
 * A level meter. `level` and `peak` are amplitudes, where 1 is full scale; the scale is
 * in decibels, so each segment is the same step in loudness.
 */
export const Meter = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly level: number;
    /** A held peak to mark above the level, as `holdPeak` keeps one. */
    readonly peak?: number | undefined;
    readonly segments: number;
    readonly orientation: Orientation;
  },
) => {
  const travel = meterTravel(options.level);
  const count = Math.max(1, Math.round(options.segments));
  const lights = litSegments(travel, count);
  const marked = given(options.peak, (peak) => litSegments(meterTravel(peak), count)) ?? 0;
  return h.div
    .attrs({
      role: "meter",
      "aria-label": options.label,
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(Math.round(travel * 100)),
      "aria-valuetext": meterText(options.level),
    })
    .pipe(css(ladder, directions[options.orientation]))
    .children(
      Array.from({ length: count }, (_, index) =>
        h.span
          .key(`${index}`)
          .attr("data-lit", present(index < lights))
          // Only shown where the level has not already lit the segment.
          .attr("data-peak", present(index === marked - 1 && index >= lights))
          .pipe(css(zoneOf(index, count))),
      ),
    );
};
