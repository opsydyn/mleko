import type { PlatterCommand } from "./platter-protocol";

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

// How long the motor takes to bring the record most of the way to speed or to rest.
const spinSeconds = 0.06;
// How quickly the record closes on the hand. Short enough to feel attached to it.
const followSeconds = 0.02;
const maxRate = 16;
const still = 1e-4;
// Below a tenth of a percent of playing speed, the motor can line the needle up
// with a source sample. Limit each correction to the same fraction of a sample.
const lockTolerance = 1 / 1024;

/** Fills an audio-thread block in place so playback needs no per-sample allocations. */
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
    } else if (platter.motor === 1 && Math.abs(1 - rate) <= lockTolerance) {
      // A fractional position at 1× would blend adjacent samples indefinitely.
      // Ease onto the sample grid so the transition is continuous after a scratch or seek.
      const offset = Math.round(position) - position;
      rate = 1 + Math.min(lockTolerance, Math.max(-lockTolerance, offset));
    } else {
      rate += (platter.motor - rate) * motorPull;
    }
    if (Math.abs(rate) < still && (platter.following || platter.motor === 0)) rate = 0;
    position += rate;
    if (position <= 0) {
      position = 0;
      if (rate < 0) rate = 0;
      // Give the hand a reachable target so releasing it returns control to the motor.
      if (platter.target < 0) platter.target = 0;
    } else if (position > last) {
      position = last;
      if (rate > 0) {
        rate = 0;
        // Only the motor running off the end finishes the track; a hand can pull back.
        if (platter.following) platter.target = last;
        else platter.ended = true;
      }
    }
    if (rate === 0) {
      // A stopped record is silent, not a held sample.
      outLeft[index] = 0;
      outRight[index] = 0;
      continue;
    }
    const whole = Math.floor(position);
    if (position === whole) {
      outLeft[index] = left[whole]!;
      outRight[index] = right[whole]!;
      continue;
    }
    const next = Math.min(whole + 1, last);
    const mix = position - whole;
    outLeft[index] = left[whole]! + (left[next]! - left[whole]!) * mix;
    outRight[index] = right[whole]! + (right[next]! - right[whole]!) * mix;
  }
  platter.position = position;
  platter.rate = rate;
}

type MotionCommand = Exclude<PlatterCommand, { _tag: "Load" | "Dispose" }>;

/** Apply one control message between render quanta. Only render mutates the current platter. */
export function step(platter: Platter, command: MotionCommand, sampleRate: number): Platter {
  switch (command._tag) {
    case "Motor":
      return { ...platter, motor: command.on ? 1 : 0, ended: command.on ? false : platter.ended };
    case "Grab":
      return { ...platter, held: true, following: true, target: platter.position };
    case "Release":
      return { ...platter, held: false };
    case "Move": {
      const from = platter.following ? platter.target : platter.position;
      return { ...platter, following: true, target: from + command.seconds * sampleRate };
    }
    case "Seek": {
      const position = command.seconds * sampleRate;
      return {
        ...platter,
        position,
        target: position,
        following: platter.held,
        ended: false,
        // A stopped record put down somewhere stays there, even mid spin-down.
        rate: platter.motor === 0 ? 0 : platter.rate,
      };
    }
  }
}
