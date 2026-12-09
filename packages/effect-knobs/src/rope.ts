// A patch cable as a rope: points joined by sticks of equal length, moved by Verlet
// integration and pulled straight by gravity. This is the frame loop's hot path, so it
// works in place on typed arrays and stays imperative.

/** Where one end of a cable sits: the centre of its port, in the overlay's pixels. */
export interface End {
  readonly x: number;
  readonly y: number;
}

export interface Rope {
  readonly count: number;
  // Each point's x and y, now and one step ago. The difference is its velocity.
  readonly now: Float64Array;
  readonly before: Float64Array;
  // Where each point was when the last call began, to measure how far it moved.
  readonly start: Float64Array;
  // Each point's velocity this substep, before the cable's own stiffness evens it out.
  readonly velocity: Float64Array;
  // The length of each stick, recut whenever the ends move apart or together.
  rest: number;
  // Time not yet stepped, in milliseconds. Steps are always the same length, so a rope at
  // rest stays at rest whatever the frame rate.
  carry: number;
}

const points = 16;
// A cable is cut longer than the straight run between its ports, so it always hangs. No
// patch cable is shorter than a few centimetres, so even ports side by side are joined by
// one that droops; a shorter rope would also stretch under real gravity.
const slack = 0.12;
const droop = 60;
// Real gravity at about 2 px to the millimetre, a rack's usual scale on screen. Much less
// and a cable drifts down as if under water, which reads as a toy.
const gravity = 20000;
// How much of its speed each point keeps per substep, the air's share of the damping.
// With `bend` below, a dropped cable settles in well under a second with one small sway,
// like a studio cable, not a rubber band. `rope.test.ts` measures this.
const keep = 0.91;
const substepMs = 8;
// A tab back from the background reports one very long frame.
const longestFrameMs = 64;
// Passes over the sticks per step, alternating direction so neither end is favoured. Too
// few and a long cable hanging straight down stretches under its own weight.
const passes = 32;
// How strongly a point's speed is evened out with its neighbours' each substep: the
// cable's own stiffness, which is where most of a real cable's energy goes.
const bend = 0.9;
// A cable hanging straight down would fold onto itself; it is bowed out to the side by
// this share of its depth, so it hangs as a loop.
const bow = 0.5;

// Nothing below the floor: a cable longer than the drop beneath it lies along the floor,
// as one lies on a shelf. The floor is never above either end.
const floorFor = (from: End, to: End, floor: number) => Math.max(floor, from.y, to.y);
const onFloor = (shape: Float64Array, floor: number) => {
  for (let y = 3; y < shape.length - 2; y += 2) if (shape[y]! > floor) shape[y] = floor;
};

const cut = (from: End, to: End) => Math.hypot(to.x - from.x, to.y - from.y) * (1 + slack) + droop;

/**
 * The shape a cable hangs in when it is still: a parabola under the straight line between
 * its ends, as deep as its cut length needs, and no lower than the floor.
 */
export function ropeSag(from: End, to: End, count = points, floor = Infinity): Float64Array {
  const span = Math.hypot(to.x - from.x, to.y - from.y);
  const length = cut(from, to);
  // A parabola of span d and depth s is about d + 8s²/3d long. A cable with its ends
  // together folds in half instead.
  const depth = Math.max(Math.sqrt((3 * span * (length - span)) / 8), (length - span) / 2);
  // How near to vertical the run is: 1 straight down or with its ends together, 0 level.
  // The pixel added to both sides keeps ends a hair apart from reading as level.
  const upright = (Math.abs(to.y - from.y) + 1) / (span + 1);
  const shape = new Float64Array(count * 2);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    // The bow leans towards the far end, so no two points start in the same place, as the
    // two halves of a fold would.
    shape[i * 2] =
      from.x + (to.x - from.x) * t + depth * bow * upright * 4 * t * (1 - t) * (0.5 + t);
    shape[i * 2 + 1] = from.y + (to.y - from.y) * t + depth * 4 * t * (1 - t);
  }
  onFloor(shape, floorFor(from, to, floor));
  pin(shape, from, to);
  return shape;
}

/**
 * A cable between two ports, already hanging still. It starts from the sag and is let
 * settle before it is ever drawn, so loading a patch does not set its cables swinging.
 */
export function makeRope(from: End, to: End, count = points, floor = Infinity): Rope {
  const size = Math.max(3, Math.floor(count));
  const now = ropeSag(from, to, size, floor);
  const rope = {
    count: size,
    now,
    before: now.slice(),
    start: now.slice(),
    velocity: new Float64Array(size * 2),
    rest: cut(from, to) / (size - 1),
    carry: 0,
  };
  // Settling with no speed carried from step to step: each point only slides downhill,
  // so it comes to rest in tens of steps rather than swinging for hundreds.
  for (let step = 0; step < 400 && ropeStep(rope, from, to, longestFrameMs, floor) > 0.005; step++)
    rope.before.set(rope.now);
  rope.before.set(rope.now);
  return rope;
}

