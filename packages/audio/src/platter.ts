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
  tempo: number;
  bend: number;
  firstFrame: boolean;
  held: boolean;
  /** Where the hand has put the record, while `following`. */
  target: number;
  following: boolean;
  /** Set once the motor has carried the needle to the end of the buffer. */
  ended: boolean;
  /**
   * Blocks in which the moving needle waited at the edge of what had arrived: silence the
   * file does not hold (docs/adr/0032-listening-like-a-streaming-service.md).
   */
  underruns: number;
  /**
   * Set where the needle was put by a seek, until it plays a sample from there. A needle
   * sought past what has arrived waits where it was put, and is not starved.
   */
  sought: boolean;
}

export const createPlatter = (): Platter => ({
  position: 0,
  rate: 0,
  motor: 0,
  tempo: 1,
  bend: 0,
  firstFrame: false,
  held: false,
  target: 0,
  following: false,
  ended: false,
  underruns: 0,
  sought: false,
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

// The same Blackman-windowed sinc serves forward and reverse playback. Scaling the
// sinc cutoff by inverse speed prevents source frequencies above output Nyquist folding
// back into the mix. Tables are constructed once, outside process(), in worklet scope.
const radius = 32;
const resolution = 512;
const sinc = new Float64Array(radius * resolution + 2);
const window = new Float64Array(sinc.length);
for (let i = 0; i <= radius * resolution; i++) {
  const x = (Math.PI * i) / resolution;
  sinc[i] = i === 0 ? 1 : Math.sin(x) / x;
  window[i] = 0.42 + 0.5 * Math.cos(x / radius) + 0.08 * Math.cos((2 * x) / radius);
}
function lookup(table: Float64Array, x: number) {
  const index = Math.floor(x);
  return table[index]! + (x - index) * (table[index + 1]! - table[index]!);
}

// Odd reflection preserves a ramp at either boundary and also supports short clips.
function sample(buffer: Float32Array, j: number, last: number) {
  if (j < 0) return 2 * buffer[0]! - buffer[Math.min(last, -j)]!;
  if (j > last) return 2 * buffer[last]! - buffer[Math.max(0, 2 * last - j)]!;
  return buffer[j]!;
}

/**
 * A track's samples on the deck: its buffers, how many of their samples have come, and
 * whether the rest of the track has. Opened, its buffers are the track's whole length
 * from the start, and pieces are copied in as they come: nothing is copied again.
 */
interface Track {
  readonly left: Float32Array;
  readonly right: Float32Array;
  filled: number;
  complete: boolean;
}

/** A track given whole, or the first of it, as a `Load` gives it. */
export const loaded = (left: Float32Array, right: Float32Array, complete: boolean): Track => ({
  left,
  right,
  filled: left.length,
  complete,
});

/** Room for a track whose samples will come in pieces. */
export const opened = (length: number): Track => ({
  left: new Float32Array(length),
  right: new Float32Array(length),
  filled: 0,
  complete: length === 0,
});

/**
 * Copies the next piece of an opened track in after the last, as far as the room it was
 * opened with. With `last`, the track is whole at what has come, though less than its room.
 */
export function append(track: Track, left: Float32Array, right: Float32Array, last: boolean) {
  const count = Math.max(0, Math.min(left.length, right.length, track.left.length - track.filled));
  track.left.set(left.subarray(0, count), track.filled);
  track.right.set(right.subarray(0, count), track.filled);
  track.filled += count;
  if (last || track.filled === track.left.length) track.complete = true;
}

/** Fills an audio-thread block in place so playback needs no per-sample allocations. */
export function render(
  platter: Platter,
  left: Float32Array,
  right: Float32Array,
  outLeft: Float32Array,
  outRight: Float32Array,
  sampleRate: number,
  // False while the rest of the track is still decoding: running off the end of what
  // has arrived waits there, silent, rather than ending the track.
  complete = true,
  // How many of the buffers' samples have come; the rest is room for those to come.
  filled = left.length,
): number {
  // Where in the block the motor ran off the track's end, or -1 where it did not.
  let endedAt = -1;
  const last = filled - 1;
  const motorPull = 1 - Math.exp(-1 / (spinSeconds * sampleRate));
  const followSamples = followSeconds * sampleRate;
  const speed = platter.motor * platter.tempo * (1 + platter.bend);
  let { position, rate } = platter;
  let starved = false;
  for (let index = 0; index < outLeft.length; index++) {
    const before = position;
    if (platter.following) {
      const distance = platter.target - position;
      rate = Math.min(maxRate, Math.max(-maxRate, distance / followSamples));
      if (!platter.held && Math.abs(distance) < 0.5) platter.following = false;
    } else if (speed === 1 && Math.abs(1 - rate) <= lockTolerance) {
      // A fractional position at 1× would blend adjacent samples indefinitely.
      // Ease onto the sample grid so the transition is continuous after a scratch or seek.
      const offset = Math.round(position) - position;
      rate = 1 + Math.min(lockTolerance, Math.max(-lockTolerance, offset));
    } else {
      rate += (speed - rate) * motorPull;
    }
    if (Math.abs(rate) < still && (platter.following || platter.motor === 0)) rate = 0;
    if (platter.firstFrame) platter.firstFrame = false;
    else position += rate;
    if (position > last && !complete) {
      // A needle sought past what has arrived waits where it was put, for the audio to
      // reach it. One that ran off the edge waits at the edge, keeping its speed for the
      // rest: if it would have moved on, it is starved; at rest, it is only waiting.
      // Before any of an opened track has come, the edge is its start.
      if (platter.sought) {
        // Held exactly where it was put: its first sample, once it comes, is that one.
        position = before;
        platter.firstFrame = true;
      } else if (platter.following) {
        // A hand drags the record only as far as has come: the edge stops it, as the end
        // does, and it is the hand, not a starved deck. Its target comes back to the edge,
        // so the record does not run on to it once the audio comes.
        position = Math.max(0, last);
        platter.target = position;
        rate = 0;
      } else {
        if (rate !== 0) starved = true;
        position = Math.max(0, last);
      }
      outLeft[index] = 0;
      outRight[index] = 0;
      continue;
    } else if (position <= 0) {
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
        else {
          platter.ended = true;
          // The motor keeps pulling at the end, and runs off it again each sample: the
          // first is where the track ended.
          if (endedAt < 0) endedAt = index;
        }
      }
    }
    if (rate === 0) {
      // A stopped record is silent, not a held sample.
      outLeft[index] = 0;
      outRight[index] = 0;
      continue;
    }
    platter.sought = false;
    const whole = Math.floor(position);
    const cutoff = 1 / Math.max(1, Math.abs(rate));
    if (position === whole && cutoff === 1) {
      outLeft[index] = left[whole]!;
      outRight[index] = right[whole]!;
      continue;
    }
    let l = 0,
      r = 0,
      sum = 0;
    for (let j = whole - radius + 1; j <= whole + radius; j++) {
      const distance = Math.abs(position - j) * resolution;
      const weight = lookup(sinc, distance * cutoff) * lookup(window, distance);
      l += sample(left, j, last) * weight;
      r += sample(right, j, last) * weight;
      sum += weight;
    }
    outLeft[index] = l / sum;
    outRight[index] = r / sum;
  }
  platter.position = position;
  platter.rate = rate;
  if (starved) platter.underruns += 1;
  return endedAt;
}

/**
 * The platter as the next track takes it at the sample the last one ended on: its start,
 * at the speed the motor was turning it, ready to play its first sample next.
 */
export const turned = (platter: Platter): Platter => ({
  ...platter,
  position: 0,
  target: 0,
  rate: platter.motor * platter.tempo * (1 + platter.bend),
  firstFrame: true,
  ended: false,
  sought: false,
  following: false,
});

type MotionCommand = Exclude<
  PlatterCommand,
  { _tag: "Load" | "Open" | "Append" | "Queue" | "Grid" | "Dispose" }
>;

/** Apply one control message between render quanta. Only render mutates the current platter. */
export function step(platter: Platter, command: MotionCommand, sampleRate: number): Platter {
  switch (command._tag) {
    case "Tempo":
      return { ...platter, tempo: command.ratio };
    case "Nudge":
      return { ...platter, bend: command.bend };
    case "Transport":
      return {
        ...platter,
        motor: command.on ? 1 : 0,
        rate: command.on ? platter.tempo * (1 + platter.bend) : 0,
        firstFrame: command.on,
        ended: command.on ? false : platter.ended,
        following: false,
        held: false,
      };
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
        firstFrame: platter.motor !== 0 && !platter.held,
        following: platter.held,
        ended: false,
        sought: true,
        // A stopped record put down somewhere stays there, even mid spin-down.
        rate: platter.motor === 0 ? 0 : platter.rate,
      };
    }
  }
}
