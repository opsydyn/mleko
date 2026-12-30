import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRefrainSource } from '../src/refrain-source.mjs';

// The standalone bundle serialises this function without a module closure.
const parse = Function('return (' + createRefrainSource.toString() + ')')();
const score = (name) => readFileSync(new URL('../' + name + '.mleko', import.meta.url), 'utf8');
const defaults = { tempo: 0.3, key: 6, arrangement: 0.5 };
const variations = score('Variations');
const line = 'follow(tempo: 0.3, key: 6st, arrangement: 0.5)';
const enabled = variations.replace('    evolve {', '    ' + line + '\n    evolve {');

test('Follow can be inserted, updated and removed independently of evolution', () => {
  for (const original of [score('Refrain'), variations, enabled.replace('    ' + line + '\n', '')
      .replaceAll('  ', '\t').replaceAll('\n', '\r\n')]) {
    const before = parse(original);
    assert.equal(before.follow, undefined);
    assert.equal(before.setFollow(null), original);
    assert.equal(before.inputs.length, 5);
    const on = before.setFollow({});
    const after = parse(on);
    assert.equal(on.slice(after.follow.start, after.follow.end), line);
    assert.deepEqual(after.config.follow, defaults);
    assert.equal(after.inputs.length, 8);
    assert.equal(after.setFollow({}), on);
    assert.equal(after.setFollow(null), original);
    assert.equal(after.update({ mix: 0.2, follow: { key: 5 } }),
      on.replace('mix: 1, fade', 'mix: 0.2, fade').replace('6st', '5st'));
    if (original.includes('\r\n')) assert(!/(?<!\r)\n/.test(on));
  }
  assert.equal(parse(variations).setFollow({}), enabled);
  const created = parse(score('Ensemble')).update({follow: defaults}, 'song');
  assert.deepEqual(parse(created).config.follow, defaults);
});

test('Follow retains comments, number spelling and physical offsets across edits', () => {
  const raw = enabled.replace(line,
    'follow(tempo: 0.3000, # 🪡\r\n\tkey: 6 st, arrangement: 0.50)').replace('score ', '# 🌒\nscore ');
  const model = parse(raw);
  assert.equal(model.setFollow(defaults), raw);
  assert.equal(model.update({ follow: {key: 0, tempo: 0, arrangement: 1} }),
    raw.replace('6 st', '0 st').replace('0.3000', '0').replace('0.50)', '1)'));
  assert.equal(model.setFollow({arrangement: 1e-8}), raw.replace('0.50)', '0.00000001)'));
  const removed = model.setFollow(null);
  assert.deepEqual(removed.match(/#[^\r\n]*/g), raw.match(/#[^\r\n]*/g));
  assert(!parse(removed).follow);
});

test('Follow inputs are local to their policy and removal is explicit', () => {
  const model = parse(enabled);
  let doc = model;
  for (const target of Object.keys(model.targets)) {
    for (const input of ['tempo','transpose','arrangement'])
      doc = parse(doc.setTerm(target, input, -0.2));
  }
  assert.equal(doc.links.length, 21);
  assert.throws(() => doc.setFollow(null), /linked/i);
  assert.equal(doc.setFollow(null, true), variations);
  const only = enabled.slice(0, model.evolve.start) + 'evolve {\n' +
    '  turn <- tempo * 0.1turn + # 🌒\n    transpose * 0.2turn\n  }' + enabled.slice(model.evolve.end);
  const removed = parse(only).setFollow(null, true);
  assert(removed.includes('# 🌒'));
  assert(!parse(removed).evolve);
  assert(!parse(removed).follow);
  const mixed = enabled.replace('visits * 0.095turn', 'tempo * 0.095turn');
  const trimmed = parse(mixed).setFollow(null, true);
  assert(trimmed.includes('turn <- bass * 0.18turn'));
  for (const name of ['tempo','transpose','arrangement']) {
    assert.throws(() => parse(variations).setTerm('turn', name, 0.2));
    assert.throws(() => parse(variations.replace('visits * 0.095turn', name + ' * 0.095turn')));
  }
});

test('Follow rejects invalid units, ambiguous declarations and out-of-domain values', () => {
  const model = parse(enabled);
  for (const wrong of [
    '6', '6pad', '6.0st', '6.1st', '7st', '-1st', '1beat',
  ]) assert.throws(() => parse(enabled.replace('6st', wrong)));
  for (const text of [
    enabled.replace('tempo: 0.3', 'tempo: 0.51'), enabled.replace('arrangement: 0.5', 'arrangement: 1.01'),
    enabled.replace('arrangement: 0.5', 'arrangement: -0.01'),
    enabled.replace(line, line + ' ' + line), enabled.replace('gestures(', line + ' gestures('),
  ]) assert.throws(() => parse(text));
  for (const bad of [
    {key: '2'}, {key: 2.1}, {key: 7}, {tempo: NaN}, {tempo: Infinity}, {tempo: -1e-8},
    {tempo: 0.51}, {arrangement: 1.1}, {arrangement: 1e-10}, {transpose: 0.1}, true, [],
  ]) assert.throws(() => model.setFollow(bad));
});
