// A record on a platter: where the needle is in the decoded buffer and how fast it
// is moving. A motor pulls it toward playing speed or rest; a hand on the record
// overrides the motor and drags it to wherever the hand has gone, in either direction.
export interface Platter {
  /** The needle's place in the buffer, in samples. */
  position: number;
  /** Samples of buffer per sample of output. Negative is backwards. */
  rate: number;
  /** 1 while playing, 0 while stopped. */
  motor: number;
  held: boolean;
  /** Where the hand has put the record, while `following`. */
  target: number;
  following: boolean;
  /** Set once the motor has carried the needle to the end of the buffer. */
  ended: boolean;
}

export const createPlatter = (): Platter => ({
  position: 0,
  rate: 0,
  motor: 0,
  held: false,
  target: 0,
  following: false,
  ended: false,
});

/** A hand lands on the record and stops it where it is. */
export function grab(platter: Platter) {
  platter.held = true;
  platter.following = true;
  platter.target = platter.position;
}
/** Moves the record to `target`. Without a hand on it, it lets go on arrival. */
export function moveHand(platter: Platter, target: number) {
  platter.following = true;
  platter.target = target;
}
/** The hand lifts; the record finishes any movement and the motor takes over. */
export function release(platter: Platter) {
  platter.held = false;
}
/** Puts the needle down at `position` at once, as a cue jump does. */
export function seek(platter: Platter, position: number) {
  platter.position = position;
  platter.following = platter.held;
  platter.target = position;
  platter.ended = false;
  // A stopped record put down somewhere stays exactly there, even mid spin-down.
  if (platter.motor === 0) platter.rate = 0;
}

// How long the motor takes to bring the record most of the way to speed or to rest.
const spinSeconds = 0.06;
// How quickly the record closes on the hand. Short enough to feel attached to it.
const followSeconds = 0.02;
const maxRate = 16;
const still = 1e-4;

/** Renders one block from the buffer into `outLeft` and `outRight`, moving the platter on. */
export function render(
  platter: Platter,
  left: Float32Array,
  right: Float32Array,
  outLeft: Float32Array,
  outRight: Float32Array,
  sampleRate: number,
) {
  const last = left.length - 1;
  const motorPull = 1 - Math.exp(-1 / (spinSeconds * sampleRate));
  const followSamples = followSeconds * sampleRate;
  let { position, rate } = platter;
  for (let index = 0; index < outLeft.length; index++) {
    if (platter.following) {
      const distance = platter.target - position;
      rate = Math.min(maxRate, Math.max(-maxRate, distance / followSamples));
      if (!platter.held && Math.abs(distance) < 0.5) platter.following = false;
    } else {
      rate += (platter.motor - rate) * motorPull;
    }
    if (Math.abs(rate) < still && (platter.following || platter.motor === 0)) rate = 0;
    position += rate;
    if (position <= 0) {
      position = 0;
      if (rate < 0) rate = 0;
    } else if (position >= last) {
      position = last;
      if (rate > 0) {
        rate = 0;
        // Only the motor running off the end finishes the track; a hand can pull back.
        if (!platter.following) platter.ended = true;
      }
    }
    if (rate === 0) {
      // A stopped record is silent, not a held sample.
      outLeft[index] = 0;
      outRight[index] = 0;
      continue;
    }
    const whole = Math.floor(position);
    const next = Math.min(whole + 1, last);
    const mix = position - whole;
    outLeft[index] = left[whole]! + (left[next]! - left[whole]!) * mix;
    outRight[index] = right[whole]! + (right[next]! - right[whole]!) * mix;
  }
  platter.position = position;
  platter.rate = rate;
}

/** What the page tells the platter to do. Times are in seconds. */
export type PlatterCommand =
  | { readonly type: "load"; readonly left: Float32Array; readonly right: Float32Array }
  | { readonly type: "motor"; readonly on: boolean }
  | { readonly type: "grab" }
  | { readonly type: "release" }
  // The hand moves the record by this much from wherever it has already put it.
  | { readonly type: "move"; readonly seconds: number }
  // A jump, numbered so reports from before it can be told apart from those after.
  | { readonly type: "seek"; readonly seconds: number; readonly jump: number };

export interface PlatterReport {
  readonly seconds: number;
  readonly ended: boolean;
  /** The number of the last jump the platter had made when it reported. */
  readonly jump: number;
}

/** Applies a command other than `load`, which is the processor's own business. */
export function apply(platter: Platter, command: PlatterCommand, sampleRate: number) {
  switch (command.type) {
    case "motor":
      platter.motor = command.on ? 1 : 0;
      if (command.on) platter.ended = false;
      break;
    case "grab":
      grab(platter);
      break;
    case "release":
      release(platter);
      break;
    case "move":
      moveHand(
        platter,
        (platter.following ? platter.target : platter.position) + command.seconds * sampleRate,
      );
      break;
    case "seek":
      seek(platter, command.seconds * sampleRate);
      break;
    case "load":
      break;
  }
}
