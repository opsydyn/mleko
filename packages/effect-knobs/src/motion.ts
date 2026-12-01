// Pure control maths. A control's travel is a position in [0, 1]; a taper maps
// that travel onto the value range the caller works in.

export type Taper = "Linear" | "Log";

export interface Range {
  readonly min: number;
  readonly max: number;
  readonly taper: Taper;
}

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

function assertRange({ min, max, taper }: Range) {
  if (!(max > min)) throw new Error("Control range needs max greater than min");
  if (taper === "Log" && !(min > 0)) throw new Error("A Log taper needs a positive min");
}

export function toValue(range: Range, position: number) {
  assertRange(range);
  const travel = clamp(position);
  return range.taper === "Log"
    ? range.min * Math.pow(range.max / range.min, travel)
    : range.min + (range.max - range.min) * travel;
}

export function toPosition(range: Range, value: number) {
  assertRange(range);
  const bounded = clamp(value, range.min, range.max);
  return range.taper === "Log"
    ? Math.log(bounded / range.min) / Math.log(range.max / range.min)
    : (bounded - range.min) / (range.max - range.min);
}

// Inside a detent's width the control rests exactly on it, as a notched pot does.
export function snap(position: number, detents: ReadonlyArray<number>, width: number) {
  for (const detent of detents) if (Math.abs(position - detent) <= width) return detent;
  return position;
}

export interface Motion {
  readonly position: number;
  readonly velocity: number;
}

// Slightly under-damped: a released control overshoots by a hair and settles.
const stiffness = 600;
const damping = 38;
const maxStepMs = 4;
const maxFrameMs = 64;

export function spring(motion: Motion, target: number, deltaMs: number): Motion {
  let { position, velocity } = motion;
  // A tab returning from the background reports one very long frame.
  let remaining = Math.min(Math.max(deltaMs, 0), maxFrameMs);
  while (remaining > 0) {
    const dt = Math.min(remaining, maxStepMs) / 1000;
    velocity += (stiffness * (target - position) - damping * velocity) * dt;
    position += velocity * dt;
    remaining -= maxStepMs;
  }
  return atRest({ position, velocity }, target)
    ? { position: target, velocity: 0 }
    : { position, velocity };
}

export const atRest = (motion: Motion, target: number) =>
  Math.abs(motion.position - target) < 0.0005 && Math.abs(motion.velocity) < 0.005;
