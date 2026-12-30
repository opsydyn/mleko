import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRefrainSource as parse } from '../src/refrain-source.mjs';
import { createMotionSource } from '../src/motion-source.mjs';
import { readEnsemble } from '../src/ensemble.mjs';

const defaults = { span: 8, step: 4, threshold: 0.7, mix: 1, fade: 1, gestures: 'recorded', gain: 0.8 };
const motion = 'motion(ring) { at 0beat show(halo) }';
const entry = (body) => 'score "Glass" {\n  source remix : Track = local("夜")\n  ' + motion + '\n' + body + '}\n';

test('enable, edit and disable across linked and local tracks, preserving physical source files', () => {
  const packed = Function('return (' + parse.toString() + ')')();
  const linked = readFileSync(new URL('../Ensemble.mleko', import.meta.url), 'utf8');
  for (const score of [entry(''), entry('').replaceAll('\n', '\r\n').replaceAll('  ', '\t'), linked]) {
    const source = packed(score);
    assert.equal(source.span, undefined);
    assert.equal(source.update(null), score);
    const enabled = score === linked ? source.update({}, 'recording') : source.update({});
    const doc = packed(enabled);
    assert.equal(doc.track, score === linked ? 'recording' : 'remix');
    assert.deepEqual(doc.config, defaults);
    assert.equal(doc.update({}), enabled);
    assert.equal(doc.update(null), score);
    assert.deepEqual(readEnsemble(enabled).voices, readEnsemble(score).voices);
    assert.deepEqual(createMotionSource(enabled).rows, createMotionSource(score).rows);
    if (score.includes('\r\n')) {
      assert(!/(?<!\r)\n/.test(enabled));
      assert(enabled.includes('\r\n\trefrain(remix,'));
      assert(enabled.includes('\r\n\t\tvisuals('));
    }
  }
  assert.throws(() => packed(linked).update({}), /Track binding/);
  assert.throws(() => packed(linked).update({}, 'x, y'), /Track binding/);
});

test('UTF-16 span, decimal spellings and comments survive surgical changes in either direction', () => {
  const block =
    'refrain( remix, span: 8 beat, step: 4beat, threshold: 0.7000 ) {\n' +
    '    # 🎞 preserve earlier visuals\n' +
    '    visuals(mix: 1.0, fade: 1beat)\n' +
    '    gestures(mode: recorded, # echo\n      gain: 0.8000)\n' +
    '  }';
  const score = '\ufeff' + entry('  # 🎧\n  ' + block + ' # tail\n').replaceAll('\n', '\r\n');
  const doc = parse(score);
  assert.equal(score.slice(doc.span.start, doc.span.end), block.replaceAll('\n', '\r\n'));
  assert.equal(doc.update(defaults), score);
  const changes = { span: 16, mix: 0.12345678, fade: 0.5, gestures: 'off' };
  const result = doc.update(changes);
  assert.equal(result, score.replace('8 beat', '16 beat').replace('1.0', '0.12345678')
    .replace('1beat', '0.5beat').replace('recorded', 'off'));
  assert.deepEqual(parse(result).config, { ...defaults, ...changes });
  const without = doc.update(null);
  assert.deepEqual(without.match(/#[^\r\n]*/g), score.match(/#[^\r\n]*/g));
  assert.equal(parse(without).span, undefined);
  assert(!/(?<!\r)\n/.test(without));
});

test('only top-level Refrain counts, excluding strings, comments, nested bodies and opaque Milk', () => {
  const score = entry(
    '  # source hidden : Track = refrain(fake)\n' +
    '  entity Sample { refrain(fake) }\n' +
    '  text "refrain(fake)"\n' +
    '  source effect : Milk = milk {\n    shader """\n  } }\n  refrain(fake)\n  """\n  }\n'
  );
  const doc = parse(score);
  assert.equal(doc.track, 'remix');
  assert.equal(doc.span, undefined);
  assert.deepEqual(parse(doc.update({})).config, defaults);
  assert.equal(parse(doc.update({})).update(null), score);
});

test('the editor enforces beat units and bounded values without weakening the compiler check', () => {
  const score = parse(entry('')).update({});
  const doc = parse(score);
  const edge = { span: 64, step: 16, threshold: 0.5, mix: 0, fade: 32, gestures: 'off', gain: 1 };
  assert.deepEqual(parse(doc.update(edge)).config, edge);
  assert.equal(parse(doc.update({ fade: 1e-8 })).config.fade, 1e-8);
  for (const patch of [
    { span: 3 }, { span: 65 }, { span: 8.5 }, { step: 0 }, { step: 9 }, { span: 20, step: 17 },
    { step: 4.5 }, { threshold: 0.49 }, { threshold: 1.01 }, { fade: -1 }, { fade: 4.1 },
    { mix: NaN }, { mix: 1.01 }, { mix: 1e-9 }, { gain: -0.01 }, { gain: Infinity }, { gain: '0.8' },
    { gestures: 'play' }, { beats: 4 },
  ]) assert.throws(() => doc.update(patch));
  for (const bad of [
    score.replace('8beat', '8bar'),
    score.replace('8beat', '8.0beat'),
    score.replace('1beat', '1'),
    score.replace('0.7', '0.123456789'),
    score.replace('recorded', 'play'),
    score.replace('gestures', 'gesture'),
    score.replace('refrain(', 'refrain(fake) {} refrain('),
  ]) assert.throws(() => parse(bad));
});
