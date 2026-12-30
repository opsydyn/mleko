import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { createVariations } from '../src/variations.mjs';
import { loadProject } from '../tools/project.mjs';

const file = name => new URL('../' + name, import.meta.url);
const binary = readFileSync(file('dist/mleko.wasm'));
const follow = 'follow(tempo: 0.3, key: 6st, arrangement: 0.5)';
const rules = `evolve {
  turn <- visits * 0.1turn + tempo * 0.5turn
  hue <- transpose * 0.5turn
  shift <- transpose * 6pad
  swing <- tempo * 0.1beat
  pressure <- energy * 1 - arrangement * 1
}`;

test('follow runs with or without evolution and leaves previous Refrain scores unchanged', async () => {
  const engine = await makeEngine(binary,JSON.parse(readFileSync(file('assets/track.json'))));
  const {source,...project} = loadProject(engine,file('Refrain.mleko'));
  const insert = block => source.replace(/(gestures\([^)]*\))/, '$1\n    ' + block);
  const plan = engine.compile(insert(follow + '\n' + rules),project);
  assert(plan.ok,plan.message);
  const {follow: policy,evolve} = plan.refrain;
  assert(Object.isFrozen(policy));
  assert.deepEqual(policy,{tempo:0.3,key:6,arrangement:0.5});
  assert.equal(evolve.turn.visits,0.1);
  assert.equal(evolve.turn.tempo,0.5);
  assert.equal(evolve.hue.transpose,0.5);
  assert.equal(evolve.shift.transpose,6);
  assert.equal(evolve.pressure.arrangement,-1);
  for (const row of Object.values(evolve)) {
    assert(Object.isFrozen(row));
    assert.equal(Object.keys(row).length,8);
  }
  assert(plan.voices.every(v => v.refrain === plan.refrain));
  const searchOnly = engine.check(insert(follow),project);
  assert.deepEqual(searchOnly.refrain.follow,policy);
  assert(!searchOnly.refrain.evolve);
  const prior = engine.check(source,project);
  assert(!prior.refrain.follow && !prior.refrain.evolve);
  for (const block of [
    rules, follow + ' ' + follow, rules + ' ' + follow,
    'evolve { shift <- transpose * 6pad }',
    'evolve { abstract <- arrangement * 1 }',
    follow + ' evolve { hue <- transpose * 1turn + transpose * 0.1turn }',
    follow + ' evolve { shift <- transpose * 1st }',
    follow.replace('6st','3.5st'), follow.replace('6st','6beat'),
    follow.replace('0.3','0.6'), follow.replace('0.5','1.5'),
  ]) {
    const bad = engine.check(insert(block),project);
    assert(!bad.ok && bad.line > 0 && bad.message,block);
    assert.equal(engine.current,plan);
  }
});

async function fixture() {
  const wasm = (await WebAssembly.instantiate(binary)).instance.exports;
  wasm.__wasm_call_ctors?.();
  const reserve = (Type,size) => {
    const ptr = wasm.blood_alloc(Type.BYTES_PER_ELEMENT*size,16) >>> 0;
    assert(ptr);
    return {ptr,size,get view() {return new Type(wasm.memory.buffer,ptr,size);}};
  };
  return {wasm,reserve};
}

test('each aligned return reads its own measurements without mutating the original tap',async () => {
  const {wasm,reserve} = await fixture();
  const adapter = createVariations(wasm,reserve,() => {});
  const wire = new Float64Array(2037);
  wire[1976] = wire[2033] = 1;
  wire[1977 + 8*1 + 6] = 0.5;
  wire[1977 + 8*4 + 6] = 6;
  wire[1977 + 8*5 + 5] = 0.25;
  wire[1977 + 8*6 + 7] = -1;
  const {evolve} = adapter.compile(wire);
  wire.fill(0);
  const pairs = [
    {alignment:{tempo:0.25,transpose:0.5,arrangement:0.5}},
    {alignment:{tempo:-0.25,transpose:-0.5,arrangement:0}},
  ];
  const changes = new Float64Array([1,0,0,0,0,2,0,0,0,0]);
  const result = adapter.apply(evolve,pairs,changes);
  const tap = Object.freeze({delta:0.5,key:8,pressure:0.8});
  assert.equal(result[0].evolution.outputs.hue,0.25);
  assert.equal(result[1].evolution.outputs.hue,-0.25);
  assert.deepEqual(adapter.varyTap(tap,result[0]),{delta:0.5625,key:2,pressure:0.4});
  assert.deepEqual(adapter.varyTap(tap,result[1]),{delta:0.4375,key:5,pressure:0.8});
  assert.deepEqual(adapter.apply(evolve,pairs,changes),result);
  assert.throws(() => adapter.apply(evolve,[pairs[0],{}],changes));
  assert.throws(() => adapter.apply(evolve,pairs,changes.subarray(0,9)));
});

test('extended evolution rejects all nonfinite coefficients and measurements atomically',async () => {
  const {wasm,reserve} = await fixture();
  const program = reserve(Float64Array,56), input = reserve(Float64Array,8);
  const output = reserve(Float64Array,7);
  const run = () => wasm.mleko_evolve(program.ptr,56,input.ptr,8,output.ptr,7);
  program.view.fill(0);
  input.view.fill(0);
  input.view[0] = 1;
  assert.equal(run(),7);
  output.view.fill(42);
  for (const a of [program.view,input.view]) {
    for (let i = 0; i < a.length; i++) {
      const original = a[i];
      for (const value of [NaN,Infinity,-Infinity]) {
        a[i] = value;
        assert.equal(run(),0);
        assert(output.view.every(n => n === 42));
      }
      a[i] = original;
    }
  }
})
