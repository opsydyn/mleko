import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBlendSource } from '../src/blend-source.mjs';
import { createMotionSource as parse } from '../src/motion-source.mjs';

const empty = 'score "Test" {\n}';
const wrap = (...rows) =>
  'score "Test" {\n  motion(ring) {\n    ' + rows.join('\n    ') + '\n  }\n}';
const absolute = (time, unit) => ({ time, unit });
const anchor = (unit, occurrence, offset) => ({ unit, occurrence, offset });
const show = { kind: 'show', target: 'halo' };
const morph = { kind: 'morph', target: 'bloom', over: 2, durationUnit: 'bar', twist: -0.35 };
const swarm = {
  kind: 'explode',
  target: 'shards',
  count: 96,
  spread: 1.14,
  over: 1.5,
  durationUnit: 'beat',
};
const land = { kind: 'reassemble', target: 'halo', over: 0.25, durationUnit: 'phrase' };
const veil = { kind: 'abstract', to: 0.92, over: 2, durationUnit: 'beat' };
const plain = ({ start, end, ...row }) => row;
const values = (text) => parse(text).rows.map(plain);
const example = [
  { ...absolute(0, 'beat'), ...show },
  { ...absolute(1, 'bar'), ...morph },
  { ...anchor('drop', 1, 0), ...swarm },
  { ...anchor('drop', 1, 6), ...land },
  { ...anchor('drop', 1, -4), ...veil },
];
const statements = [
  'at 0beat show(halo)',
  'at 1bar morph(bloom, over: 2bar, twist: -0.35)',
  'at drop(1) explode(into: shards, count: 96, spread: 1.14, over: 1.5beat)',
  'after drop(1) by 6beat reassemble(halo, over: 0.25phrase)',
  'before drop(1) by 4beat abstract(to: 0.92, over: 2beat)',
];

test('motion statements append in source order and all five actions round trip', () => {
  let text = empty;
  for (const [i, row] of example.entries()) {
    text = parse(text).insert(row);
    assert.equal(text, wrap(...statements.slice(0, i + 1)));
  }
  assert.deepEqual(values(text), example);
  const doc = parse(text);
  assert.equal(doc.surface, 'ring');
  assert.equal(doc.locate(text.indexOf('motion')), -1);
  assert.equal(doc.locate(text.length), -1);
  doc.rows.forEach((row, i) => {
    assert.equal(text.slice(row.start, row.end), statements[i]);
    assert.equal(doc.locate(row.start), i);
    assert.equal(doc.locate(row.start + 4), i);
    assert.equal(doc.locate(row.end), i);
    assert.equal(doc.update(i, row), text);
  });
  assert.deepEqual(
    doc.targets.map((r) => r.word),
    ['halo', 'bloom', 'shards', 'halo']
  );
  for (const ref of doc.targets) {
    assert.equal(text.slice(ref.start, ref.end), ref.word);
    assert.equal(doc.rows[ref.index].target, ref.word);
  }
  for (let i = example.length - 1; i >= 0; i--) {
    text = parse(text).remove(i);
    assert.deepEqual(values(text), example.slice(0, i));
  }
  assert.equal(text, empty);
});

test('one statement can change action and coordinate without disturbing the other keys', () => {
  const anchors = [
    absolute(0, 's'),
    absolute(1, 's'),
    absolute(2.5, 'beat'),
    absolute(3.75, 'bar'),
    absolute(1, 'phrase'),
    anchor('drop', 1, 0),
    anchor('buildup', 2, 1.5),
    anchor('breakdown', 'last', -3.25),
  ];
  const rows = anchors.flatMap((position) =>
    [show, morph, swarm, land, veil].map((action) => ({ ...position, ...action }))
  );
  for (const old of rows) {
    const doc = parse(parse(wrap(statements[2])).insert(old));
    for (const next of rows) {
      const result = doc.update(1, next);
      assert.deepEqual(values(result), [example[2], next]);
      assert.equal(
        result.slice(0, doc.rows[1].start),
        wrap(statements[2]).split('\n  }')[0] + '\n    '
      );
    }
  }
  const doc = parse(wrap('at 6s show(red)', 'at 1s show(blue)', 'at 1s show(red)'));
  assert.equal(
    doc.update(2, { time: 10 }),
    wrap('at 6s show(red)', 'at 1s show(blue)', 'at 10s show(red)')
  );
  assert.deepEqual(values(doc.update(1, { unit: 'drop' }))[1], {
    ...show,
    target: 'blue',
    ...anchor('drop', 1, 0),
  });
});

