// A channel's colour: what its filter knob adds as it turns away from centre. The filter
// sweeps as it always has; the chosen effect comes in with it, all of it by half a turn.
import { filterSetting } from "./local-track";

export const colours = ["Filter", "Echo", "Gate"] as const;
export type Colour = (typeof colours)[number];

// How far the knob turns before its effect is all the way in. The filter goes on sweeping.
const fullAt = 0.5;

/** What the knob does at `value`, -1 to 1: its filter, and how much of each effect is in. */
export function colourSetting(colour: Colour, value: number) {
  const turned = Math.max(-1, Math.min(1, value));
  const amount = Math.min(1, Math.abs(turned) / fullAt);
  return {
    filter: filterSetting(turned),
    echo: colour === "Echo" ? amount : 0,
    gate: colour === "Gate" ? amount : 0,
  };
}

/** The echo comes this far behind, in beats, and each repeat is this much of the last. */
const echoBeats = 0.75;
export const echoFeedback = 0.6;
/** The first repeat's level, against the sound sent into the echo. */
export const echoReturn = 0.7;
/** Each repeat loses its top above this, so the tail darkens as it fades. */
export const echoDamping = 3500;
/** The longest echo the delay line holds, in seconds, and the shortest it is given. */
const echoLongest = 1.5;
const echoShortest = 0.05;

/** The echo's delay for a beat of `beatSeconds`, within what the delay line holds. */
export function echoDelay(beatSeconds: number) {
  return Math.max(echoShortest, Math.min(echoLongest, echoBeats * beatSeconds));
}

/** The gate opens this many times a beat: sixteenths. */
export const gatePulses = 4;
// Each pulse is open for its first half. Each edge takes this share of a pulse, about
// 7 ms at 128 BPM: quick enough to chop, slow enough not to click.
const openFor = 0.5;
const edge = 0.06;

/** How open the gate is at `phase` of a pulse: 1 open, 0 shut. */
export function gateLevel(phase: number) {
  const at = phase - Math.floor(phase);
  if (at < openFor) return 1;
  if (at < openFor + edge) return 1 - (at - openFor) / edge;
  if (at < 1 - edge) return 0;
  return (at - (1 - edge)) / edge;
}

/**
 * A wave shaper's curve that turns a beat's phase into how open the gate is. A shaper
 * reads its curve from input -1 to 1; the phase, 0 up to 1, uses the upper half. Below 0
 * never arrives, and reads as open.
 */
export function gateCurve() {
  const half = gatePulses * 256;
  return Float32Array.from({ length: 2 * half + 1 }, (_, i) =>
    i < half ? 1 : gateLevel(((i - half) / half) * gatePulses),
  );
}
