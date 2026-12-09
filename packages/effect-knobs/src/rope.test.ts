import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { makeRope, ropeLength, ropePath, ropeSag, ropeStep, type End } from "./rope.ts";

const frame = 1000 / 60;
const coordinate = fc.double({ min: -2000, max: 2000, noNaN: true });
const end = fc.record({ x: coordinate, y: coordinate });
// Ports are measured inside the rack's overlay, so a real end is never left of or above it.
const inRack = fc.double({ min: 0, max: 2000, noNaN: true });
const port = fc.record({ x: inRack, y: inRack });

const point = (points: Float64Array, index: number) => ({
  x: points[index * 2]!,
  y: points[index * 2 + 1]!,
});
const last = (points: Float64Array) => point(points, points.length / 2 - 1);

// Steps a rope with its ends held still until it stops moving, or gives up.
const settle = (rope: ReturnType<typeof makeRope>, from: End, to: End) => {
  for (let frames = 0; frames < 2000; frames++)
    if (ropeStep(rope, from, to, frame) < 0.001) return frames;
  return Infinity;
};

describe("a cable's rope", () => {
  it("keeps both ends exactly on their ports, wherever they go", () => {
    fc.assert(
      fc.property(end, end, end, end, (from, to, nextFrom, nextTo) => {
        const rope = makeRope(from, to);
        ropeStep(rope, nextFrom, nextTo, frame);
        expect(point(rope.now, 0)).toEqual(nextFrom);
        expect(last(rope.now)).toEqual(nextTo);
      }),
    );
  });

  it("comes to rest hanging at the length it was cut to", () => {
    fc.assert(
      fc.property(port, port, (from, to) => {
        const rope = makeRope(from, to);
        // Start it swinging, then let it settle with its ends held still.
        ropeStep(rope, { x: from.x + 40, y: from.y - 30 }, to, frame);
        expect(settle(rope, from, to)).toBeLessThan(2000);
        expect(Math.abs(ropeLength(rope.now) / (rope.rest * (rope.count - 1)) - 1)).toBeLessThan(
          0.03,
        );
      }),
      { numRuns: 40 },
    );
  });

  it("never produces a point that is not a number, whatever the frame time", () => {
    const delta = fc.oneof(
      fc.double(),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(-5),
    );
    fc.assert(
      fc.property(end, end, end, delta, (from, to, moved, ms) => {
        const rope = makeRope(from, to);
        ropeStep(rope, moved, to, ms);
        ropeStep(rope, from, moved, ms);
        expect(rope.now.every(Number.isFinite)).toBe(true);
        expect(rope.before.every(Number.isFinite)).toBe(true);
      }),
    );
  });

  it("treats a very long frame, as from a tab back from the background, as a short one", () => {
    const from = { x: 0, y: 0 };
    const to = { x: 300, y: 0 };
    const long = makeRope(from, to);
    const capped = makeRope(from, to);
    ropeStep(long, from, { x: 360, y: 80 }, 10_000);
    ropeStep(capped, from, { x: 360, y: 80 }, 64);
    expect([...long.now]).toEqual([...capped.now]);
  });

  it("is pulled towards a port that moves away", () => {
    const from = { x: 0, y: 0 };
    const rope = makeRope(from, { x: 200, y: 0 });
    const middle = () => point(rope.now, Math.floor(rope.count / 2)).x;
    const before = middle();
    for (let step = 0; step < 30; step++) ropeStep(rope, from, { x: 500, y: 0 }, frame);
    expect(middle()).toBeGreaterThan(before + 50);
  });

  it("says when it has stopped moving, so the page can stop drawing", () => {
    const from = { x: 0, y: 0 };
    const to = { x: 200, y: 50 };
    const rope = makeRope(from, to);
    // A rope cut into its hanging shape does not need to move at all.
    expect(ropeStep(rope, from, to, frame)).toBeLessThan(0.5);
    expect(ropeStep(rope, { x: 0, y: 100 }, to, frame)).toBeGreaterThan(1);
  });
});

// A plug carried up and pushed home: the cable falls from hanging off the raised end to
// hanging between the two ports, and the middle of it is watched as it settles.
const drop = (span: number, lift: number) => {
  const from = { x: 0, y: 0 };
  const to = { x: span, y: 0 };
  const rope = makeRope(from, { x: span, y: -lift });
  const middle = Math.floor(rope.count / 2);
  const rest = point(makeRope(from, to).now, middle).y;
  const travel = rest - point(rope.now, middle).y;
  const path: Array<number> = [];
  let still = 0;
  let frames = 0;
  while (frames < 600 && still < 10) {
    still = (ropeStep(rope, from, to, frame) < 0.05 && still + 1) || 0;
    path.push(point(rope.now, middle).y - rest);
    frames++;
  }
  // Past rest, as a fraction of the fall; and how many times it crossed rest by more
  // than half a pixel.
  const overshoot = Math.max(0, ...path) / travel;
  const crossings = path
    .filter((offset) => Math.abs(offset) > 0.5)
    .reduce(
      (count, offset, i, big) =>
        count + Number(i > 0 && Math.sign(offset) !== Math.sign(big[i - 1]!)),
      0,
    );
  return { seconds: (frames - still) / 60, overshoot, crossings, travel };
};

