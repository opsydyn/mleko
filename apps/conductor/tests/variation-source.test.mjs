import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRefrainSource } from '../src/refrain-source.mjs';
import { createMotionSource } from '../src/motion-source.mjs';

const parse = Function('return (' + createRefrainSource.toString() + ')')();
const file = name => readFileSync(new URL('../' + name + '.mleko', import.meta.url), 'utf8');
const fixture = rules =>
  'score "🜲" { refrain(song,span:4beat,step:1beat,threshold:0.5){' +
  'visuals(mix:1,fade:0beat) gestures(mode:recorded,gain:0.5) evolve {' + rules + '} } }';
const weights = (doc, target) =>
  Object.fromEntries(doc.rules[target].terms.map(term => [term.name, term.value]));

test('Evolution is optional and does not change motion, detection or gesture settings', () => {
  for (const score of [file('Refrain'), file('Refrain').replaceAll('  ', '\t').replaceAll('\n', '\r\n')]) {
    const doc = parse(score);
    assert.equal(doc.evolve, undefined);
    assert.equal(doc.toggle(false), score);
    const enabled = doc.toggle(true);
    const model = parse(enabled);
    assert.deepEqual(Object.keys(model.rules), Object.keys(model.targets));
    assert.deepEqual(model.config, doc.config);
    assert.deepEqual(createMotionSource(enabled).rows, createMotionSource(score).rows);
    assert.equal(model.toggle(true), enabled);
    assert.equal(model.toggle(false), score);
    assert.equal(model.update({mix:0.5}), enabled.replace('visuals(mix: 1','visuals(mix: 0.5'));
    if (score.includes('\r\n')) assert(!/(?<!\r)\n/.test(enabled));
  }
  const score = file('Variations');
  const doc = parse(score);
  for (const [target, rule] of Object.entries(doc.rules)) {
    assert.equal(score.slice(rule.start,rule.end).split(' ')[0], target);
    for (const {name,value} of rule.terms)
      assert.equal(doc.setTerm(target,name,value), score);
  }
});

test('Signed coefficient, input and unit edits retain physical spelling and comments', () => {
  const s = fixture(
    '\r\n    turn <- - visits * 0.0100 turn + # 🌙\r\n\tbass * 0.2turn\r\n' +
    '    swing <- visits * 0.05beat - contrast * 0.30beat\r\n'
  );
  const doc = parse(s);
  assert.deepEqual(weights(doc,'turn'),{visits:-0.01,bass:0.2});
  assert.equal(doc.setTerm('turn','bass',-0.1,'energy'),
    s.replace('+ #','- #').replace('bass * 0.2','energy * 0.1'));
  assert.equal(doc.setTerm('turn','visits',0.01),s.replace('- visits',' visits'));
  assert.equal(doc.setTerm('swing','contrast',0.3),s.replace('- contrast','+ contrast'));
  assert.equal(doc.setTerm('swing','visits',-0.011),
    s.replace('visits * 0.05beat','-visits * 0.011beat'));
  assert.equal(doc.setTerm('turn','visits',-0.01,'brightness'),s.replace('visits','brightness'));
  const next = doc.setTerm('turn','visits',null);
  assert.deepEqual(weights(parse(next),'turn'),{bass:0.2});
  assert(next.includes('# 🌙\r\n'));
  assert.equal(doc.setTerm('turn','bass',1e-8),s.replace('0.2turn','0.00000001turn'));
});

test('Every unique input can be mapped to all targets and removed without an empty block', () => {
  let doc = parse(fixture('turn <- visits * 0turn'));
  for (const [target,[,limit]] of Object.entries(doc.targets)) {
    for (const name of doc.inputs) {
      const value = name === 'energy' ? -limit : limit;
      doc = parse(doc.setTerm(target,name,value));
      assert.equal(weights(doc,target)[name],value);
    }
    assert.equal(doc.rules[target].terms.length,5);
  }
  for (const target of Object.keys(doc.targets)) {
    for (const name of ['bass','visits','contrast','brightness','energy']) {
      doc = parse(doc.setTerm(target,name,null));
      if (doc.rules[target]) assert(!Object.hasOwn(weights(doc,target),name));
    }
    assert(!Object.hasOwn(doc.rules,target));
  }
  assert.equal(doc.evolve,undefined);
  assert(doc.span);
});

test('Editor rejects untyped units, ambiguous products and invalid controls', () => {
  for (const bad of [
    '', 'turn <- visits * 1', 'turn <- visits * 1pad', 'shift <- visits * 1turn',
    'swing <- visits * 0.6beat', 'hue <- visits * -0.5turn', 'hue <- +visits * 0.1turn',
    'turn <- visits * 1turn turn <- bass * 1turn', 'abstract <- energy * 0.5 + energy * 0.1',
    'spread <- contrast * 2beat', 'shift <- visits * 9pad', 'pressure <- visits * 2.01',
    'scale <- visits * 1', 'turn <- time * 0.1turn', 'shift <- bass * 0.000000001pad',
    'toString <- visits * 0.1', 'hue <- constructor * 0.1turn',
  ]) assert.throws(() => parse(fixture(bad)),undefined,bad);
  const doc = parse(fixture('hue <- visits * 0.1turn + bass * 0.05turn'));
  for (const args of [
    ['hue','visits',0.3,'bass'], ['spread','visits',NaN], ['turn','visits',-1.1],
    ['shift','bass',-8.5], ['shift','bass',1e-9], ['hue','bass',0,'__proto__'],
    ['constructor','visits',1], ['hue','visits','1'], ['turn','phase',1],
  ]) assert.throws(() => doc.setTerm(...args));
});
