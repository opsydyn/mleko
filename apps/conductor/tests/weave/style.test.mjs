import test from 'node:test';
import assert from 'node:assert/strict';
import { createBank } from '../../weave/src/bank.mjs';
import { createDiscovery } from '../../weave/src/discovery.mjs';
import { wasm } from './engine.mjs';

const bank = createBank();
const neutral = {
  other: 1,
  trance: 0,
  techno: 0,
  metal: 0,
  pulse: 0,
  bass: 0,
  width: 0,
  brightness: 0,
};
const columns = ['level', 'bass', 'mid', 'treble', 'side', 'peak', 'offset'];
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + ' vs ' + y);

// Compact numeric feature rows only. There are deliberately no PCM buffers
// to force the scanner to reuse the existing discovery measurements.
function fixture(rate, frames) {
  const hop = Math.round(rate / 200);
  const count = Math.ceil(frames / hop);
  const f = { count, hop };
  for (const column of columns) f[column] = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    f.level[i] = 0.04;
    f.peak[i] = 0.38;
    f.bass[i] = 0.01;
    f.mid[i] = 0.02;
    f.treble[i] = 0.01;
    f.side[i] = (0.01 * i) / count;
    f.offset[i] = i % Math.min(hop, frames - i * hop);
  }
  return { song: { rate, frames }, f };
}

test('Style windows use all seven native hop columns, reuse discovery and keep sample time across blocks', async () => {
  for (const rate of [3099, 44100, 48000, 384000]) {
    const { song, f } = fixture(rate, Math.round(15.125 * rate));
    const duration = song.frames / song.rate;
    let scans = 0,
      calls = 0;
    const discovery = createDiscovery(
      {
        ...wasm,
        mleko_infer_style(ptr, length, hz, output, capacity) {
          const time = Math.min(calls++, duration);
          const centre = Math.min(f.count - 1, Math.round(time * hz));
          const first = Math.max(0, centre - Math.round(3 * hz));
          const end = Math.min(f.count, centre + Math.round(3 * hz));
          assert.equal(hz, rate / f.hop);
          assert.equal(length, 7 * (end - first));
          assert.ok(length > 0 && length <= 1600 * 7);
          const rows = new Float64Array(wasm.memory.buffer, ptr, length);
          for (const row of [first, centre, end - 1])
            for (const [k, name] of columns.entries())
              assert.equal(rows[(row - first) * 7 + k], f[name][row]);
          const t = time / duration;
          new Float64Array(wasm.memory.buffer, output, capacity).set([
            1 - t,
            0,
            0,
            t,
            0.3,
            0.4,
            0.5,
            0.6,
          ]);
          return 8;
        },
      },
      {
        scan() {
          scans++;
          return f;
        },
      }
    );
    song.discovery = await discovery.scan(song);
    const provider = bank.signals(song);
    const { styles } = provider;
    assert.equal(scans, 1);
    assert.equal(calls, Math.ceil(duration) + 1);
    assert.equal(styles.length, calls);
    assert.ok(Object.isFrozen(styles) && styles.every(Object.isFrozen));
    assert.equal(styles, bank.signals(song).styles);
    assert.equal(styles.at(-1).time, duration);
    assert.equal(provider.styleAt(0).other, 1);
    assert.equal(provider.styleAt(duration).metal, 1);
    assert.deepEqual(provider.styleAt(9), {
      ...neutral,
      other: 1 - 9 / duration,
      metal: 9 / duration,
      pulse: 0.3,
      bass: 0.4,
      width: 0.5,
      brightness: 0.6,
    });
    assert.equal(calls, styles.length);
  }
});

test('Style interpolation is smooth, seek-independent and bounded across a partial final second', () => {
  const styles = [
    { time: 0, ...neutral },
    { time: 1, ...neutral, other: 0, techno: 1, pulse: 1 },
    { time: 1.5, ...neutral, other: 0, trance: 1, width: 1 },
  ];
  const { styleAt } = bank.signals({ rate: 48000, frames: 72000, discovery: { styles } });
  const first = styleAt(-1);
  assert.deepEqual(first, neutral);
  assert.equal(first, styleAt(0));
  const mix = styleAt(0.25);
  assert.equal(mix.techno, 0.15625);
  assert.equal(mix.other + mix.techno, 1);
  assert.equal(mix.pulse, mix.techno);
  assert.ok(Object.isFrozen(mix));
  assert.equal(styleAt(1).techno, 1);
  assert.equal(styleAt(1.25).trance, 0.5);
  assert.equal(styleAt(1.25).pulse, 0.5);
  assert.equal(styleAt(1.25).width, 0.5);
  assert.equal(styleAt(50).trance, 1);
  assert.deepEqual(styleAt(0.25), mix);
  assert.throws(() => styleAt(NaN), /finite/);
});

test('Silent, one-sample and legacy analyses give neutral endpoints independently of metadata', async () => {
  const { song, f } = fixture(48000, 1);
  const older = createDiscovery({ ...wasm, mleko_infer_style: undefined }, { scan: () => f });
  song.discovery = await older.scan(song);
  assert.equal(song.discovery.styles, undefined);
  song.genre = 'metal';
  assert.deepEqual(bank.signals(song).styleAt(0), neutral);
  f.level.fill(0);
  f.peak.fill(0);
  song.discovery = await createDiscovery(wasm, { scan: () => f }).scan(song);
  const { styles, styleAt } = bank.signals(song);
  assert.deepEqual(
    styles.map((s) => s.time),
    [0, 1 / 48000]
  );
  assert.deepEqual(styleAt(0.01), neutral);
});

test('Shared Blood workspace preserves acoustic weights and pearl candidates across overlapping scans', async () => {
  assert.equal(typeof wasm.mleko_infer_style, 'function');
  const { song, f } = fixture(44100, 44100 * 21);
  f.level.fill(0, 0, 1800);
  for (const key of columns) f[key].fill(0, 0, 1800);
  const source = { scan: () => f };
  const withStyles = createDiscovery(wasm, source);
  const older = createDiscovery({ ...wasm, mleko_infer_style: undefined }, source);
  const before = wasm.memory.buffer.byteLength;
  const [a, b, base] = await Promise.all([
    withStyles.scan(song),
    withStyles.scan(song),
    older.scan(song),
  ]);
  assert.deepEqual(a.styles, b.styles);
  assert.deepEqual(a.events, base.events);
  assert.deepEqual(a.activity, base.activity);
  assert.equal(before, wasm.memory.buffer.byteLength);
  const { styleAt } = bank.signals({ ...song, discovery: a });
  assert.equal(styleAt(0).other, 1);
  assert.ok(styleAt(18).width > 0);
  for (let i = 0; i < 200; i++) {
    const snapshot = styleAt(i * 0.105);
    assert.ok(Object.values(snapshot).every((v) => v >= 0 && v <= 1));
    near(snapshot.other + snapshot.trance + snapshot.techno + snapshot.metal, 1);
  }
});
