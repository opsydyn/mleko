import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{kicks:[],events:[]});
const core=engine.carbon;
const score=name=>read(name+'.mleko').toString();
const example=score('Timbre');
const base=score('Lock');
const rule='timbre(formants: 0, bass: 1, transients: 0.5)';
const harmony='harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat)';
const prepend=(source,row)=>source.replace('cycle: 16beat) {','$&\n    '+row);
function check(text) {
  const plan=core.check(text);
  assert(plan.ok,plan.message);
  return plan;
}

test('Timbre adds one immutable policy to Handoff without changing its automation',()=>{
  const demo=check(example);
  assert.deepEqual(demo.timbre,{formants:.85,bass:.9,transients:.8,enabled:true});
  assert(Object.isFrozen(demo.timbre));
  assert.throws(()=>demo.timbre.bass=0,TypeError);
  const original=check(score('Handoff'));
  assert.deepEqual({...demo,timbre:undefined},original);
  const state={a:{beat:3},b:{beat:12},handoff:{leader:1,tension:.75,mix:.63,resolve:.4}};
  assert.deepEqual(core.frame(state,demo),core.frame(state,original));
});

test('Timbre can precede harmony and lock without needing phrase matching or transitions',()=>{
  const source=prepend(base,rule+'\n    '+harmony).replaceAll('dawn','timbre');
  const plan=check(source);
  assert.deepEqual(plan.timbre,{formants:0,bass:1,transients:.5,enabled:true});
  assert.equal(plan.transition,undefined);
  assert.equal(plan.phrase,undefined);
  assert.equal(plan.decks[0].name,'timbre');
  const off='timbre(formants: 1, bass: 0, # attacks\n transients: 0, enabled: false)';
  assert.deepEqual(check(source.replace(rule,off)).timbre,
    {formants:1,bass:0,transients:0,enabled:false});
  const muted=check(source.replace('enabled: true','enabled: false'));
  assert.equal(muted.lock.enabled,false);
  assert.deepEqual(muted.timbre,plan.timbre);
});

test('Invalid strengths, units, options and dependencies leave the live policy intact',()=>{
  const live=engine.compile(example);
  assert(live.ok,live.message);
  const sample={a:{beat:2},b:{beat:5}},frame=core.frame(sample);
  const badRows=[rule+' '+rule,
    ...[['formants: 0','formants: -0.1'],['formants: 0','formants: 1beat'],
      ['bass: 1','bass: 1.01'],['bass: 1','bass: 1st'],['transients: 0.5','transients: 2'],
      ['transients: 0.5','transients: false'],['formants','bass'],['bass','tone'],
      [', transients: 0.5',''],[')',', enabled: 1)'],[')',', enabled: true, enabled: false)']]
      .map(([from,to])=>rule.replace(from,to))];
  for(const row of badRows){
    const invalid=engine.compile(prepend(base,row+' '+harmony));
    assert(!invalid.ok&&invalid.message&&invalid.line>0&&invalid.column>0,row);
    assert.equal(engine.current,live);
    assert.equal(core.current,live);
    assert.deepEqual(core.frame(sample),frame);
  }
  for(const source of [base,score('Carbon'),prepend(score('Carbon'),harmony)]){
    const text=prepend(source,rule);
    const bad=engine.compile(text);
    assert.match(bad.message,/Timbre requires lock and harmony/);
    assert.equal(bad.offset,text.indexOf(rule));
    assert.equal(engine.current,live);
  }
});

test('Timbre survives full harmonic key storage, legacy previews and WASM memory growth',()=>{
  const rows=Array.from({length:64},(_,i)=>'key(dawn, at: '+i+'beat, value: C_major)');
  const plan=engine.compile(prepend(example,rows.join('\n')));
  assert(plan.ok,plan.message);
  assert.equal(plan.harmony.keys.length,64);
  assert.deepEqual(plan.harmony.keys.at(-1),{deck:0,beat:63,key:0});
  const input={a:{beat:1},b:{beat:4}},frame=core.frame(input);
  for(const name of ['Handoff','Harmony','Phrase','Lock','Carbon']){
    assert.equal(check(score(name)).timbre,undefined);
    assert.equal(core.current,plan);
    engine.wasm.memory.grow(1);
    assert.deepEqual(core.frame(input),frame);
    assert.equal(plan.transition.resolve,'native_key');
    assert.equal(plan.timbre.formants,.85);
  }
});
