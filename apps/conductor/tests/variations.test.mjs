import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createRefrainSource } from '../src/refrain-source.mjs';
import { loadProject } from '../tools/project.mjs';

const file = name => new URL('../'+name, import.meta.url);

async function fixture() {
  const wasm = readFileSync(file('dist/mleko.wasm'));
  const engine = await makeEngine(wasm, JSON.parse(readFileSync(file('assets/track.json'))));
  const {source,...project} = loadProject(engine,file('Variations.mleko'));
  const live = engine.compile(source,project);
  assert(live.ok, live.message);
  const doc = createRefrainSource(source);
  const check = s => engine.check(s,project);
  return {engine,source,project,live,doc,check};
}

test('Blood compiles all 35 signed coefficients including sparse or reordered rules', async () => {
  const {engine,source,live,doc,check} = await fixture();
  const program = live.refrain.evolve;
  assert.equal(Object.keys(program).length,7);
  for(const [k,row] of Object.entries(program)) {
    assert(Object.isFrozen(row));
    assert.equal(Object.keys(row).length,5);
    for(const [signal,value] of Object.entries(row)) {
      const term = doc.rules[k].terms.find(t => t.name === signal);
      assert.equal(value,term?.value ?? 0);
    }
  }
  assert(live.voices.every(v => v.refrain === live.refrain));
  const sparse = source.slice(0,doc.evolve.start) +
    'evolve { pressure <- -energy * 0.9 swing <- visits * 0.1beat - bass * 0.2beat }' +
    source.slice(doc.evolve.end);
  const result = check(sparse);
  assert(result.ok,result.message);
  assert.equal(result.refrain.evolve.pressure.energy,-0.9);
  assert.equal(result.refrain.evolve.swing.bass,-0.2);
  assert.equal(result.refrain.evolve.turn.visits,0);
  assert.deepEqual(engine.refrains(),[]);
  assert.equal(engine.current,live);
  assert(!check(doc.toggle(false)).refrain.evolve);
  assert(!check(doc.update(null)).refrain);
});

test('wrong dimensions, unknown names and duplicate terms leave the live project intact',async () => {
  const {source,doc,check,engine,live} = await fixture();
  const block = source.slice(doc.evolve.start,doc.evolve.end);
  const cases = [
    ['0.095turn','0.095beat'], ['0.21turn','0.21'], ['0.21turn','1.1turn'],
    ['1pad','1beat'], ['2pad','8.1pad'], ['0.04beat','0.6beat'], ['0.1beat','0.1pad'],
    ['0.13 +','0.13beat +'], ['0.55','2.1'], ['shift <-','rotate <-'],
    ['hue <-','turn <-'], ['+ bass * 2pad','+ visits * 2pad'],
    ['energy * 0.75','louder * 0.75'], ['brightness * 0.4turn','0.4turn'],
    [block,'evolve {}'], [block,block+'\n    '+block],
  ];
  for (const [part,bad] of cases) {
    const next = source.replace(part,bad);
    assert.notEqual(source,next);
    const result = check(next);
    assert(!result.ok, bad);
    assert(result.line > 0 && result.message);
    assert(!result.message.startsWith('luna ·'),result.message);
    assert.equal(engine.current,live);
  }
  assert(check(source.replace('turn <-', '# 🎨 palette\n      turn <-')).ok);
});

test('typed gesture transformation respects downbeats, identity, wrapping and pressure bounds',async () => {
  const {engine} = await fixture();
  const tap = Object.freeze({delta:3.5,key:9,pressure:0.6});
  const vary = (shift,swing,pressure,original=tap) =>
    engine.varyTap(original,{evolution:{outputs:{shift,swing,pressure}}});
  assert.equal(engine.varyTap(tap,{}),tap);
  assert.deepEqual(vary(0,0,0),tap);
  assert.deepEqual(vary(2,0.2,1),{key:2,delta:3.7,pressure:1});
  assert.deepEqual(vary(-10,-0.2,-1),{key:8,delta:3.3,pressure:0});
  assert.equal(vary(2,0.24,0,{...tap,delta:4}).delta,4);
  for(const n of [NaN,Infinity,-Infinity,0.241,-0.241])
    assert.throws(()=>vary(1,n,0),RangeError);
  for(const swing of [-0.24,0.24]) {
    let previous = -1;
    for(let i=0;i<6400;i++) {
      const delta=i/100;
      const result=vary(5,swing,0,{...tap,delta});
      assert(Math.floor(delta)===Math.floor(result.delta));
      assert(result.delta>previous);
      previous=result.delta;
    }
  }
});