const pin = (shape: Float64Array, from: End, to: End) => {
  const last = shape.length - 2;
  shape[0] = from.x;
  shape[1] = from.y;
  shape[last] = to.x;
  shape[last + 1] = to.y;
};

/**
 * Moves the rope on by one frame with its ends on their ports, none of it below the floor,
 * and says how far its furthest point moved, in pixels. The overlay stops asking for frames once that is tiny.
 */
export function ropeStep(
  rope: Rope,
  from: End,
  to: End,
  deltaMs: number,
  floor = Infinity,
): number {
  const { count, now, before, start, velocity } = rope;
  const ground = floorFor(from, to, floor);
  const sticks = count - 1;
  rope.rest = cut(from, to) / sticks;
  start.set(now);
  // `|| 0` turns a missing or NaN frame time into no time at all.
  let remaining = rope.carry + Math.min(Math.max(deltaMs || 0, 0), longestFrameMs);
  const dt = substepMs / 1000;
  while (remaining >= substepMs) {
    remaining -= substepMs;
    for (let i = 0; i < count * 2; i++) velocity[i] = (now[i]! - before[i]!) * keep;
    for (let i = 1; i < sticks; i++) {
      const x = i * 2;
      const y = x + 1;
      // A cable loses its energy mostly inside itself, bending: each point's speed is drawn
      // towards its neighbours', which stills the small wiggles while the whole cable still
      // swings.
      const vx = velocity[x]! + bend * ((velocity[x - 2]! + velocity[x + 2]!) / 2 - velocity[x]!);
      const vy = velocity[y]! + bend * ((velocity[y - 2]! + velocity[y + 2]!) / 2 - velocity[y]!);
      before[x] = now[x]!;
      before[y] = now[y]!;
      now[x] = now[x]! + vx;
      now[y] = now[y]! + vy + gravity * dt * dt;
    }
    pin(now, from, to);
    for (let pass = 0; pass < passes; pass++) {
      for (let k = 0; k < sticks; k++) {
        // Even passes run from the first stick, odd ones from the last.
        const i = k + (pass & 1) * (sticks - 1 - 2 * k);
        const a = i * 2;
        const b = a + 2;
        const dx = now[b]! - now[a]!;
        const dy = now[b + 1]! - now[a + 1]!;
        const length = Math.hypot(dx, dy) || 1e-9;
        // A pinned end never moves: its neighbour takes the whole correction.
        const freeA = Number(i > 0);
        const freeB = Number(i < sticks - 1);
        const share = ((length - rope.rest) / length / (freeA + freeB)) * Number(freeA + freeB > 0);
        now[a] = now[a]! + dx * share * freeA;
        now[a + 1] = now[a + 1]! + dy * share * freeA;
        now[b] = now[b]! - dx * share * freeB;
        now[b + 1] = now[b + 1]! - dy * share * freeB;
      }
      onFloor(now, ground);
    }
  }
  rope.carry = remaining;
  pin(now, from, to);
  // The ends' own move counts too: a port that was carried is movement worth drawing.
  before[0] = now[0]!;
  before[1] = now[1]!;
  before[sticks * 2] = now[sticks * 2]!;
  before[sticks * 2 + 1] = now[sticks * 2 + 1]!;
  let furthest = 0;
  for (let i = 0; i < count; i++)
    furthest = Math.max(
      furthest,
      Math.hypot(now[i * 2]! - start[i * 2]!, now[i * 2 + 1]! - start[i * 2 + 1]!),
    );
  return furthest;
}

/** The length along the rope's points, end to end. */
export function ropeLength(shape: Float64Array): number {
  let total = 0;
  for (let i = 2; i < shape.length; i += 2)
    total += Math.hypot(shape[i]! - shape[i - 2]!, shape[i + 1]! - shape[i - 1]!);
  return total;
}

const tenth = (value: number) => Math.round(value * 10) / 10 || 0;

/**
 * The rope as an SVG path: a smooth curve through the midpoints between its points, which
 * bends at each point without kinks. Rounded to a tenth of a pixel to keep it short.
 */
export function ropePath(shape: Float64Array): string {
  const count = shape.length / 2;
  const at = (i: number) => `${tenth(shape[i * 2]!)} ${tenth(shape[i * 2 + 1]!)}`;
  const mid = (i: number) =>
    `${tenth((shape[i * 2]! + shape[i * 2 + 2]!) / 2)} ${tenth((shape[i * 2 + 1]! + shape[i * 2 + 3]!) / 2)}`;
  let path = `M${at(0)}`;
  for (let i = 1; i < count - 2; i++) path += ` Q${at(i)} ${mid(i)}`;
  return `${path} Q${at(count - 2)} ${at(count - 1)}`;
}
