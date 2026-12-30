// Treat the WASM evaluator as a black box. Differentiate its positions from
// either side of each redirect, without using the native curve formula.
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
  pose = alloc(34);
mem(clock, 4).set([0, 4, 4, 60]);
const programs = 160;
const rows = 64;
const h = 1 / 65536;
let seed = 14942;
const pick = (n) => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return Math.floor((n * seed) / 4294967296);
};
let redirects = 0,
  measured = 0,
  poses = 0,
  maxActors = 0;
let worstSlopeError = 0,
  worstSpeedJump = 0,
  worstVectorJump = 0,
  leastCosine = 1;
function sample(beat, n = 33) {
  mem(pose, 34).fill(-9);
  assert.equal(wasm.mleko_motion_at(program, 641, resolved, 192, beat, 0, 0, pose, n), n);
  assert.equal(mem(pose, 34)[n], -9);
  ++poses;
  const frame = mem(pose, n).slice();
  assert.ok(frame.every(Number.isFinite));
  return frame;
}
function values(beat) {
  const frame = sample(beat);
  return [...frame.subarray(14, 22), frame[7], frame[8]];
}
function derivative(beat, x, step) {
  const a = values(beat + step),
    b = values(beat + 2 * step),
    c = values(beat + 3 * step);
  return x.map((v, i) => (18 * (a[i] - v) - 9 * (b[i] - v) + 2 * (c[i] - v)) / (6 * step));
}
function inspect(beat, run, key, isTurn) {
  const out = sample(beat);
  const w = out.subarray(14, 22);
  const v = out.subarray(22, 30);
  const active = w.filter((x) => x > 0).length;
  maxActors = Math.max(maxActors, active);
  assert.ok(w.every((x) => x >= 0 && x <= 1));
  assert.ok(Math.abs(w.reduce((a, b) => a + b) - 1) < 1e-12);
  assert.ok(Math.abs(v.reduce((a, b) => a + b)) < 1e-12);
  assert.ok(Math.abs(out[7]) <= 2 && out[8] >= 0 && out[8] <= 1);
  assert.equal(out[32], 0);
  const x = [...w, out[7], out[8]];
  const left = derivative(beat, x, -h),
    right = derivative(beat, x, h);
  const error = Math.max(
    ...left.map((a, i) =>
      Math.max(Math.abs(a - out[i + 22]), Math.abs(right[i] - out[i + 22])),
    ),
  );
  if (error > 1e-6)
    assert.fail(
      JSON.stringify({ run, key, beat, error, left, right, published: [...out.slice(22)] }),
    );
  worstSlopeError = Math.max(error, worstSlopeError);
  if (!isTurn) return;
  ++redirects;
  const a = left.slice(0, 8),
    b = right.slice(0, 8);
  const before = Math.hypot(...a),
    after = Math.hypot(...b);
  const jump = Math.hypot(...a.map((v, i) => v - b[i]));
  assert.ok(jump < 1e-6);
  worstVectorJump = Math.max(jump, worstVectorJump);
  worstSpeedJump = Math.max(Math.abs(before - after), worstSpeedJump);
  // A direction becomes ill-conditioned as the speed approaches zero.
  if (before > 1e-5) {
    ++measured;
    const cos = a.reduce((s, v, i) => s + v * b[i], 0) / (before * after);
    assert.ok(cos > 0.999999);
    leastCosine = Math.min(leastCosine, cos);
  }
  if (key % 16 === 1) {
    for (const n of [14, 22]) assert.deepEqual(sample(beat, n), out.slice(0, n));
  }
}

for (let run = 0; run < programs; run++) {
  let beat = 0;
  const keys = Array.from({ length: rows }, (_, i) => {
    beat += (2 + pick(9)) / 8;
    const actor = i === 0 ? 1 : pick(8),
      duration = 2 + pick(33) / 8,
      twist = pick(257) / 64 - 2;
    return [4, beat, 0, 2, actor, duration, 4, twist, 1, 0];
  });
  const ordered = keys.slice();
  if (run % 2) ordered.reverse();
  mem(program, 641).set([rows, ...ordered.flat()]);
  assert.equal(wasm.mleko_motion_resolve(program, 641, clock, 4, resolved, 192), rows);
  // Deliberately jump around. Each interruption has the preceding actor
  // still in motion, with repeats, reversals and multiple living sources.
  for (let i = 0; i < rows; i++) {
    const key = (i * 37) % rows;
    if (key) inspect(keys[key][1], run, key, true);
    const interval = (keys[key + 1]?.[1] ?? beat + keys[key][5]) - keys[key][1];
    inspect(keys[key][1] + (interval * (1 + pick(7))) / 8, run, key, false);
  }
  const end = sample(beat + keys.at(-1)[5]);
  assert.equal(end[14 + keys.at(-1)[4]], 1);
  assert.ok(end.slice(22).every((v) => v === 0));
}
assert.ok(maxActors === 8 && measured > 10000);
// Malformed values must leave the entire caller-owned frame intact.
for (const mode of [-1, 0.5, 3, Infinity, NaN]) {
  mem(program, 641)[9] = mode;
  mem(pose, 34).fill(99);
  assert.equal(wasm.mleko_motion_at(program, 641, resolved, 192, 10, 0, 0, pose, 33), 0);
  assert.ok(mem(pose, 34).every((v) => v === 99));
}
console.log(
  JSON.stringify({
    programs,
    keys: programs * rows,
    poses,
    redirects,
    measuredDirections: measured,
    maxActors,
    stepBeats: h,
    worstSlopeError,
    worstSpeedJump,
    worstVectorJump,
    leastDirectionCosine: leastCosine,
  }),
);
