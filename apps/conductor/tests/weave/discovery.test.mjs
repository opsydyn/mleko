import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalysis } from '../../weave/src/analysis.mjs';
import { createFeatures } from '../../weave/src/features.mjs';
import { createDiscovery } from '../../weave/src/discovery.mjs';
import { createBank } from '../../weave/src/bank.mjs';
import { compile, score, wasm } from './engine.mjs';

const scan = createDiscovery(wasm, createFeatures(wasm)),
  analyse = createAnalysis(wasm);
const bank = createBank(analyse, scan);
const standard = compile(score);
const only = (k) => ({ ...standard, discovery: { beats: 0, transients: 0, width: 0, [k]: 1 } });
function data(seconds, rate = 8000) {
  const frames = Math.max(1, Math.round(seconds * rate));
  return { frames, rate, left: new Float32Array(frames), right: new Float32Array(frames) };
}
async function picks(song, plan = standard) {
  song.discovery = await scan.scan(song);
  const items = bank.prepare(song, plan);
  assert.equal(items.length, 9);
  if (song.frames >= 16) assert.equal(new Set(items.map((x) => x.at)).size, 9);
  for (const f of items) {
    assert.ok(f.at >= 0 && f.at + f.length <= song.frames);
    if (f.reason.event != null)
      assert.ok(f.at <= f.reason.event && f.reason.event < f.at + f.length);
  }
  return items;
}
// Pure numeric test buffers, never played or encoded as audio.
test('digital silence and steady mono retain nine honest fallbacks, including one-frame inputs', async () => {
  for (const seconds of [0, 0.001, 0.012, 0.4, 8, 24]) {
    const song = data(seconds);
    const empty = await picks(song);
    assert.ok(empty.every((x) => x.reason.kind === 'fallback'));
    song.left.fill(0.2);
    song.right = song.left;
    const steady = await picks(song);
    assert.ok(steady.every((x) => x.reason.kind === 'fallback'));
  }
});
test('isolated off-grid impulses retain their exact sample, independent of gain and rate', async () => {
  for (const rate of [8000, 44100, 96000]) {
    for (const gain of [1, 1e-6]) {
      const song = data(15, rate),
        at = Math.round(6.719 * rate) + 7;
      song.left[at] = gain;
      song.right[at] = gain;
      const a = await picks(song);
      const events = a.filter((f) => f.reason.event != null);
      assert.equal(events.length, 1);
      assert.equal(events[0].reason.kind, 'transient');
      assert.equal(events[0].reason.event, at);
      assert.ok(events[0].at < at - rate * 0.005);
      assert.equal(song.left[at], Math.fround(gain));
    }
  }
});
test('steady pulse evidence follows local tempo through missing impulses and distinct tempos', async () => {
  const song = data(48);
  const marks = [];
  for (const [a, b, spacing] of [
    [0.25, 22, 0.5],
    [25.17, 47, 0.4],
  ]) {
    for (let j = 0; a + j * spacing < b; j++) {
      if (j % 13 === 7) continue;
      const index = Math.round((a + j * spacing) * song.rate) + 11;
      song.left[index] = song.right[index] = 0.5;
      marks.push(index);
    }
  }
  const y = await picks(song, only('beats'));
  assert.ok(y.every((f) => f.reason.kind === 'beat' && marks.includes(f.reason.event)));
  for (const tempo of [120, 150]) assert.ok(y.some((f) => Math.abs(f.reason.bpm - tempo) < 0.1));
  assert.ok(y.every((f) => [120, 150].some((t) => Math.abs(f.reason.bpm - t) < 0.1)));
  assert.ok(song.discovery.events.every((e) => !e.span));
});
test('isolated attacks with irregular spacing do not imply tempo', async () => {
  const song = data(17);
  for (const j of [3107, 13567, 32125, 47005, 74311, 87836, 119680, 131119])
    song.left[j] = song.right[j] = 1;
  const detection = await picks(song, only('beats'));
  assert.ok(detection.every((x) => x.reason.kind === 'fallback'));
});
test('full width reversal without a level change reports both directions with centred windows', async () => {
  const song = data(19, 44100),
    hop = Math.round(song.rate / 200),
    start = 1200 * hop,
    end = 2400 * hop;
  song.left.fill(0.25);
  song.right.fill(0.25);
  song.right.fill(-0.25, start, end);
  const found = (await picks(song, only('width'))).filter((x) => x.reason.span);
  assert.equal(found.length, 2);
  for (const [i, t] of [start, end].entries()) {
    const f = found[i],
      r = f.reason;
    assert.equal(r.event, t);
    assert.equal(r.kind, i === 0 ? 'widen' : 'narrow');
    assert.equal(f.at + Math.floor(f.length / 2), r.event);
    assert.equal(r.before, i);
    assert.equal(r.after, 1 - i);
  }
});
test('level jumps, silent boundaries and a static channel imbalance have no width events', async () => {
  const song = data(17);
  for (let i = 0; i < song.frames; i++) {
    const v = i < 30000 ? 0.01 : i < 56000 ? 0.5 : i < 93000 ? 0 : 0.1;
    song.left[i] = v;
    song.right[i] = v * 0.25;
  }
  assert.ok((await picks(song, only('width'))).every((f) => !f.reason.span));
});
test('changing focus edits the typed score, retaining comments, manual frames and unpin behaviour', async () => {
  const song = data(34);
  for (let j = 1700; j < song.frames; j += 4000) song.left[j] = song.right[j] = 1;
  const rows = await picks(song, only('beats'));
  const pinned = rows[3].at;
  let src = score.replace('beats: 1', 'beats: # 🎧 width: 0\n   1').replaceAll('pearls', 'pearls2');
  src = bank.place(src, compile(src), 0, pinned);
  src = bank.configure(src, compile(src), only('beats').discovery);
  assert.ok(src.includes('# 🎧 width: 0'));
  const next = compile(src);
  assert.deepEqual(next.discovery, only('beats').discovery);
  const after = bank.prepare(song, next);
  assert.equal(after[0].reason.kind, 'manual');
  assert.equal(after[0].at, pinned);
  assert.equal(new Set(after.map((f) => f.at)).size, 9);
  assert.deepEqual(
    bank.prepare(song, compile(src)).map((f) => f.at),
    after.map((f) => f.at)
  );
  const auto = compile(bank.unplace(src, next, 0));
  assert.ok(auto.ok);
  assert.ok(auto.positions.every((x) => x === null));
  assert.deepEqual(
    bank.prepare(song, auto).map((f) => f.at),
    rows.map((f) => f.at)
  );
});
test('legacy scores can opt in while explicit zero weights retain even spacing', async () => {
  const old = score.replace(/  discover\([^\n]+/, '');
  const song = data(18);
  song.left[41189] = 1;
  const legacy = await picks(song, compile(old));
  assert.ok(legacy.every((f) => f.reason.kind === 'even'));
  const edited = bank.configure(old, compile(old), standard.discovery);
  assert.ok(compile(edited).ok);
  assert.ok(bank.prepare(song, compile(edited)).some((f) => f.reason.kind === 'transient'));
  const even = bank.configure(edited, compile(edited), { beats: 0, transients: 0, width: 0 });
  assert.deepEqual(
    bank.prepare(song, compile(even)).map((f) => f.at),
    legacy.map((f) => f.at)
  );
});
test('the same data has deterministic suggestions for concurrent scans, without WASM heap growth', async () => {
  const song = data(115, 24000);
  for (let i = 1200; i < song.frames; i += 9100) song.left[i] = song.right[i] = 0.6;
  const bytes = wasm.memory.buffer.byteLength;
  const a = await Promise.all([scan.scan(song), scan.scan(song)]);
  assert.deepEqual(a[0].events, a[1].events);
  assert.equal(wasm.memory.buffer.byteLength, bytes);
  const progress = [];
  await assert.rejects(
    scan.scan(song, (x) => {
      progress.push(x);
      if (x > 0) throw Error('replaced');
    }),
    /replaced/
  );
  assert.equal(progress[0], 0);
});
test('a repeating phrase at another gain is downweighted when different attacks exist', async () => {
  const song = data(100);
  // Same repeated rectangular impulse pattern, plus smaller hits with
  // distinct neighbourhoods. A level-only selector would pick duplicates.
  for (let i = 0; i < 10; i++) {
    const k = i * 80000 + 8000;
    song.left[k] = song.right[k] = i % 2 ? 0.5 : 1;
    const at = k + 32000;
    song.left[at] = song.right[at] = 0.42;
    song.left[at + 400 + i * 240] = song.right[at + 400 + i * 240] = 0.28;
  }
  const list = await picks(song, only('transients'));
  const duplicates = list.filter((f) => f.reason.event % 80000 === 8000);
  assert.equal(duplicates.length, 1);
});
