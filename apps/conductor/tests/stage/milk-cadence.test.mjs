import test from 'node:test';
import assert from 'node:assert/strict';
import { makeStageCadence } from '../../src/milk/cadence.mjs';
import { makeStageAudit } from '../../src/milk/audit.mjs';

test('60 Hz paired presentation on 60, 120 and 144 Hz screens, no catch-up burst', async () => {
  for (const hz of [60, 120, 144]) {
    const clock = makeStageCadence();
    const seen = [];
    for (let i = 0; i <= hz * 3; i++) {
      if (clock.advance((i * 1000) / hz)) {
        const sample = i;
        clock.submit(
          Promise.resolve((show) => {
            assert.ok(show);
            seen.push(sample);
            return true;
          }),
          () => assert.equal(seen.at(-1), sample)
        );
        await Promise.resolve();
      }
    }
    assert.equal(seen.length, 180);
    assert.equal(clock.stats().missed, 0);
    clock.advance(3500);
    assert.equal(clock.stats().missed, 29);
    assert.equal(seen.length, 181);
    assert.equal(clock.advance(3501), false);
  }
});

test('out-of-order completion cannot separate paired layers, seek recycles both jobs', async () => {
  const clock = makeStageCadence();
  const a = Promise.withResolvers(),
    b = Promise.withResolvers();
  let recycled = 0;
  const no = () => assert.fail('obsolete frame presented');
  assert.ok(clock.advance(0));
  clock.submit(a.promise, no);
  assert.ok(clock.advance(17));
  clock.submit(b.promise, no);
  const discard = (shown) => {
    assert.equal(shown, false);
    recycled++;
  };
  b.resolve(discard);
  await Promise.resolve();
  assert.equal(clock.advance(34), false);
  clock.reset();
  a.resolve(discard);
  await Promise.resolve();
  assert.equal(recycled, 2);
  assert.equal(clock.stats().pending, 0);
  assert.ok(clock.advance(36));
  clock.submit(
    Promise.resolve(() => false),
    no
  );
  await Promise.resolve();
  clock.advance(55);
  assert.equal(clock.stats().frames, 0);
});

// A pre-window pair can complete during the first interval. Observe fences
// through the end of the last interval as well, without blocking the GL queue.
function measure({
  device = 'Test Intel GPU',
  miss = false,
  slow = false,
  wrongSize = false,
} = {}) {
  let stamp = 0,
    issued = 0,
    freed = 0;
  const gl = {
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
    getParameter: () => device,
    drawingBufferWidth: 1920,
    drawingBufferHeight: 1080,
    isContextLost: () => false,
    fenceSync: () => ++issued,
    flush() {},
    deleteSync() {
      freed++;
    },
    clientWaitSync: () => (slow ? 2 : 1),
    TIMEOUT_EXPIRED: 2,
    WAIT_FAILED: 0,
  };
  const display = {
    id: 'milkStage',
    width: 1920,
    height: 1080,
    dataset: { feedback: '771x434', section: 'drop' },
  };
  const theatre = { ...display, id: 'theatre', getContext: () => gl };
  const build = Function('performance', 'document', 'return (' + makeStageAudit.toString() + ')');
  const audit = build({ now: () => stamp }, { hidden: false })([display, theatre], 1, 1);
  let report;
  for (let i = 0; i < 270 && !report; i++) {
    stamp = (i * 1000) / 60;
    if (i === 80 && miss) continue;
    if (i === 90 && wrongSize) theatre.width = 1280;
    report = audit.update({ frames: i + 1, slot: i }, stamp / 1000, stamp / 1000, 30);
  }
  assert.equal(freed, issued);
  return report;
}
test('hardware timing gate tests actual intervals, frame sizes and signalled fences', () => {
  const perfect = measure();
  assert.equal(perfect.passed, true);
  assert.equal(perfect.completedInWindow, 60);
  assert.equal(perfect.pairedFrames, 60);
  assert.equal(perfect.carried, 1);
  for (const device of [
    'ANGLE SwiftShader',
    'unknown',
    'Mesa llvmpipe',
    'Microsoft Basic Render Driver',
  ]) {
    assert.equal(measure({ device }).passed, false);
  }
  for (const settings of [{ miss: true }, { slow: true }, { wrongSize: true }])
    assert.equal(measure(settings).passed, false);
});

test('slow software devices present on completion without waiting an extra refresh', async () => {
  const events = [];
  const clock = makeStageCadence(() => events.push('pair'));
  clock.reset(true);
  assert.ok(clock.advance(0));
  const pending = Promise.withResolvers();
  clock.submit(pending.promise, () => events.push('actors'));
  assert.equal(clock.advance(16.7), false);
  pending.resolve((show) => {
    if (show) events.push('milk');
    return show;
  });
  await Promise.resolve();
  assert.deepEqual(events, ['milk', 'actors', 'pair']);
  assert.equal(clock.stats().pending, 0);
  assert.equal(clock.advance(17), false);
  assert.ok(clock.advance(200));
  assert.equal(clock.stats().missed, 10);
});
