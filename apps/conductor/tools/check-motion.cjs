// Independent mathematical check. Generate authored rows, integrate each
// segment's overlap and bisect to find times, then compare the direct WASM
// exports at random seeks, key boundaries and interrupted transitions.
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
const program = alloc(641),
  clock = alloc(256),
  resolved = alloc(192),
  pose = alloc(14);
const mem = (ptr, n) => new Float64Array(wasm.memory.buffer, ptr, n);
let seed = 120392;
const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
const choose = (n) => Math.floor(random() * n);
let keys = 0,
  frames = 0,
  worstSeconds = 0,
  worstBeats = 0,
  worstFrame = 0;
const maps = 200;
for (let run = 0; run < maps; run++) {
  const meter = 1 + choose(16),
    bars = 1 + choose(16),
    origin = 2 * random();
  const segments = [{ time: 0, bpm: 30 + choose(241), kind: 0 }];
  for (let n = 1 + choose(42); n > 0; n--) {
    segments.push({
      time: segments.at(-1).time + 0.125 + 4 * random(),
      bpm: 30 + choose(241),
      kind: choose(4),
    });
  }
  const span = (t) =>
    segments.reduce(
      (s, e, i) =>
        s + (Math.max(0, Math.min(t, segments[i + 1]?.time ?? t) - e.time) * e.bpm) / 60,
      0,
    );
  const first = span(origin);
  const seconds = (value) => {
    if (value < 0) return -2;
    if (value > span(86400)) return -3;
    let a = 0,
      b = 86400;
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      if (span(m) < value) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  const quantity = (unit, n) => n * (unit === 4 ? 1 : unit === 5 ? meter : meter * bars);
  const wire = [64],
    grid = [
      origin,
      meter,
      bars,
      segments[0].bpm,
      ...segments.slice(1).flatMap((e) => [e.time, e.bpm, e.kind]),
    ];
  const rows = [];
  for (let i = 0; i < 64; i++) {
    const kind = [0, 4, 5, 6, 7, 8, 9][choose(7)];
    let offset = 0,
      value = choose(129) / 4,
      time;
    if (kind === 0) time = value;
    else if (kind < 7) time = seconds(first + quantity(kind, value));
    else {
      value = choose(7);
      offset = choose(33) / 2 - 8;
      const event = segments.filter((e) => e.kind === kind - 6).at(value - 1);
      time = event ? seconds(span(event.time) + offset) : -1;
    }
    const action = 1 + choose(5),
      target = action === 5 ? 0 : choose(8);
    const over = action === 1 ? 0 : (1 + choose(8)) / 4,
      unit = 4 + choose(3);
    const arg = action === 2 ? random() * 4 - 2 : action === 5 ? random() : 0;
    wire.push(
      kind,
      value,
      offset,
      action,
      target,
      over,
      unit,
      arg,
      action === 3 ? 80 : 0,
      action === 3 ? 1.5 : 0,
    );
    const beat = time < 0 ? 0 : span(time) - first;
    rows.push({ i, time, beat, duration: quantity(unit, over), action, arg, target });
  }
  mem(clock, grid.length).set(grid);
  mem(program, 641).set(wire);
  assert.equal(wasm.mleko_motion_resolve(program, 641, clock, grid.length, resolved, 192), 64);
  const timings = mem(resolved, 192);
  for (const { i, time, beat, duration } of rows) {
    const err = Math.abs(timings[3 * i] - time);
    const delta = Math.max(
      Math.abs(timings[3 * i + 1] - beat),
      Math.abs(timings[3 * i + 2] - duration),
    );
    assert.ok(err < 1e-8 && delta < 1e-8);
    worstSeconds = Math.max(worstSeconds, err);
    worstBeats = Math.max(worstBeats, delta);
    keys++;
  }
  const lanes = [false, true].map((a) =>
    rows
      .filter((r) => r.time >= 0 && (r.action === 5) === a)
      .sort((x, y) => (Math.abs(x.time - y.time) < 1e-8 ? y.i - x.i : y.time - x.time))
      .filter((r, i, all) => !i || Math.abs(all[i - 1].time - r.time) >= 1e-8),
  );
  for (const beat of [
    ...rows.map((r) => r.beat),
    ...Array.from({ length: 64 }, () => random() * 240 - first),
  ]) {
    assert.equal(wasm.mleko_motion_at(program, 641, resolved, 192, beat, 0, 0.2, pose, 14), 14);
    const out = mem(pose, 14);
    assert.ok(out.every(Number.isFinite));
    const progress = (r, t) =>
      r.duration ? Math.max(0, Math.min(1, (t - r.beat) / r.duration)) : 1;
    const ease = (x) => x * x * (3 - 2 * x);
    const [a, b] = lanes.map((rows) => rows.filter((r) => r.beat <= beat + 1e-10));
    assert.equal(out[9], a[0]?.i ?? -1);
    assert.equal(out[12], b[0]?.i ?? -1);
    // Check actor identity where it does not depend on prior transitions.
    if (a[0]?.action === 1) assert.equal(out[0], a[0].target);
    if (a[0]?.action === 2) assert.equal(out[1], a[0].target);
    if (a[0]?.action === 3) assert.equal(out[4], a[0].target);
    if (a[0]?.action === 4 && out[10] === 1) assert.equal(out[0], a[0].target);
    for (const slot of [2, 3, 8, 10, 11, 13]) assert.ok(out[slot] >= 0 && out[slot] <= 1);
    let flight = 0,
      level = 0.2;
    a.reduceRight((_, r, i) => {
      const p = progress(r, i ? a[i - 1].beat : beat);
      if (r.action === 1) flight = 0;
      else if (r.action === 3) flight += (1 - flight) * (1 - (1 - p) ** 3);
      else flight *= 1 - ease(p);
    }, null);
    b.reduceRight((_, r, i) => {
      const p = progress(r, i ? b[i - 1].beat : beat);
      level += (r.arg - level) * ease(p);
    }, null);
    const err = Math.max(
      Math.abs(out[3] - flight),
      Math.abs(out[11] - level),
      Math.abs(out[10] - (a.length ? progress(a[0], beat) : 0)),
      Math.abs(out[13] - (b.length ? progress(b[0], beat) : 0)),
    );
    assert.ok(err < 1e-8);
    worstFrame = Math.max(worstFrame, err);
    frames++;
  }
}
console.log(JSON.stringify({ maps, keys, frames, worstSeconds, worstBeats, worstFrame }));
