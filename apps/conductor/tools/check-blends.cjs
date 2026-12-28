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
const wire = alloc(604 * 8),
  input = alloc(32),
  output = alloc(32);
const mem = (p, n) => new Float64Array(wasm.memory.buffer, p, n);
let seed = 748973;
const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
function rn(n) {
  return Math.floor(random() * n);
}
function weights() {
  const a = Array.from({ length: 4 }, () => (rn(3) === 0 ? 0 : random() * 100));
  if (a.every((x) => x === 0)) a[0] = 1;
  return a;
}
function norm(a) {
  let s = a.reduce((s, x) => s + x, 0);
  return a.map((x) => x / s);
}
function mix(a, b, f) {
  return a.map((v, i) => v + (b[i] - v) * f);
}
function smooth(x) {
  return x * x * (3 - 2 * x);
}
let frames = 0,
  worst = 0;
for (let iteration = 0; iteration < 300; iteration++) {
  let keys = [],
    rules = [],
    t = random() * 4,
    count = rn(65);
  for (let i = 0; i < count; i++) {
    keys.push({
      kind: 0,
      time: t,
      weights: weights(),
      amount: random(),
      curve: rn(3),
      release: 0,
    });
    t += 0.001 + random() * 3;
  }
  for (let section = 1; section <= 3; section++)
    if ((count === 0 && section === 1) || random() < 0.65)
      rules.push({
        kind: section,
        time: 0,
        weights: weights(),
        amount: random(),
        curve: rn(65),
        release: rn(65),
      });
  let rows = keys.slice();
  for (const r of rules) rows.splice(rn(rows.length + 1), 0, r);
  const program = [
    rows.length,
    ...rows.flatMap((r) => [
      r.kind,
      r.time,
      ...r.weights.slice(1),
      r.weights[0],
      r.amount,
      r.curve,
      r.release,
    ]),
  ];
  mem(wire, 604).set(program);
  for (let frame = 0; frame < 100; frame++) {
    const time = frame < keys.length ? keys[frame].time : random() * (t + 2);
    const section = rn(4),
      duration = 0.001 + random() * 64,
      elapsed = duration * random();
    const base = norm(weights());
    mem(input, 4).set(base);
    let expected = base;
    let left = keys.findLast((k) => k.time <= time),
      right = keys.find((k) => k.time > time);
    if (left) {
      expected = mix(base, norm(left.weights), left.amount);
      if (right && left.curve !== 2) {
        let u = (time - left.time) / (right.time - left.time);
        if (left.curve === 1) u = smooth(u);
        expected = mix(expected, mix(base, norm(right.weights), right.amount), u);
      }
    }
    const overlay = rules.find((r) => r.kind === section);
    if (overlay) {
      const a = overlay.curve,
        b = overlay.release,
        k = Math.max(1, (a + b) / duration);
      const fade = smooth(
        Math.min(
          a === 0 ? 1 : (elapsed * k) / a,
          b === 0 ? 1 : ((duration - elapsed) * k) / b,
          1
        )
      );
      expected = mix(expected, norm(overlay.weights), overlay.amount * fade);
    }
    assert.equal(
      wasm.mleko_style_at(
        wire,
        program.length,
        time,
        section,
        elapsed,
        duration,
        input,
        4,
        output,
        4
      ),
      4
    );
    for (const [i, x] of mem(output, 4).entries()) {
      assert(x >= 0 && x <= 1);
      const delta = Math.abs(x - expected[i]);
      assert(delta < 1e-12);
      worst = Math.max(worst, delta);
    }
    frames++;
  }
}
console.log(JSON.stringify({ frames, worst }));
