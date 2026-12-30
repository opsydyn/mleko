// Differentiate the compiled WASM trajectory from each side of a redirect.
// The checker only knows the wire format and never evaluates a curve itself.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wasm = new WebAssembly.Instance(
  new WebAssembly.Module(
    fs.readFileSync(process.argv[2] || path.join(__dirname, '../dist/mleko.wasm')),
  ),
  {},
).exports;
wasm.__wasm_call_ctors?.();
const alloc = (n) => wasm.blood_alloc(n * 8, 16) >>> 0;
const mem = (ptr, n) => new Float64Array(wasm.memory.buffer, ptr, n);
const program = alloc(641),
  clock = alloc(4),
  resolved = alloc(192),
  pose = alloc(44);
mem(clock, 4).set([0, 4, 4, 60]);
const programs = 80;
const rows = 64;
const h = 1 / 16384;
let seed = 35674;
const pick = (n) => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return Math.floor((n * seed) / 4294967296);
};
let redirects = 0,
  poses = 0,
  maxActors = 0,
  peakAcceleration = 0,
  worstAccelerationError = 0,
  worstAccelerationJump = 0,
  worstVelocityError = 0,
  worstWeightSumError = 0;
function sample(beat, n = 43) {
  mem(pose, 44).fill(-9);
  assert.equal(wasm.mleko_motion_at(program, 641, resolved, 192, beat, 0, 0, pose, n), n);
  assert.equal(mem(pose, 44)[n], -9);
  ++poses;
  const frame = mem(pose, n).slice();
  assert.ok(frame.every(Number.isFinite));
  const weights = frame.slice(14, 22);
  maxActors = Math.max(maxActors, weights.filter((v) => v > 0).length);
  assert.ok(weights.every((v) => v >= 0 && v <= 1));
  assert.ok(Math.abs(frame[7]) <= 2 && frame[8] >= 0 && frame[8] <= 1);
  if (n === 43) {
    const sum = (i) => frame.slice(i, i + 8).reduce((a, b) => a + b, 0);
    worstWeightSumError = Math.max(worstWeightSumError, Math.abs(sum(14) - 1));
    assert.ok(Math.abs(sum(22)) < 1e-12 && Math.abs(sum(33)) < 1e-11);
  }
  return frame;
}
function slope(a, b, c, d, e, step, j) {
  return (
    (48 * (b[j] - a[j]) - 36 * (c[j] - a[j]) + 16 * (d[j] - a[j]) - 3 * (e[j] - a[j])) /
    (12 * step)
  );
}
function inspect(t, isTurn) {
  const centre = sample(t);
  const sides = [-h, h].map((step) => {
    const points = [centre, ...[1, 2, 3, 4].map((k) => sample(t + step * k))];
    return [14, 15, 16, 17, 18, 19, 20, 21, 7].map((slot, i) => {
      const v = slope(...points, step, slot);
      const a = slope(...points, step, 22 + i);
      peakAcceleration = Math.max(peakAcceleration, Math.abs(a));
      worstVelocityError = Math.max(worstVelocityError, Math.abs(v - centre[22 + i]));
      worstAccelerationError = Math.max(worstAccelerationError, Math.abs(a - centre[33 + i]));
      return a;
    });
  });
  if (isTurn) {
    ++redirects;
    const jump = Math.hypot(...sides[0].map((v, i) => v - sides[1][i]));
    worstAccelerationJump = Math.max(jump, worstAccelerationJump);
  }
}
for (let run = 0; run < programs; run++) {
  let beat = 0;
  const settings = 1 + pick(1001) + 1001 * pick(1001) + 1002001 * pick(1001);
  const keys = Array.from({ length: rows }, (_, i) => {
    beat += (2 + pick(9)) / 8;
    const actor = i ? pick(8) : 1;
    return [4, beat, 0, 2, actor, 2 + pick(33) / 8, 4, pick(257) / 64 - 2, pick(2), settings];
  });
  const ordered = keys.slice();
  if (run % 2) ordered.reverse();
  mem(program, 641).set([rows, ...ordered.flat()]);
  assert.equal(wasm.mleko_motion_resolve(program, 641, clock, 4, resolved, 192), rows);
  for (let i = 0; i < rows; i++) {
    const key = (i * 37) % rows;
    if (key) inspect(keys[key][1], true);
    const interval = (keys[key + 1]?.[1] ?? beat + keys[key][5]) - keys[key][1];
    inspect(keys[key][1] + (interval * (1 + pick(7))) / 8, false);
  }
  const end = sample(beat + keys.at(-1)[5]);
  assert.equal(end[14 + keys.at(-1)[4]], 1);
  assert.ok(end.slice(22).every((v) => v === 0));
  const now = sample(beat);
  for (const n of [14, 22, 33]) assert.deepEqual(sample(beat, n), now.slice(0, n));
}
for (const mode of [-1, 0.5, 1003003002, Infinity, NaN]) {
  mem(program, 641)[10] = mode;
  mem(pose, 44).fill(99);
  assert.equal(wasm.mleko_motion_at(program, 641, resolved, 192, 10, 0, 0, pose, 43), 0);
  assert.ok(mem(pose, 44).every((v) => v === 99));
}
console.log(JSON.stringify({
  programs, keys: programs * rows, poses, redirects, maxActors, stepBeats: h,
  peakAcceleration, worstAccelerationError, worstAccelerationJump, worstVelocityError,
  worstWeightSumError,
}));
assert.equal(maxActors, 8);
assert.ok(peakAcceleration > 1);
assert.ok(worstWeightSumError < 1e-12);
assert.ok(worstVelocityError < 1e-6);
assert.ok(worstAccelerationError < 1e-6);
assert.ok(worstAccelerationJump < 1e-6);
