import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlendSource as parse } from '../src/blend-source.mjs';

const mix = { trance: 42, techno: 15, metal: 0, neutral: 43, amount: 0.9 };
const key = (time, unit) => ({
  kind: 'at',
  ...mix,
  curve: 'smooth',
  time,
  ...(unit ? { unit } : {}),
});
const anchor = (unit, occurrence, offset = 0) => ({
  kind: 'at',
  ...mix,
  curve: 'smooth',
  unit,
  occurrence,
  offset,
});
const rule = (kind) => ({ kind, ...mix, attack: 1, release: 2 });
const plain = ({ start, end, ...row }) => row;
const values = (text) => parse(text).rows.map(plain);
const empty = 'score "Test" {\n}';
const wrap = (...rows) => 'score "Test" {\n  styles {\n    ' + rows.join('\n    ') + '\n  }\n}';
const suffix =
  ' mix(trance: 42, techno: 15, metal: 0, neutral: 43, amount: 0.9, curve: smooth)';
const grid = { beats: 4, bars: 8, origin: 'auto' };
const gridLine = 'grid(beats: 4, bars: 8, origin: auto)';

test('numeric and sectional anchors survive source to graph and back, independently of on rules', () => {
  const keys = [
    key(0),
    key(8, 'beat'),
    key(1.5, 'bar'),
    key(2, 'phrase'),
    anchor('buildup', 1),
    anchor('drop', 'last', -4),
    anchor('breakdown', 2, 1.5),
  ];
  let text = empty;
  for (const [i, row] of keys.entries()) {
    const doc = parse(text);
    assert.equal(doc.addIndex(row), i);
    text = doc.add(row);
  }
  assert.equal(
    text,
    wrap(
      ...[
        'at 0s',
        'at 8beat',
        'at 1.5bar',
        'at 2phrase',
        'at buildup(1)',
        'before drop(last) by 4beat',
        'after breakdown(2) by 1.5beat',
      ].map((s) => s + suffix)
    )
  );
  for (const kind of ['buildup', 'drop', 'breakdown']) {
    const doc = parse(text);
    assert.equal(doc.addIndex(rule(kind)), doc.rows.length);
    text = doc.add(rule(kind));
  }
  assert.deepEqual(values(text), [...keys, ...['buildup', 'drop', 'breakdown'].map(rule)]);
  const doc = parse(text);
  doc.rows.forEach((r, i) => {
    assert.equal(doc.updateIndex(i, r), i);
    assert.equal(doc.update(i, r), text);
  });
  assert.deepEqual(values(doc.remove(4)).slice(4, 6), keys.slice(-2));
});

test('only second-based keys are reordered, even when converting between axis types', () => {
  const rows = [
    key(1),
    key(2, 'beat'),
    anchor('drop', 'last'),
    key(3),
    key(1, 'phrase'),
    key(4),
  ];
  let text = rows.reduce((s, r) => parse(s).add(r), empty);
  assert.deepEqual(values(text), rows);
  const added = key(2);
  assert.equal(parse(text).addIndex(added), 3);
  assert.deepEqual(values(parse(text).add(added)), [
    ...rows.slice(0, 3),
    added,
    ...rows.slice(3),
  ]);
  const retime = (index, patch, next, expected) => {
    const doc = parse(text);
    assert.equal(doc.updateIndex(index, patch), next);
    text = doc.update(index, patch);
    assert.deepEqual(values(text), expected);
  };
  retime(1, { time: 10 }, 1, [key(1), key(10, 'beat'), ...rows.slice(2)]);
  retime(1, { unit: 's' }, 5, [key(1), key(3), rows[2], key(4), rows[4], key(10)]);
  retime(2, { unit: 's', time: 0 }, 0, [key(0), key(1), key(3), key(4), rows[4], key(10)]);
  retime(0, { unit: 'breakdown', offset: 4.25, occurrence: 2 }, 0, [
    anchor('breakdown', 2, 4.25),
    key(1),
    key(3),
    key(4),
    rows[4],
    key(10),
  ]);
  retime(0, { unit: 'bar', time: 0.5 }, 0, [
    key(0.5, 'bar'),
    key(1),
    key(3),
    key(4),
    rows[4],
    key(10),
  ]);
  retime(5, { time: 0.5 }, 1, [key(0.5, 'bar'), key(0.5), key(1), key(3), rows[4], key(4)]);
  assert.throws(() => parse(text).updateIndex(0, { unit: 's' }), /already exists/);
});

