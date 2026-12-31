import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const example=read('Phrase.mleko').toString();
const locked=read('Lock.mleko').toString();
const original=read('Carbon.mleko').toString();
const add=rules=>locked.replace('    pace(0beat','    '+rules+'\n    pace(0beat');
const phrase='phrase(length: 16beat, search: 32beat, confidence: 0.65)';
const check=source=>{
  const plan=core.check(source);
  assert(plan.ok,plan.message);
  return plan;
};

test('Carbon uses native phrase rules with optional weights, ordered overrides and distinct deck names',()=>{
  assert.deepEqual(check(example).phrase,{length:16,search:32,confidence:.65,enabled:true,
    weights:{buildup:.8,drop:1,breakdown:.75},cues:[]});
  const source=add('cue(dawn.drop, at: 32beat) pair(buildup, weight: 0) '+phrase+
    ' cue(dusk.drop, at: 32beat) cue(dawn.drop, at: 64beat) cue(dusk.breakdown, at: 95beat)'+
    ' cue(dusk.buildup, at: 5beat) # cue(bogus.drop, at: 18beat)')
    .replaceAll('dawn','pair').replaceAll('dusk','cue');
  const compiled=engine.compile(source);
  assert(compiled.ok,compiled.message);
  const p=compiled.phrase;
  assert(p.enabled && Object.isFrozen(p) && Object.isFrozen(p.weights));
  assert.deepEqual(p.weights,{buildup:0,drop:1,breakdown:1});
  assert(Object.isFrozen(p.cues) && p.cues.every(Object.isFrozen));
  assert.deepEqual(p.cues,[
    {deck:0,kind:'drop',beat:32},{deck:1,kind:'drop',beat:32},
    {deck:0,kind:'drop',beat:64},{deck:1,kind:'breakdown',beat:95},
    {deck:1,kind:'buildup',beat:5}
  ]);
  assert.throws(()=>{p.cues[1].beat=0;}, TypeError);
  const off=check(add('phrase(length: 1beat, search: 128beat, confidence: 1, enabled: false)'));
  assert(!off.phrase.enabled && off.lock.enabled);
  assert.deepEqual(off.phrase.weights,{buildup:1,drop:1,breakdown:1});
  assert.deepEqual(off.phrase.cues,[]);
});

test('Malformed phrase declarations and mismatched deck markers never replace the live plan',()=>{
  const plan=engine.compile(example);
  assert(plan.ok,plan.message);
  const pair='pair(drop, weight: 0.15)';
  const cue='cue(dawn.drop, at: 21beat)';
  for(const bad of [
    phrase+' '+phrase,phrase.replace('16beat','0beat'),phrase.replace('16beat','129beat'),
    phrase.replace('16beat','4bar'),phrase.replace('16beat','16.5beat'),
    phrase.replace('32beat','1s'),phrase.replace('32beat','128.125beat'),
    phrase.replace('32beat','0beat'),phrase.replace('32beat','129beat'),
    phrase.replace('0.65','0.59'),phrase.replace('0.65','1.01'),
    phrase.replace('0.65','0.65, enabled: 0'),pair,cue,
    phrase+' '+pair+' '+pair,phrase+' pair(flow, weight: 0.5)',
    phrase+' pair(buildup, weight: 1.3)',phrase+' pair(drop, weight: 1beat)',
    phrase+' '+cue+' '+cue,phrase+' cue(unknown.drop, at: 12beat)',
    phrase+' cue(dawn.drop, at: 8beat) cue(dawn.buildup, at: 8beat)',
    phrase+' cue(dawn.flow, at: 0beat)',phrase+' cue(dawn.drop, at: 1000001beat)',
    phrase+' cue(dusk.breakdown, at: 1s)',phrase+' cue(dawn.drop, at: 1.5beat)'
  ]){
    const error=engine.compile(add(bad));
    assert(!error.ok && error.line>0 && error.column>0 && error.message,bad);
    assert.equal(engine.current,plan);
    assert.equal(core.current,plan);
    assert.equal(core.pace(6),1.04);
  }
  const noLock=engine.compile(original.replace('at(0beat',phrase+' at(0beat'));
  assert(!noLock.ok && /requires.*lock/.test(noLock.message));
  assert.equal(engine.current,plan);
});

test('Carbon phrase extension at capacity coexists with full pace records and legacy previews',()=>{
  const pace=Array.from({length:64},(_,i)=>'pace('+i/8+'beat, speed: '+(i%2?1.25:.75)+')').join('\n');
  const markers=n=>Array.from({length:n},(_,i)=>'cue(dusk.buildup, at: '+(i===63?1000000:i)+'beat)').join('\n');
  const packed=n=>add('phrase(length: 128beat, search: 1beat, confidence: 0.6)\n'+markers(n))
    .replace(/^\s*pace\(.*\)$/gm,'').replace('at(0beat',pace+'\nat(0beat');
  const plan=engine.compile(packed(64));
  assert(plan.ok,plan.message);
  assert.equal(plan.phrase.cues.length,64);
  assert.equal(plan.phrase.cues[0].beat,0);
  assert.equal(plan.phrase.cues.at(-1).beat,1000000);
  assert.equal(plan.pace.length,64);
  const live=core.frame({a:{beat:5},b:{beat:1}});
  for(const code of [locked,original]){
    const preview=check(code);
    assert.equal(preview.phrase,undefined);
    assert.equal(core.pace(6,preview),code===locked?1.04:1);
    assert(!core.check(packed(65)).ok);
    engine.wasm.memory.grow(1);
    assert.equal(core.pace(63/8),1.25);
    assert.deepEqual(core.frame({a:{beat:5},b:{beat:1}}),live);
    assert.equal(core.current,plan);
    assert.equal(plan.phrase.cues.at(-1).beat,1000000);
  }
  assert.equal(engine.compile(original).phrase,undefined);
  assert.equal(core.pace(63/8,plan),1.25);
});
