import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotionSource as parse } from '../src/motion-source.mjs';

const plain = 'at 0beat show(halo)';
const morph = 'at 1bar morph(iris, over: 3bar, twist: -0.5)';
const dynamics =
  'dynamics(inertia: 0.75, damping: 0.5, spring: 0.4, acceleration: continuous)';
const wrap = (...rows) =>
  'score "Glass" {\n  motion(ring) {\n    ' + rows.join('\n    ') + '\n  }\n}';
const fields = { inertia: 0.75, damping: 0.5, spring: 0.4, acceleration: 'continuous' };

test('one optional dynamics declaration never changes key indices or target lookup', () => {
  const bundled = Function('return (' + parse.toString() + ')')();
  for (const original of [
    wrap(plain, morph),
    wrap(plain, morph).replaceAll('\n', '\r\n').replaceAll('  ', '\t'),
    'score "Test" {motion(ring){' + plain + morph + '}}',
  ]) {
    const text = bundled(original).setDynamics({});
    const doc = bundled(text);
    const selected = (span) => text.slice(span.start, span.end);
    assert.equal(selected(doc.dynamicsSpan), dynamics);
    assert.deepEqual(doc.dynamics, fields);
    assert.deepEqual(doc.rows.map(selected), [plain, morph]);
    assert.deepEqual(doc.targets.map(selected), ['halo', 'iris']);
    assert.equal(doc.locate(text.indexOf('inertia')), -1);
    assert.equal(doc.locate(text.indexOf('twist')), 1);
    assert.equal(doc.setDynamics(fields), text);
    assert.equal(doc.setDynamics(null), original);
    assert.equal(
      doc.update(1, { momentum: 'reset' }),
      text.replace('-0.5)', '-0.5, momentum: reset)')
    );
    assert.equal(doc.remove(1).includes(dynamics), true);
    assert(!parse(doc.remove(1)).remove(0).includes(dynamics));
  }
});

test('dynamics edits keep other numeric spellings, comments, Unicode and CRLF', () => {
  const source =
    '\uFEFF' +
    wrap(
      '# 🪻 first track',
      'dynamics( # preserve\n      inertia: 0.7500002, damping: 0.500, # gentle\n      spring: 0.4, acceleration: continuous)',
      plain,
      morph
    ).replaceAll('\n', '\r\n');
  const doc = parse(source);
  assert.deepEqual(doc.dynamics, fields);
  assert.equal(doc.setDynamics(doc.dynamics), source);
  assert.equal(
    doc.setDynamics({ spring: 0.0025, damping: 1 }),
    source.replace('spring: 0.4', 'spring: 0.003').replace('0.500', '1')
  );
  const without = doc.setDynamics(null);
  assert.deepEqual(without.match(/#[^\r\n]*/g), source.match(/#[^\r\n]*/g));
  assert(!/(?<!\r)\n/.test(without));
  assert.equal(parse(without).dynamics, undefined);
  assert.equal(parse(without).setDynamics(null), without);
});

test('the editor isolates each named voice alongside the primary score', () => {
  const left = 'voice(luna, x: -0.5, y: 0.1, size: 0.5) { ' + dynamics + ' ' + morph + ' }';
  const right = 'voice(sol, x: 0.5, y: 0.2, size: 0.6) { ' + plain + ' }';
  const score =
    wrap(plain).slice(0, -1) + '# voice(luna){}\n  ' + left + '\n  ' + right + '\n}';
  const luna = parse(score, 'ring', 'luna');
  const sol = parse(score, 'ring', 'sol');
  assert.equal(score.slice(luna.span.start, luna.span.end), left);
  assert.equal(score.slice(sol.span.start, sol.span.end), right);
  assert.deepEqual(luna.dynamics, fields);
  assert.equal(sol.dynamics, undefined);
  assert.equal(parse(score).dynamics, undefined);
  assert.equal(luna.update(0, { target: 'halo' }), score.replace('iris', 'halo'));
  assert.equal(
    sol.setDynamics({}),
    score.replace(right, right.replace(plain, dynamics + ' ' + plain))
  );
  assert.equal(luna.setDynamics(null), score.replace(dynamics + ' ', ''));
  assert.equal(luna.remove(0), score.replace('  ' + left + '\n', ''));
  const added = parse(sol.insert(luna.rows[0]), 'ring', 'sol');
  assert.equal(added.rows.length, 2);
  assert.equal(added.rows[1].target, 'iris');
  assert.throws(() => parse(score, 'ring', 'missing'), /Unknown voice/);
  assert.throws(() => parse(score.replace('sol', 'luna'), 'ring', 'luna'), /Duplicate voice/);
});

test('dynamics accepts only bounded coefficients and continuous acceleration', () => {
  const doc = parse(wrap(morph));
  for (const field of ['inertia', 'damping', 'spring']) {
    for (const value of [-1, 1.01, '0', Infinity, NaN, true, undefined])
      assert.throws(() => doc.setDynamics({ [field]: value }), new RegExp(field));
    for (const value of [0, 0.123, 1])
      assert.equal(parse(doc.setDynamics({ [field]: value })).dynamics[field], value);
  }
  for (const patch of [{ colour: 'red' }, { acceleration: 'instant' }, false, []])
    assert.throws(() => doc.setDynamics(patch));
  for (const bad of [
    wrap(dynamics, dynamics, morph),
    wrap(morph, dynamics),
    wrap(dynamics.replace('0.75', '2'), morph),
    wrap(dynamics.replace('continuous', 'reset'), morph),
    wrap(dynamics.replace('inertia', 'spring'), morph),
  ])
    assert.throws(() => parse(bad));
  assert.throws(() => parse('score "X" {}').setDynamics({}), /motion key/);
});