test('a visual update preserves unrelated spellings, comments, BOM, Unicode and CRLF', () => {
  const row =
    'before # 🌑\n    drop( # cycle\n      01) by # shift\n      4.00beat ' +
    'morph( # who\n     halo, over: 2.000 # time\n     bar, twist: - # sign\n      0.300)';
  const text = '\uFEFF# clock\r\n' + wrap(row, statements[3]).replaceAll('\n', '\r\n');
  const doc = parse(text);
  const cue = doc.rows[0];
  assert.equal(text.slice(cue.start, cue.end), row.replaceAll('\n', '\r\n'));
  assert.equal(
    doc.update(0, { offset: 4, target: 'bloom', twist: 0.45, durationUnit: 'phrase' }),
    text
      .replace('before', 'after')
      .replace('halo', 'bloom')
      .replace('- # sign', ' # sign')
      .replace('0.300', '0.45')
      .replace('bar', 'phrase')
  );
  assert.equal(
    doc.update(0, { unit: 'buildup', occurrence: 'last', offset: -2.25 }),
    text.replace('drop', 'buildup').replace('01)', 'last)').replace('4.00', '2.25')
  );
  assert.equal(
    doc.update(0, { over: 1.25, twist: -0.25 }),
    text.replace('2.000', '1.25').replace('0.300', '0.25')
  );
  const positive = doc.update(0, { twist: 0.3 });
  assert.equal(positive, text.replace('- # sign', ' # sign'));
  assert.equal(parse(positive).update(0, { twist: -0.3 }), positive.replace('0.300', '-0.300'));
  for (const s of [
    doc.update(0, { offset: 0 }),
    doc.update(0, { unit: 'beat', time: 3 }),
    doc.update(0, { ...veil, unit: 'bar', time: 4 }),
    doc.update(0, show),
    doc.insert(example[1]),
    doc.remove(0),
    parse(doc.remove(1)).remove(0),
  ]) {
    assert.deepEqual(s.match(/#[^\r\n]*/g), text.match(/#[^\r\n]*/g));
    assert(!/(?<!\r)\n/.test(s));
    parse(s);
  }
});

test('compact score text and a custom surface round trip in an embedded editor', () => {
  const compiled = Function('return (' + parse.toString() + ')')();
  for (const original of [
    empty,
    'score "X" {}',
    'score "X" { }',
    'score "X" {\r\n\tlet a = 1\r\n}',
  ]) {
    const text = compiled(original, 'stage').insert(example[3]);
    const doc = compiled(text);
    assert.equal(doc.surface, 'stage');
    assert.equal(doc.remove(0), original);
    assert.deepEqual(values(doc.insert(example[0])), [example[3], example[0]]);
  }
  const source = 'score "X" {motion(ring){at drop(1)show(halo)at 5s show(bloom)}}';
  const compact = compiled(source);
  assert.equal(compact.locate(source.indexOf('at 5s')), 1);
  assert.deepEqual(values(compact.update(0, { ...swarm, offset: -3 }))[0], {
    ...anchor('drop', 1, -3),
    ...swarm,
  });
  assert.deepEqual(values(compact.update(0, example[0]))[0], example[0]);
  assert.equal(compact.remove(0), source.replace('at drop(1)show(halo)', ''));
});

test('motion-like text inside programs, strings, comments and nested blocks is opaque', () => {
  const header = [
    'score "motion(ring) { }" {',
    '  # motion(ring) { at 0beat show(halo) }',
    '  milk backdrop {',
    '    warp : Milk.Warp = """',
    'motion(ring) { at 0beat show(halo) }',
    'throw new Error("never run this"); }}}',
    '    """',
    '  }',
    '  entity Shape { motion(test) { hidden } }',
  ].join('\n');
  const empty = header + '\n}';
  assert.equal(parse(empty).rows.length, 0);
  const inserted = parse(empty).insert(example[0]);
  const doc = parse(inserted);
  assert.deepEqual(doc.rows.map(plain), [example[0]]);
  assert.equal(doc.targets.length, 1);
  assert.equal(doc.remove(0), empty);
  assert.equal(doc.update(0, { target: 'test' }).slice(0, header.length), header);
  assert.throws(() => parse(empty.replace('    """\n', '\n')), /Unclosed Milk program/);
});

test('invalid edits and malformed numeric literals are rejected before source mutation', () => {
  for (const statement of [
    'after drop(last) by 0beat show(halo)',
    'after drop(last) by 1s show(halo)',
    'before 2bar show(halo)',
    'at buildup(1.0) show(halo)',
    'at 1drop show(halo)',
    'at 2beats show(halo)',
    'at 1.000000000phrase show(halo)',
    'at 0beat abstract(to: 0.1, over: 1s)',
    'at 0beat abstract(to: 1, over: 0beat)',
    'at 0beat morph(halo, over: 0.5beat)',
    'at 0beat explode(into: halo, count: 10.0, spread: 2.4, over: 2bar)',
    'at 1s reassemble(halo, over: 1phrase, twist: 1)',
    'at 4beat constructor(halo)',
    'at 1s show(9)',
  ])
    assert.throws(() => parse(wrap(statement)), undefined, statement);
  assert.throws(() => parse(wrap()), /at least one/);
  assert.throws(
    () => parse(wrap(statements[0], '}', 'motion(stage) {', statements[1])),
    /one motion/
  );
  const full = parse(wrap(...Array(64).fill(statements[0])));
  assert.throws(() => full.insert(example[0]), /64/);
  assert.throws(() => parse(wrap(...Array(65).fill(statements[0]))), /64/);
  const doc = parse(wrap(...statements));
  for (const [i, patch] of [
    [0, { unit: 'beat2' }],
    [0, { time: -1 }],
    [0, { time: 86401 }],
    [0, { time: NaN }],
    [0, { target: 'halo) show(shards' }],
    [0, { target: 'x'.repeat(81) }],
    [0, { spread: 1 }],
    [1, { twist: 2.01 }],
    [1, { twist: -2.01 }],
    [2, { occurrence: 0 }],
    [2, { occurrence: 1025 }],
    [2, { occurrence: '1' }],
    [2, { offset: 1024.01 }],
    [2, { offset: 1e-10 }],
    [2, { count: 7 }],
    [2, { count: 2049 }],
    [2, { count: 99.5 }],
    [2, { spread: 0.19 }],
    [2, { spread: 2.51 }],
    [3, { over: 0 }],
    [3, { over: 256.1 }],
    [4, { to: Infinity }],
    [4, { to: -0.01 }],
    [4, { to: 1.01 }],
    [4, { to: '0.5' }],
  ])
    assert.throws(() => doc.update(i, patch));
  assert.throws(() => doc.remove(-1));
  assert.throws(() => doc.update(5, {}));
  assert.throws(() => parse(empty, 'ring) {').insert(example[0]));
  const tiny = doc.update(2, {
    occurrence: 1024,
    offset: -1e-8,
    count: 2048,
    spread: 2.5,
    over: 1e-8,
  });
  assert.match(tiny, /before drop\(1024\) by 0\.00000001beat/);
  assert.match(tiny, /count: 2048, spread: 2\.5, over: 0\.00000001beat/);
  assert.equal(parse(tiny).rows[2].offset, -1e-8);
});

test('editing Orbit motion preserves the blend track and editing its grid preserves every action', () => {
  const text = readFileSync(new URL('../Orbit.mleko', import.meta.url), 'utf8');
  const doc = parse(text);
  const blend = createBlendSource(text);
  assert(doc.rows.length && blend.rows.length && blend.grid);
  const changedMeter = blend.setGrid({ ...blend.grid, beats: 7, bars: 3 });
  assert.deepEqual(values(changedMeter), doc.rows.map(plain));
  for (const [i, row] of doc.rows.entries()) {
    assert.equal(doc.update(i, row), text);
    const changedKey = doc.update(i, { unit: 'beat', time: 4.5 });
    const parsed = createBlendSource(changedKey);
    assert.deepEqual(parsed.rows.map(plain), blend.rows.map(plain));
    assert.deepEqual(parsed.grid, blend.grid);
  }
});
