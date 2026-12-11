import type { Html } from "effect/ui/html";
import { Style, When } from "@pleat/core";
import { css } from "@pleat/ui";
import { Boolean as Bool, Match } from "effect";

import type { Orientation } from "./control.ts";
import { given, present } from "./decide.ts";
import { Lamp, lampPaint, type LampColour } from "./lamp.ts";
import { forced } from "./skin.ts";
import { recess } from "./bezel.ts";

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

/** A meter's over lamp: whether it is lit, and the milliseconds since the signal was last over. */
export interface Over {
  readonly lit: boolean;
  readonly age: number;
}
/** An over lamp that is out. */
export const notOver: Over = { lit: false, age: 0 };
/** How long an over lamp stays lit after the last sample at full scale, in milliseconds. */
export const overHoldMs = 1500;

/**
 * The over lamp after `deltaMs`, with `measured` the loudest sample since as an amplitude.
 * A sample at full scale or beyond lights it, however short, and it stays lit for the hold
 * time after the last one: a clip too brief to see on the ladder is still seen.
 */
export function holdOver(over: Over, measured: number, deltaMs: number): Over {
  const age = over.age + Math.max(0, deltaMs);
  const kept = (): Over =>
    Bool.match(over.lit && age < overHoldMs, {
      onTrue: (): Over => ({ lit: true, age }),
      onFalse: () => notOver,
    });
  return Bool.match(measured >= 1, { onTrue: (): Over => ({ lit: true, age: 0 }), onFalse: kept });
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
// Each segment is a square lamp, stretched to share the ladder with the rest.
const segment = Style.make({
  flex: "1 1 0",
  width: "auto",
  height: "auto",
  minWidth: "2px",
  minHeight: "2px",
});
// The held peak is a single bright segment above the level, a little dimmer than lit; in
// forced colours it is drawn in the highlight.
const peakOf = (colour: LampColour) =>
  segment.pipe(
    Style.when(peaked, {
      background: lampPaint(colour),
      boxShadow: `0 0 4px ${lampPaint(colour)}`,
      opacity: "0.85",
    }),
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
  safe: { colour: "Green", style: peakOf("Green") },
  warm: { colour: "Amber", style: peakOf("Amber").pipe(Style.merge(warmEdge)) },
  hot: { colour: "Red", style: peakOf("Red").pipe(Style.merge(hotEdge)) },
} as const;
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
    /** Whether the signal has just been over full scale, as `holdOver` keeps it: the top lamp stays lit. */
    readonly over?: boolean | undefined;
    readonly segments: number;
    readonly orientation: Orientation;
  },
) => {
  const travel = meterTravel(options.level);
  const count = Math.max(1, Math.round(options.segments));
  const lights = litSegments(travel, count);
  const marked = given(options.peak, (peak) => litSegments(meterTravel(peak), count)) ?? 0;
  const over = options.over === true;
  // The top lamp is the over lamp: lit by the level reaching it, or held lit after.
  const latched = (index: number) => over && index === count - 1;
  return h.div
    .attrs({
      role: "meter",
      "aria-label": options.label,
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(Math.round(travel * 100)),
      "aria-valuetext": `${meterText(options.level)}${Bool.match(over, { onTrue: () => ", over", onFalse: () => "" })}`,
    })
    .attr("data-over", present(over))
    .pipe(css(ladder, directions[options.orientation]))
    .children(
      Array.from({ length: count }, (_, index) =>
        Lamp(h, {
          kind: "Segment",
          colour: zoneOf(index, count).colour,
          level: Bool.match(index < lights || latched(index), {
            onTrue: () => 1,
            onFalse: () => 0,
          }),
        })
          .key(`${index}`)
          .attr("data-over-lamp", present(latched(index)))
          // Only shown where nothing has already lit the segment.
          .attr("data-peak", present(index === marked - 1 && index >= lights && !latched(index)))
          .pipe(css(zoneOf(index, count).style)),
      ),
    );
};