describe("a cable's weight, as a studio cable falls", () => {
  for (const [span, lift] of [
    [150, 120],
    [400, 200],
    [700, 300],
  ] as const)
    it(`settles a ${span} px cable dropped ${lift} px within a second, with one small sway`, () => {
      const fall = drop(span, lift);
      expect(fall.travel).toBeGreaterThan(20);
      // Heavy: down and still within a second, but a fall, not a snap.
      expect(fall.seconds).toBeGreaterThanOrEqual(0.3);
      expect(fall.seconds).toBeLessThanOrEqual(1);
      // It sways past rest once and back: alive, but not a rubber band.
      expect(fall.overshoot).toBeGreaterThan(0.01);
      expect(fall.overshoot).toBeLessThanOrEqual(0.15);
      expect(fall.crossings).toBeLessThanOrEqual(2);
    });
});

describe("a still cable, for reduced motion and a page's first frame", () => {
  it("hangs under the straight line between its ends, and never above it", () => {
    fc.assert(
      fc.property(end, end, fc.integer({ min: 3, max: 40 }), (from, to, count) => {
        const points = ropeSag(from, to, count);
        expect(point(points, 0)).toEqual(from);
        expect(last(points)).toEqual(to);
        for (let i = 1; i < count - 1; i++) {
          const t = i / (count - 1);
          const line = from.y + (to.y - from.y) * t;
          expect(point(points, i).y).toBeGreaterThanOrEqual(line - 1e-9);
        }
      }),
    );
  });

  it("droops more when its ends are further apart", () => {
    const lowest = (points: Float64Array) =>
      Math.max(...Array.from({ length: points.length / 2 }, (_, i) => point(points, i).y));
    expect(lowest(ropeSag({ x: 0, y: 0 }, { x: 400, y: 0 }))).toBeGreaterThan(
      lowest(ropeSag({ x: 0, y: 0 }, { x: 100, y: 0 })),
    );
  });

  it("starts a new rope at rest, so loading a patch does not set cables swinging", () => {
    fc.assert(
      fc.property(port, port, (from, to) => {
        const rope = makeRope(from, to);
        for (let step = 0; step < 30; step++)
          expect(ropeStep(rope, from, to, frame)).toBeLessThan(0.5);
      }),
      { numRuns: 40 },
    );
  });
});

describe("a cable over a floor, as at the rack's foot", () => {
  const lowest = (points: Float64Array) =>
    Math.max(...Array.from({ length: points.length / 2 }, (_, i) => point(points, i).y));

  it("lies along the floor where it would hang below it, still or swinging", () => {
    // Two sockets near the foot, far apart: free, the cable would hang about 200 px down.
    const from = { x: 80, y: 560 };
    const to = { x: 880, y: 560 };
    expect(lowest(ropeSag(from, to))).toBeGreaterThan(700);
    expect(lowest(ropeSag(from, to, undefined, 600))).toBe(600);
    const rope = makeRope(from, to, undefined, 600);
    expect(lowest(rope.now)).toBeLessThanOrEqual(600);
    // Moved from end to end, it swings, and still never goes through the floor.
    for (let step = 0; step < 120; step++) {
      ropeStep(rope, from, { x: 880 - step * 4, y: 560 }, frame, 600);
      expect(lowest(rope.now)).toBeLessThanOrEqual(600);
    }
  });

  it("keeps any cable at or above a floor below its ends, and pins its ends", () => {
    fc.assert(
      fc.property(port, port, fc.double({ min: 0, max: 400, noNaN: true }), (from, to, gap) => {
        const floor = Math.max(from.y, to.y) + gap;
        const rope = makeRope(from, to, undefined, floor);
        for (let step = 0; step < 20; step++) ropeStep(rope, from, to, frame, floor);
        expect(lowest(rope.now)).toBeLessThanOrEqual(floor + 1e-9);
        expect(point(rope.now, 0)).toEqual(from);
        expect(last(rope.now)).toEqual(to);
      }),
      { numRuns: 60 },
    );
  });

  it("never lifts an end: a floor above an end is taken as at that end", () => {
    const points = ropeSag({ x: 0, y: 300 }, { x: 400, y: 100 }, undefined, 50);
    expect(point(points, 0)).toEqual({ x: 0, y: 300 });
    expect(lowest(points)).toBe(300);
    // Every point hangs under the straight line between the ends, none pulled up to the floor.
    for (let i = 1; i < points.length / 2 - 1; i++) {
      const t = i / (points.length / 2 - 1);
      expect(point(points, i).y).toBeGreaterThanOrEqual(300 - 200 * t - 1e-9);
    }
  });
});

describe("a cable's drawn path", () => {
  it("starts on the first port and ends on the second", () => {
    fc.assert(
      fc.property(end, end, (from, to) => {
        const path = ropePath(ropeSag(from, to));
        const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
        expect(numbers.slice(0, 2)).toEqual([round(from.x), round(from.y)]);
        expect(numbers.slice(-2)).toEqual([round(to.x), round(to.y)]);
      }),
    );
  });

  it("writes one curve per bend, rounded to a tenth of a pixel", () => {
    const path = ropePath(ropeSag({ x: 0, y: 0 }, { x: 100, y: 0 }, 4));
    expect(path).toMatch(/^M0 0 Q/);
    expect(path).not.toMatch(/\.\d\d/);
  });
});

const round = (value: number) => Math.round(value * 10) / 10 || 0;
