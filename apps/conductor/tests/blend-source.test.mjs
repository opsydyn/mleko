import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlendSource as parse } from '../src/blend-source.mjs';

const mix = { trance: 50, techno: 25, metal: 0, neutral: 25, amount: 0.6 };
const key = (time, curve = 'smooth') => ({ kind: 'at', time, ...mix, curve });
const rule = (kind) => ({ kind, ...mix, attack: 1, release: 2 });
const score = (rows) => 'score "Test" {\n  styles {\n    ' + rows.join('\n    ') + '\n  }\n}';
const empty = 'score "Test" {\n}';
const statement =
  'at 0s mix(trance: 50, techno: 25, metal: 0, neutral: 25, amount: 0.6, curve: smooth)';
const values = (text) => parse(text).rows.map(({ start, end, ...row }) => row);

test('entry-only insertion preserves BOM, CRLF, indentation, strings, nested braces and Milk code', () => {
  const text = [
    '\uFEFF# 😀 styles { at 0s }',
    'score "Prism # styles { }" {',
    '\timport stage from "./Ice.mleko"',
    '\tsource backdrop : Milk.Preset = milk("Test.milk") {',
    '\t\tframe : Milk.Frame = """',
    '        } } bind fake.q10 <- 0 styles { "" {',
    '        """',
    '\t}',
    '\ton note as styles { styles { fake } bind fake.q10 <- 0 }',
    '\tlet styles : Signal = field.level',
    '\tbind backdrop.q10 <- song.genre.trance',
    '}',
    '',
  ].join('\r\n');
  const source = parse(text);
  assert.deepEqual(source.rows, []);
  const patched = source.add(key(0));
  assert.equal(
    patched,
    text.replace(
      '\tbind backdrop',
      '\tstyles {\r\n\t\t' + statement + '\r\n\t}\r\n\tbind backdrop'
    )
  );
  const {
    rows: [row],
    remove,
  } = parse(patched);
  assert.equal(patched.slice(row.start, row.end), statement);
  assert.equal(remove(0), text);
  assert.equal(parse(empty).add(key(0)), score([statement]));
});

test('updates edit only the requested tokens and retain UTF-16 offsets', () => {
  const custom =
    'at # first 🎶\r\n  0.0 s mix( trance: 50.00, techno:25, metal: 0, neutral: 25, amount: # strength\r\n  0.60, curve:smooth )';
  const text = score([custom]);
  const {
    rows: [row],
    update,
  } = parse(text);
  assert.equal(text.slice(row.start, row.end), custom);
  assert.equal(update(0, row), text);
  assert.equal(
    update(0, { ...row, curve: 'hold', amount: 0.25, metal: 80 }),
    text.replace('smooth', 'hold').replace('0.60', '0.25').replace('metal: 0', 'metal: 80')
  );
  assert.deepEqual(values(text), [key(0)]);
  assert.deepEqual(values(text.replace('smooth', 'linear')), [key(0, 'linear')]);
});

test('dragging across neighbours retains rule placement, comments, and the moved key’s formatting', () => {
  const first = statement.replace('0s', '1.0 s').replace('mix(', 'mix( # inside\n    ');
  const second = statement.replace('0s', '3s').replace('smooth', 'hold');
  const last = statement.replace('0s', '6s').replace('smooth', 'linear');
  const drop =
    'on drop mix(trance: 50, techno: 25, metal: 0, neutral: 25, amount: 0.6, attack: 1beat, release: 2beat)';
  const text = score([first, '# interleaved', drop, second, last]);
  const later = parse(text).update(0, { time: 7.25 });
  assert.equal(
    later,
    score([second, '# interleaved', drop, last, first.replace('1.0', '7.25')])
  );
  const earlier = parse(later).update(3, { time: 0 });
  assert.equal(earlier, text.replace('1.0', '0'));
  assert.deepEqual(values(parse(earlier).add(key(4))), [
    key(0),
    rule('drop'),
    key(3, 'hold'),
    key(4),
    key(6, 'linear'),
  ]);
});

test('section-only rules, sorted keys, unit-bearing values and last removal round-trip', () => {
  const one = parse(empty).add(rule('buildup'));
  const two = parse(one).add(rule('breakdown'));
  const three = parse(two).add(rule('drop'));
  assert.deepEqual(values(three), ['buildup', 'breakdown', 'drop'].map(rule));
  assert.deepEqual(values(parse(one).update(0, { kind: 'drop', attack: 0, release: 64 })), [
    { ...rule('drop'), attack: 0, release: 64 },
  ]);
  const withKeys = [5, 0, 9, 2].reduce((text, time) => parse(text).add(key(time)), three);
  assert.deepEqual(values(withKeys), [
    ...[0, 2, 5, 9].map((time) => key(time)),
    ...values(three),
  ]);
  assert.equal(parse(three).remove(2), two);
  assert.equal(parse(two).remove(1), one);
  assert.equal(parse(one).remove(0), empty);
  const inline = parse('score "X" { }').add(key(0));
  assert.deepEqual(values(parse(inline).add(rule('drop'))), [key(0), rule('drop')]);
  assert.equal(parse(inline).remove(0), 'score "X" { }');
  const comments = parse(
    score(['# before', statement.replace('0s', '0s # inside\n'), '# after'])
  ).remove(0);
  assert.match(comments, /# before[\s\S]*# inside[\s\S]*# after/);
  assert.deepEqual(values(comments), []);
});

test('decimal rendering fits Blood tokens and never emits scientific notation', () => {
  const text = parse(empty).add({ ...key(1e-8), amount: 1e-7, techno: 100 / 3 });
  assert.deepEqual(values(text), [{ ...key(1e-8), amount: 1e-7, techno: 33.3333333 }]);
  assert.deepEqual(values(parse(text).update(0, { time: 12345.123456789 })), [
    { ...values(text)[0], time: 12345.1235 },
  ]);
});

test('rejects invalid keys, duplicate sections and malformed hand edits', () => {
  const source = parse(parse(score([statement])).add(rule('drop')));
  for (const patch of [
    { time: -1 },
    { time: 86400.01 },
    { amount: 1.1 },
    { amount: NaN },
    { techno: Infinity },
    { metal: 101 },
    { neutral: '4' },
    { curve: 'ease' },
    { bad: 0 },
    { ...mix, trance: 0, techno: 0, neutral: 0 },
  ])
    assert.throws(() => source.update(0, patch));
  assert.throws(() => source.update(1, { kind: 'rise' }), /buildup/);
  assert.throws(() => source.update(1, { release: 64.01 }), /release/);
  assert.throws(() => source.add(rule('drop')), /Duplicate/);
  assert.throws(() => source.add(key(0)), /already exists/);
  assert.throws(
    () => parse(parse(score([statement])).add(key(10))).update(0, { time: 10 }),
    /already exists/
  );
  assert.throws(() => source.remove(2), /Unknown/);
  assert.throws(() => parse(score([])), /at least one/);
  assert.throws(() => parse(score([statement, statement])), /increasing/);
  assert.throws(() => parse(score([statement.replace('0s', '0pulse')])), /Expected s/);
  assert.throws(() => parse(score([statement.replace('trance', 'metal')])), /trance/);
  assert.throws(() => parse(score([statement, '} styles {', statement])), /Only one/);
  const full = parse(
    score(Array.from({ length: 64 }, (_, i) => statement.replace('0s', i + 's')))
  );
  assert.throws(() => full.add(key(64)), /64/);
  assert.equal(parse(full.add(rule('drop'))).rows.length, 65);
});
