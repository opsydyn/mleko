import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMotionSource as parse } from '../src/motion-source.mjs';

const empty = 'score "Test" {\n}';
const wrap = (action) =>
  'score "Test" {\n  motion(ring) {\n    at 1phrase ' + action + '\n  }\n}';
const morph = {
  time: 1,
  unit: 'phrase',
  kind: 'morph',
  target: 'iris',
  over: 2,
  durationUnit: 'bar',
  twist: -0.78,
};
const action = 'morph(iris, over: 2bar, twist: -0.78';
const plain = ({ start, end, ...row }) => row;

test('momentum modes survive creation, visual changes and removal in the bundled editor', () => {
  const bundled = Function('return (' + parse.toString() + ')')();
  const legacy = wrap(action + ')');
  assert.equal(bundled(empty).insert(morph), legacy);
  assert.deepEqual(plain(bundled(legacy).rows[0]), morph);
  for (const momentum of ['carry', 'reset']) {
    const source = wrap(action + ', momentum: ' + momentum + ')');
    const changed = bundled(legacy).update(0, { momentum });
    assert.equal(changed, source);
    assert.equal(bundled(empty).insert({ ...morph, momentum }), source);
    const doc = bundled(changed);
    assert.deepEqual(plain(doc.rows[0]), { ...morph, momentum });
    assert.equal(doc.locate(changed.indexOf(momentum)), 0);
    assert.equal(doc.update(0, { momentum }), source);
    assert.equal(doc.update(0, { momentum: undefined }), legacy);
    assert.equal(doc.remove(0), empty);
    const show = doc.update(0, { kind: 'show' });
    assert.equal(show, wrap('show(iris)'));
    assert.equal(bundled(show).update(0, { ...morph, momentum }), source);
    const retimed = doc.update(0, { unit: 'drop', occurrence: 'last', offset: -3 });
    assert.equal(retimed, source.replace('at 1phrase', 'before drop(last) by 3beat'));
  }
});

test('editing momentum patches only its own tokens and retains comments on both sides', () => {
  const legacy = '\uFEFF' + wrap(action + '0 # tail 🌀\n    )').replaceAll('\n', '\r\n');
  const added = parse(legacy).update(0, { momentum: 'carry', twist: 0.78 });
  assert.equal(added, legacy.replace('-0.780', '0.780, momentum: carry'));
  assert.equal(parse(added).update(0, { momentum: undefined, twist: -0.78 }), legacy);
  const inline = added.replace(
    'momentum: carry',
    'momentum # hint\r\n : # velocity\r\n carry'
  );
  const reset = parse(inline).update(0, { momentum: 'reset', target: 'bloom' });
  assert.equal(reset, inline.replace('carry', 'reset').replace('iris', 'bloom'));
  for (const patch of [{ momentum: undefined }, { kind: 'show' }]) {
    const changed = parse(reset).update(0, patch);
    assert.deepEqual(changed.match(/#[^\r\n]*/g), inline.match(/#[^\r\n]*/g));
    assert(!/(?<!\r)\n/.test(changed));
    assert(!Object.hasOwn(parse(changed).rows[0], 'momentum'));
  }
});

test('carry and reset are the only legal values, only after morph twist', () => {
  const doc = parse(wrap(action + ')'));
  for (const momentum of ['', 'Carry', 'smooth', '1', 1, null, false, {}, 'carry, twist: 2']) {
    assert.throws(() => doc.update(0, { momentum }), /momentum/);
    assert.throws(() => parse(empty).insert({ ...morph, momentum }), /momentum/);
    assert.throws(() => parse(wrap(action + ', momentum: ' + momentum + ')')));
  }
  for (const bad of [
    action + ', momentum: carry, momentum: reset)',
    'morph(iris, over: 2bar, momentum: carry, twist: 0)',
    'morph(iris, over: 2bar, momentum: carry)',
    'show(iris, momentum: carry)',
    'abstract(to: 0.4, over: 1beat, momentum: reset)',
    'reassemble(iris, over: 2beat, momentum: carry)',
    'explode(into: iris, count: 40, spread: 1, over: 2beat, momentum: carry)',
  ])
    assert.throws(() => parse(wrap(bad)));
  assert.throws(() => parse(wrap('show(iris)')).update(0, { momentum: 'carry' }));
});

test('legacy Continuum keys can opt into carry one at a time without unrelated changes', () => {
  const original = readFileSync(new URL('../Continuum.mleko', import.meta.url), 'utf8');
  const doc = parse(original);
  for (const [i, row] of doc.rows.entries()) {
    if (row.kind !== 'morph') continue;
    assert(!Object.hasOwn(row, 'momentum'));
    const changed = doc.update(i, { momentum: 'carry' });
    assert.equal(
      changed,
      original.slice(0, row.end - 1) + ', momentum: carry' + original.slice(row.end - 1)
    );
    assert.equal(parse(changed).update(i, { momentum: undefined }), original);
  }
});
