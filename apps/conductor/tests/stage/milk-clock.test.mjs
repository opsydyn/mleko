import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../../src/milk/clock.js', import.meta.url), 'utf8');
const interval = 1000 / 60;

// These deterministic checks exercise the scheduler itself. Live timings
// are measured separately with tools/soak-milk.py and the real browser clock.
function harness({ blocked = false, period = 60 } = {}) {
  let now = 0,
    serial = 0,
    audioOffset = 0,
    active = true;
  const timers = new Map(),
    frames = new Map();
  const schedule = (map, fn) => {
    map.set(++serial, fn);
    return serial;
  };
  const make = runInNewContext(source + '\nstartMilkClock', {
    performance: { now: () => now },
    requestAnimationFrame: (fn) => schedule(frames, fn),
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: (fn) => schedule(timers, fn),
    clearTimeout: (id) => timers.delete(id),
    Promise,
  });
  const canvas = { dataset: {} };
  const jobs = [],
    published = [],
    recycled = [];
  function produce(time, tick) {
    const { promise, resolve } = Promise.withResolvers();
    const complete = () =>
      resolve((display = true) => {
        if (display) {
          assert.equal(Number(canvas.dataset.tick), tick);
          published.push(tick);
        } else recycled.push(tick);
      });
    jobs.push({ tick, time, complete });
    if (!blocked) complete();
    return promise;
  }
  const clock = make(
    canvas,
    period,
    () => now / 1000 + audioOffset,
    produce,
    () => active
  );
  async function step(at, map = frames) {
    await Promise.resolve();
    now = at;
    const calls = [...map.values()];
    map.clear();
    for (const fn of calls) fn(at);
    await Promise.resolve();
  }
  return {
    clock,
    canvas,
    jobs,
    published,
    recycled,
    frames,
    timers,
    step,
    deadline: (at) => step(at, timers),
    audio: (s) => (audioOffset = s),
    show: (v) => (active = v),
  };
}

test('120 Hz callbacks publish only 60 distinct scheduled images per second', async () => {
  const h = harness({ period: 1.75 });
  for (let n = 0; n < 360; n++) await h.step(5 * interval + (n * interval) / 2);
  assert.deepEqual(
    h.published,
    Array.from({ length: 180 }, (_, i) => i)
  );
  assert.equal(h.canvas.dataset.dropped, '0');
  assert.equal(h.jobs.length, 185);
  for (const { time } of h.jobs) assert.ok(time >= 0 && time < 1.75);
  assert.equal(h.jobs.filter(({ time }, i) => i && time < h.jobs[i - 1].time).length, 1);
  h.clock.stop();
  assert.equal(h.timers.size + h.frames.size, 0);
});

test('one missed animation callback is covered by the deadline timer', async () => {
  const h = harness();
  await h.step(5 * interval);
  await h.deadline(6 * interval + 4);
  await h.step(6 * interval + 5);
  await h.step(7 * interval);
  assert.deepEqual(h.published, [0, 1, 2]);
  assert.equal(h.canvas.dataset.dropped, '0');
  h.clock.stop();
});

test('pause retains queued images and resumes on the next tick without time debt', async () => {
  const h = harness();
  await h.step(5 * interval);
  assert.equal(h.clock.hold(), true);
  assert.equal(h.timers.size + h.frames.size, 0);
  await h.step(10000 + 5 * interval);
  h.audio(-10);
  h.clock.resume();
  await h.step(10000 + 6 * interval);
  assert.deepEqual(h.published, [0, 1]);
  assert.equal(h.canvas.dataset.dropped, '0');
  assert.equal(h.recycled.length, 0);
  h.clock.stop();
});

test('stalled producers are bounded and cancelled transfers cannot overwrite a new score', async () => {
  const h = harness({ blocked: true });
  for (let i = 0; i < 100; i++) await h.deadline(i * 35);
  assert.equal(h.jobs.length, 5);
  assert.equal(h.published.length, 0);
  h.jobs[0].complete();
  await h.step(3550);
  h.clock.stop();
  for (const job of h.jobs.slice(1)) job.complete();
  await Promise.resolve();
  assert.deepEqual(h.published, []);
  assert.deepEqual(h.recycled, [0, 1, 2, 3, 4]);
});

test('worker output can recover from a suspended tab without publishing stale frames', async () => {
  const h = harness();
  await h.step(5 * interval);
  h.show(false);
  await h.deadline(500);
  assert.deepEqual(h.published, [0]);
  h.show(true);
  await h.step(6 * interval + 1001);
  assert.equal(h.canvas.dataset.dropped, '60');
  assert.deepEqual(h.recycled, [1, 2, 3, 4, 5]);
  await h.deadline(6 * interval + 1004);
  assert.deepEqual(h.published, [0, 61]);
  h.clock.stop();
});

test('audio block jitter never becomes a backwards seek', async () => {
  const h = harness();
  for (let i = 0; i < 180; i++) {
    if (i === 22) h.audio(-0.03);
    if (i === 110) h.audio(0.012);
    await h.step((i + 5) * interval);
  }
  for (let i = 1; i < h.jobs.length; i++) {
    const dt = h.jobs[i].time - h.jobs[i - 1].time;
    assert.ok(dt > 0.016 && dt < 0.018);
  }
  h.clock.stop();
});

test('a 123 ms browser hiccup with late audio keeps every feedback step', async () => {
  const h = harness();
  const start = 5 * interval;
  await h.step(start);
  h.audio(-0.096);
  for (let i = 0; i < 24; i++) await h.deadline(start + 123 + i * 11);
  assert.deepEqual(
    h.published,
    Array.from({ length: 25 }, (_, n) => n)
  );
  assert.equal(h.canvas.dataset.dropped, '0');
  for (let i = 1; i < h.jobs.length; i++) assert.ok(h.jobs[i].time > h.jobs[i - 1].time);
  h.clock.stop();
});

test('suspending the audio graph and the tab together cannot rewind feedback', async () => {
  const h = harness();
  await h.step(5 * interval);
  h.audio(-1);
  await h.step(6 * interval + 1001);
  assert.equal(h.canvas.dataset.dropped, '60');
  assert.equal(h.jobs[6].tick, 61);
  for (let i = 1; i < h.jobs.length; i++) assert.ok(h.jobs[i].time > h.jobs[i - 1].time);
  h.clock.stop();
});