test('surgical source edits preserve comments, Unicode spans, CRLF and decimal spellings', () => {
  const first =
    'before # position 🎛️\r\n    drop( # cycle\r\n    2 ) by # advance\r\n    4.00beat' +
    suffix;
  const second = 'at 12.0 # units\r\n     bar' + suffix;
  const text = '\uFEFF# clock\r\n' + wrap(first, second).replace(/(?<!\r)\n/g, '\r\n');
  const doc = parse(text);
  for (const [i, s] of [first, second].entries())
    assert.equal(text.slice(doc.rows[i].start, doc.rows[i].end), s);
  assert.equal(
    doc.update(0, { unit: 'buildup', occurrence: 'last', offset: 4 }),
    text.replace('before', 'after').replace('drop', 'buildup').replace('2 )', 'last )')
  );
  assert.equal(doc.update(0, { offset: -1.25 }), text.replace('4.00', '1.25'));
  assert.equal(doc.update(1, { unit: 'phrase' }), text.replace('bar', 'phrase'));
  for (const s of [
    doc.update(0, { offset: 0 }),
    doc.update(0, { unit: 'bar', time: 2 }),
    doc.update(1, { unit: 'drop', offset: -3, occurrence: 2 }),
  ]) {
    assert.equal(parse(s).rows.length, 2);
    assert.deepEqual(s.match(/#[^\r\n]*/g), text.match(/#[^\r\n]*/g));
    assert(!/(?<!\r)\n/.test(s));
  }
  const compact = parse(wrap('at drop(1)' + suffix.trimStart()));
  assert.deepEqual(values(compact.update(0, { offset: 2 })), [anchor('drop', 1, 2)]);
  assert.deepEqual(values(compact.update(0, { unit: 'bar', time: 1 })), [key(1, 'bar')]);
});

test('grid can be inserted, edited or removed with fixed tempo and optional auto origin', () => {
  const text = wrap('at 8beat' + suffix);
  assert.equal(parse(text).grid, null);
  assert.equal(parse(text).setGrid(null), text);
  assert.throws(() => parse(empty).setGrid(grid));
  const first = parse(text).setGrid(grid);
  assert.equal(first, wrap(gridLine, 'at 8beat' + suffix));
  const fixed = { beats: 7, bars: 3, origin: 0.125, tempo: 133.33 };
  const revised = parse(first).setGrid(fixed);
  assert.equal(
    revised,
    wrap('grid(beats: 7, bars: 3, origin: 0.125s, tempo: 133.33bpm)', 'at 8beat' + suffix)
  );
  assert.deepEqual(parse(revised).grid, fixed);
  assert.equal(parse(revised).setGrid(grid), first);
  assert.equal(parse(revised).setGrid(null), text);
  assert.equal(parse(revised).remove(0), empty);
  const custom = revised
    .replace('7, bars', '07, # meter\n      bars')
    .replace('0.125s', '0.1250 s')
    .replace('tempo: ', 'tempo: # override\n      ');
  assert.equal(parse(custom).setGrid(fixed), custom);
  assert.equal(
    parse(custom).setGrid({ ...fixed, tempo: 120 }),
    custom.replace('133.33', '120')
  );
  assert.match(parse(custom).setGrid(grid), /# meter[\s\S]*# override/);
  const inline = parse('score "X" { }').add(anchor('drop', 1, -2));
  assert.equal(parse(parse(inline).setGrid(grid)).setGrid(null), inline);
});

test('anchor and grid bounds agree with the grammar, including decimal token widths', () => {
  for (const head of [
    'before drop(1) by 0beat',
    'after drop(1) by 1s',
    'at drop(first)',
    'at drop(1.0)',
    'at buildup(0)',
    'at breakdown(1025)',
    'at 86401bar',
    'at 12phraseS',
    'at 1.123456789beat',
    'before 1s by 4beat',
    'at drop(1) by 2beat',
  ]) {
    assert.throws(() => parse(wrap(head + suffix)), undefined, head);
  }
  const text = wrap('at 0beat' + suffix);
  const doc = parse(text);
  for (const row of [
    anchor('drop', 1, 1024.01),
    anchor('drop', 1, 1e-10),
    anchor('drop', 'first'),
    key(-1, 'phrase'),
    key(0, 'bars'),
  ])
    assert.throws(() => doc.add(row));
  for (const patch of [
    { beats: 0 },
    { beats: 1.5 },
    { beats: 17 },
    { bars: 65 },
    { bars: 0 },
    { origin: -0.1 },
    { origin: 86401 },
    { origin: 'now' },
    { tempo: 0 },
    { tempo: 19.99 },
    { tempo: 401 },
  ])
    assert.throws(() => doc.setGrid({ ...grid, ...patch }));
  for (const line of [
    'grid(beats: 1.0, bars: 8, origin: auto)',
    'grid(beats: 4, bars: 8, origin: 0)',
    'grid(beats: 4, bars: 8, origin: auto, tempo: auto)',
  ])
    assert.throws(() => parse(wrap(line, 'at 2beat' + suffix)));
  assert.throws(() => parse(wrap('at 1beat' + suffix, gridLine)));
  assert.throws(() => parse(wrap(gridLine, gridLine, 'at 0s' + suffix)));
  assert.throws(() => parse(wrap(gridLine)), /at least one/);
  assert.throws(
    () => parse(wrap('at 3s' + suffix, 'at 9bar' + suffix, 'at 2s' + suffix)),
    /increasing/
  );
  const tiny = doc.add(anchor('drop', 'last', -1e-8));
  assert.match(tiny, /before drop\(last\) by 0\.00000001beat/);
  assert.deepEqual(values(tiny)[1], anchor('drop', 'last', -1e-8));
  const full = parse(wrap(...Array(64).fill('at 1beat' + suffix)));
  assert.throws(() => full.add(anchor('drop', 'last')), /64/);
  assert.equal(parse(full.add(rule('drop'))).rows.length, 65);
});
