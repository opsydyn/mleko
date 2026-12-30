import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalysis } from '../../weave/src/analysis.mjs';
import { createWeave } from '../../weave/src/weave.mjs';
import { createBank } from '../../weave/src/bank.mjs';
import { decodeAudio } from '../../weave/src/decode.mjs';
import { compile, engine, read, score as text, wasm } from './engine.mjs';

const analysis = createAnalysis(wasm),
  weave = createWeave(wasm),
  bank = createBank(analysis);
const plan = compile(text);
const song = {
  left: Float32Array.from({ length: 220507 }, (_, i) => ((i % 173) - 86) / 68),
  right: Float32Array.from({ length: 220507 }, (_, i) => ((i % 31) - 15) / 16),
  frames: 220507,
  rate: 44100,
};
const items = bank.prepare(song, plan);
test('all nine placements survive original names, UTF-8 titles and inline comments', () => {
  let src = text.replaceAll('pearls', 'gems').replace('Taffeta', '🪡 Taffeta');
  for (let i = 0; i < 9; i++) {
    src = bank.place(src, compile(src), i, 911 + i);
    src = src.replace(
      'place(gems, key: ' + (i + 1) + ',',
      'place(gems, key: ' + (i + 1) + ', #  key: 4, at: 99samples 📌\n    '
    );
  }
  assert.deepEqual(
    compile(src).positions,
    Array.from({ length: 9 }, (_, i) => 911 + i)
  );
  const next = bank.place(src, compile(src), 3, 40584);
  assert.equal(next, src.replace('914samples', '40584samples'));
  const update = bank.prepare(song, compile(next));
  assert.equal(update[3].at, 40584);
  const old = update[2];
  const edit = bank.prepare(song, compile(src), update);
  assert.equal(old, edit[2]);
  assert.equal(edit[3].at, 914);
});
test('short tracks, boundaries and positions beyond the last permitted start', () => {
  assert.equal(items.length, 9);
  assert.equal(items[0].at, 0);
  assert.equal(items[8].at + items[8].length, song.frames);
  const custom = compile(bank.place(text, plan, 1, 4294967295));
  assert.equal(bank.prepare(song, custom)[1].at, song.frames - items[0].length);
  for (const n of [1, 2, 32, 3000, 66000]) {
    const a = new Float32Array(n);
    const clips = bank.prepare({ frames: n, left: a, right: a, rate: 48000 }, plan);
    assert.ok(clips.every((f) => f.length > 0 && f.length + f.at <= n));
    if (n >= 16) assert.equal(new Set(clips.map((f) => f.at)).size, 9);
  }
});
test('CSV and unfaded stereo float WAV round-trip decoded samples above full scale', async () => {
  const rows = bank
    .csv({ ...song, items })
    .trim()
    .split('\r\n');
  assert.equal(rows.length, 10);
  for (let i = 0; i < 9; i++) {
    const f = items[i],
      values = rows[i + 1].split(',').map(Number);
    assert.deepEqual(values.slice(0, 8), [
      i + 1,
      song.rate,
      f.at,
      f.length,
      f.corr,
      100 * f.ratio,
      f.fold,
      f.peak,
    ]);
    const file = await decodeAudio(bank.wav(song, f));
    assert.equal(file.rate, song.rate);
    for (const c of ['left', 'right'])
      assert.deepEqual(file[c], song[c].slice(f.at, f.at + f.length));
  }
});
test('Blood mesh changes with bindings, phase, monitor and thread count, without heap growth', () => {
  const f = items[3],
    g = weave.shape(plan, f, 'stereo');
  const borrowed = weave.draw(g.data, plan.threads);
  assert.equal(borrowed.length, 92 * 288 * 4);
  const base = borrowed.slice(),
    memory = wasm.memory.buffer.byteLength;
  const mono = weave.shape(plan, f, 'mono'),
    side = weave.shape(plan, f, 'side');
  assert.ok(mono.front > 0 && mono.back === 0 && side.front === 0 && side.back > 0);
  const alt = weave.shape(
    compile(
      text.replace('field.midEnergy', 'field.level').replace('field.sideEnergy', 'field.midEnergy')
    ),
    f,
    'stereo'
  );
  for (const data of [mono.data, side.data, alt.data]) {
    const mesh = weave.draw(data, plan.threads);
    assert.ok(mesh.every(Number.isFinite));
    assert.notDeepEqual(base, mesh);
  }
  const fixed = weave.draw(g.data, 24, 0, false).slice();
  assert.deepEqual(weave.draw(g.data, 24, 0.45, false), fixed);
  assert.notDeepEqual(weave.draw(g.data, 24, 0.45, true), fixed);
  assert.throws(() => weave.draw(g.data, 145));
  for (let i = 0; i < 100; i++) weave.draw(g.data, 144, (i % 49) / 49);
  assert.equal(wasm.memory.buffer.byteLength, memory);
});
test('raised cosine only touches edges, including maximum and very short windows', () => {
  for (const [frames, count] of [
    [1, 240],
    [2, 1],
    [9, 0],
    [11, 8],
    [88200, 220],
    [153600, 19200],
  ]) {
    const out = new Float32Array(frames).fill(1);
    weave.fade(out, count);
    const n = Math.min(count, Math.floor(frames / 2));
    for (let i = 0; i < frames; i++) {
      const k = Math.min(i, frames - i - 1);
      const expected = k < n ? 0.5 - 0.5 * Math.cos((Math.PI * k) / n) : 1;
      assert.ok(Math.abs(out[i] - expected) < 1e-7);
    }
  }
});

test('stage and Weave workspaces survive memory growth and score previews', async () => {
  const active = engine.compile(await read('Ice.mleko'));
  assert.equal(active.kind, 'stage');
  const sample = 48000;
  const state = engine.frame(sample).slice();
  const stage = engine.mesh(48).slice();
  const fabric = weave.shape(plan, items[3], 'stereo');
  const cloth = weave.draw(fabric.data, plan.threads).slice();
  wasm.memory.grow(1);
  assert.deepEqual(engine.frame(sample), state);
  const preview = engine.check(text);
  assert.equal(preview.kind, 'weave');
  assert.deepEqual(bank.prepare(song, preview.weave), items);
  assert.deepEqual(weave.draw(fabric.data, preview.weave.threads), cloth);
  assert.equal(engine.current, active);
  assert.deepEqual(engine.mesh(48), stage);
});

test('editing pearls in a hybrid keeps the original Milk and stage source intact', async () => {
  const midway = await read('Midway.mleko');
  const prefix = midway.slice(0, midway.lastIndexOf('}')) + '  # 🧶\r\n  ';
  const source = prefix + text.slice(text.indexOf('let field'));
  const hybrid = engine.check(source);
  assert.equal(hybrid.kind, 'hybrid', hybrid.message);
  assert.equal(hybrid.weave.memory, 'pearls');
  const placed = bank.place(source, hybrid.weave, 6, 105);
  const pinned = engine.check(placed);
  assert.equal(pinned.kind, 'hybrid', pinned.message);
  assert.equal(pinned.weave.positions[6], 105);
  const changed = bank.configure(placed, pinned.weave, { beats: 0, transients: 0, width: 3 });
  const updated = engine.check(changed);
  assert.equal(updated.kind, 'hybrid', updated.message);
  assert.equal(updated.weave.discovery.width, 3);
  const reset = bank.unplace(changed, updated.weave, 6);
  assert.equal(
    reset,
    source.replace('beats: 1, transients: 1, width: 1', 'beats: 0, transients: 0, width: 3')
  );
});
