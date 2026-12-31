const assert = require('node:assert/strict');
const fs = require('node:fs');
const wasm = new WebAssembly.Instance(
  new WebAssembly.Module(
    fs.readFileSync(require('node:path').join(__dirname, '../dist/mleko.wasm'))
  ),
  {}
).exports;
wasm.__wasm_call_ctors?.();
const alloc = (bytes) => wasm.blood_alloc(bytes, 16) >>> 0;
const raw = alloc(604 * 8),
  grid = alloc(3 * 8192 * 8 + 32),
  out = alloc(67 * 8);
const mem = (p, n) => new Float64Array(wasm.memory.buffer, p, n);
let seed = 748973;
const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
function rn(n) {
  return Math.floor(random() * n);
}
let frames = 0,
  worst = 0,
  inverse = 0;
for (let iteration = 0; iteration < 250; iteration++) {
  let meter = rn(16) + 1,
    bars = rn(64) + 1,
    origin = random() * 120,
    bpm = rn(381) + 20;
  const count = rn(100);
  let t = 0;
  let events = Array.from({ length: count }, (_, i) => ({
    t: (t += i === 0 && iteration % 2 === 0 ? 0 : random() * 2 + 0.1),
    bpm: rn(381) + 20,
    kind: rn(4),
  }));
  const arr = [origin, meter, bars, bpm, ...events.flatMap((e) => [e.t, e.bpm, e.kind])];
  mem(grid, arr.length).set(arr);
  function elapsed(a, b) {
    if (a > b) return -elapsed(b, a);
    let at = a,
      rate = bpm,
      total = 0;
    for (const e of events) {
      if (e.t >= b) break;
      if (e.t > a) {
        total += (e.t - at) * (rate / 60);
        at = e.t;
      }
      rate = e.bpm;
    }
    return total + (b - at) * (rate / 60);
  }
  function shift(t, beats) {
    if (elapsed(0, t) + beats < 0) return -2;
    if (elapsed(t, 86400) < beats) return -3;
    let a = 0,
      b = 86400;
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      if (elapsed(t, m) < beats) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }
  const program = [64];
  const expected = [];
  for (let i = 0; i < 64; i++) {
    const kind = 4 + rn(6);
    let pos = random() * 100,
      offset = 0;
    if (kind > 6) {
      pos = rn(12);
      offset = (random() - 0.5) * 100;
      const matches = events.filter((e) => e.kind === kind - 6);
      const event = pos ? matches[pos - 1] : matches.at(-1);
      expected.push(event ? shift(event.t, offset) : -1);
    } else {
      const k = kind === 4 ? 1 : kind === 5 ? meter : meter * bars;
      expected.push(shift(origin, pos * k));
    }
    program.push(kind, pos, 1, 1, 0, 0, 1, 1, offset);
    const q = (random() - 0.1) * 180;
    const b = wasm.mleko_grid_position(grid, arr.length, q, 0);
    const s = wasm.mleko_grid_position(grid, arr.length, b, 1);
    assert(Math.abs(b - elapsed(origin, q)) < 1e-8);
    inverse = Math.max(inverse, Math.abs(s - q));
  }
  mem(raw, program.length).set(program);
  assert.equal(wasm.mleko_style_resolve(raw, program.length, grid, arr.length, out, 67), 64);
  for (const [i, x] of mem(out, 64).entries()) {
    const diff = Math.abs(x - expected[i]);
    assert(diff < 1e-8);
    worst = Math.max(worst, diff);
    frames++;
  }
}
assert(inverse < 1e-8);
console.log(JSON.stringify({ frames, worst, inverse }));
