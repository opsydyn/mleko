import test from 'node:test';
import assert from 'node:assert/strict';
import { createTakeModel } from '../src/takes.mjs';

const model = createTakeModel();
const e = model.tap(0, 9, 0.06);
const doc = { format: 'mleko.take', version: 1, events: [e] };
const read = object => model.read(JSON.stringify(object));

test('a take travels without the recording, source path or tempo', () => {
  const bundle = Function('return (' + createTakeModel.toString() + ')')()();
  const events = [e, model.tap(0, 5, 1), model.tap(256, 1, 0.01)];
  assert.deepEqual(bundle.read(model.write(events)), events);
  assert.deepEqual(JSON.parse(bundle.write([e])), doc);
  assert.equal(model.tap(0.253249, 4, 0.6519).beat, 0.25325);
  assert.equal(model.tap(0.253249, 4, 0.6519).pressure, 0.652);
  assert.throws(() => model.write([{ ...e, source: 'secret.mp3' }]));
  assert.throws(() => read({ ...doc, path: '../secret.wav' }));
});

test('reject invalid and oversized inputs before changing a performance', () => {
  for (const bad of [null, [], 'x', {}, { ...doc, version: 2 },
    { ...doc, format: 'other' }, { ...doc, events: [] },
    { ...doc, events: [model.tap(2, 1, 1), e] },
    { ...doc, events: new Array(257).fill(e) }]) assert.throws(() => read(bad));
  for (const bad of [{ beat: -1 }, { beat: 257 }, { beat: '1' },
    { pressure: 0 }, { pressure: 1.1 }, { pressure: NaN }, { pressure: Infinity },
    { key: 1.5 }, { key: 10 }, { key: 0 }]) {
    assert.throws(() => read({ ...doc, events: [{ ...e, ...bad }] }));
  }
  assert.throws(() => model.read('bad'));
  assert.throws(() => model.read(' '.repeat(65536) + JSON.stringify(doc)));
  assert.equal(read({ ...doc, events: new Array(256).fill(e) }).length, 256);
});

test('replay uses the destination tempo map and preserves offsets across loops', () => {
  const grid = {
    beatAt: t => t < 2 ? t * 2 - 0.5 : 3.5 + t - 2,
    secondsAt: b => b < 3.5 ? (b + 0.5) / 2 : 2 + b - 3.5
  };
  const time = model.clock(grid, 4);
  const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-10);
  for (let k = -500; k < 500; k++) {
    close(time.secondsAt(time.beatAt(k / 13)), k / 13);
    close(time.beatAt(time.secondsAt(k / 13)), k / 13);
  }
  const taps = [e, model.tap(0.5, 2, 1), model.tap(2.5, 4, 1), model.tap(3, 5, 1)];
  assert.deepEqual(model.plan(taps, time, 1.5).map(x => x.at), [1.75, 2, 4, 4.25]);
  const same = model.clock({ beatAt: t => t, secondsAt: b => b }, 1);
  assert.deepEqual(model.plan(taps, same, 1.5).map(x => x.at), [2, 2.5, 4.5, 5]);
  assert.throws(() => model.clock(grid, 0));
});

