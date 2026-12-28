import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createRefrainSource } from '../src/refrain-source.mjs';
import { loadProject } from '../tools/project.mjs';

const file = name => new URL('../' + name, import.meta.url);

async function setup() {
  const engine = await makeEngine(readFileSync(file('dist/mleko.wasm')),
    JSON.parse(readFileSync(file('assets/track.json'))));
  const { source, ...project } = loadProject(engine, file('Refrain.mleko'));
  const check = s => engine.check(s, project);
  const plan = engine.compile(source, project);
  assert(plan.ok, plan.message);
  const doc = createRefrainSource(source);
  const block = source.slice(doc.span.start, doc.span.end);
  return { engine, source, check, plan, doc, block, project };
}

test('Blood compiles the typed Refrain block once for the cast, before or after motion', async () => {
  const { source, check, plan, doc, block } = await setup();
  assert.deepEqual(plan.refrain, { span:8, step:4, threshold:0.7,
    mix:1, fade:1, gestures:'recorded', gain:0.8 });
  assert(Object.isFrozen(plan.refrain));
  assert.deepEqual(plan.refrain, doc.config);
  assert(plan.voices.every(v => v.refrain === plan.refrain));
  assert.deepEqual(check(source.replace(block,'').replace('motion(ring)',block+'\n  motion(ring)')).refrain, plan.refrain);
  const limits = { span:64, step:16, threshold:1, mix:0, fade:32, gestures:'off', gain:0 };
  assert.deepEqual(check(doc.update(limits)).refrain, limits);
  assert.equal(check(doc.update(null)).refrain, undefined);
});

test('bad Refrain edits fail transactionally without changing the live compiler or old scores', async () => {
  const { engine, source, check, plan, block, doc, project } = await setup();
  for (const [part, invalid] of [
    ['refrain(song','refrain(ring'],['refrain(song','refrain(missing'],
    ['span: 8beat','span: 8s'],['span: 8beat','span: 2beat'],['span: 8beat','span: 8.5beat'],
    ['step: 4beat','step: 9beat'],['step: 4beat','step: 0beat'],['step: 4beat','step: 1bar'],
    ['threshold: 0.70','threshold: 1.01'], ['threshold: 0.70','threshold: 0.49'],
    ['visuals(mix: 1','visuals(mix: 2'],['fade: 1beat','fade: 4.1beat'],
    ['mode: recorded','mode: autoplay'],['gain: 0.8','gain: 1.1'],
    [block,block+'\n  '+block],
  ]) {
    const bad = check(source.replace(part,invalid));
    assert(!bad.ok, invalid);
    assert(bad.message);
    assert.equal(engine.current, plan);
  }
  const ice = readFileSync(file('Ice.mleko'),'utf8');
  const missing = engine.check(ice.replace('  listen(song',block+'\n  listen(song'));
  assert(!missing.ok);
  assert.match(missing.message,/motion block/);
  const older = engine.compile(doc.update(null),project);
  assert(older.ok);
  assert(!older.refrain);
  assert(!engine.recallAt(0));
  assert(!engine.motionAt(0).replay);
  assert.equal(engine.check(ice).refrain, undefined);
});

test('Refrain needs real scan evidence and never invents matches from section labels, silence or filenames', async () => {
  const { engine } = await setup();
  const map = {duration:60,grid:{bpm:120,origin:0},events:[
    {time:2,kind:'drop',confidence:1},{time:18,kind:'drop',confidence:1}
  ]};
  engine.setStructure(map);
  assert.deepEqual(engine.refrains(), []);
  const channel = new Float32Array(48000*16);
  const silent = await engine.scan({ length:channel.length, numberOfChannels:1,
    sampleRate:48000, getChannelData:()=>channel, name:'Refrain Repeat' });
  engine.setStructure(silent);
  assert.deepEqual(engine.refrains(), []);
  assert.equal(engine.recallAt(9), null);
  assert.equal(engine.recallAt(NaN), null);
  assert.equal(engine.recallAt(Infinity), null);
  assert.equal(engine.motionAt(9).ensemble.length,3);
  assert(!engine.motionAt(9).replay);
});
