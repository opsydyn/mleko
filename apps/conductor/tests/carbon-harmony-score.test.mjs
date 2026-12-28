import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{kicks:[],events:[]});
const core=engine.carbon;
const score=read('Harmony.mleko').toString();
const phrase=read('Phrase.mleko').toString();
const lock=read('Lock.mleko').toString();
const base=read('Carbon.mleko').toString();
const rule='harmony(mode: exact, limit: 6st, confidence: 0, change: 1beat)';
const add=(body,text=lock)=>text.replace('    at(0beat','    '+body+'\n    at(0beat');
const check=text=>{
  const plan=core.check(text);
  assert(plan.ok,plan.message);
  return plan;
};

test('Blood compiles harmonic policy independently of phrase matching and tempo automation',()=>{
  const demo=check(score);
  assert.deepEqual(demo.harmony,{mode:'compatible',limit:3,confidence:.55,change:4,enabled:true,keys:[]});
  const before=check(phrase);
  for(const lane of ['lock','pace','phrase','keys','routes','reactions'])
    assert.deepEqual(demo[lane],before[lane]);
  const plain=check(add(rule));
  assert.deepEqual(plain.harmony,{mode:'exact',limit:6,confidence:0,change:1,enabled:true,keys:[]});
  assert.equal(plain.phrase,undefined);
  const off=check(add('harmony(mode: compatible, limit: 0st, confidence: 1, change: 64beat, enabled: false)'));
  assert.deepEqual(off.harmony,{mode:'compatible',limit:0,confidence:1,change:64,enabled:false,keys:[]});
  assert.equal(off.lock.enabled,true);
});

test('All key spellings, auto and none are typed, immutable and attached to the correct deck',()=>{
  const roots=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  const names=['major','minor'].flatMap(mode=>roots.map(r=>r+'_'+mode));
  const changes=names.map((value,i)=>'key(dawn, at: '+i+'beat, value: '+value+')');
  const input=add(changes.join('\n')+'\n'+rule+' key(dusk, at: 12beat, value: none) key(dusk, at: 3beat, value: auto)')
    .replaceAll('dawn','harmony').replaceAll('dusk','key');
  const {harmony}=check(input);
  assert.deepEqual(harmony.keys,[...names.map((_,key)=>({deck:0,beat:key,key})),
    {deck:1,beat:12,key:-1},{deck:1,beat:3,key:-2}]);
  assert(Object.isFrozen(harmony)&&Object.isFrozen(harmony.keys)&&harmony.keys.every(Object.isFrozen));
  assert.throws(()=>harmony.keys[0].key=8,TypeError);
});

test('Malformed harmony and conflicting overrides cannot disturb playback or previous previews',()=>{
  const live=engine.compile(score);
  assert(live.ok,live.message);
  const frame=core.frame({a:{beat:7},b:{beat:18}});
  const key='key(dawn, at: 8beat, value: F_minor)';
  const errors=[key,rule+' '+rule,rule.replace('exact','parallel'),rule.replace('6st','7st'),
    rule.replace('6st','3.5st'),rule.replace('6st','3beat'),rule.replace('1beat','0beat'),
    rule.replace('1beat','65beat'),rule.replace('1beat','1.5beat'),rule.replace('1beat','1st'),
    rule.replace('confidence: 0','confidence: 1.01'),rule.replace(')',' , enabled: yes)'),
    rule+' '+key+' '+key.replace('F_minor','auto'),
    ...['Fs_minor','F_major7','C','bb_minor','None','F#_minor'].map(value=>rule+' '+key.replace('F_minor',value)),
    ...['2s','8.25beat','1000001beat'].map(value=>rule+' '+key.replace('8beat',value)),
    rule+' '+key.replace('dawn','missing')];
  for(const invalid of [...errors.map(e=>add(e)),add(rule,base)]){
    const bad=engine.compile(invalid);
    assert(!bad.ok&&bad.line>0&&bad.column>0&&bad.message,invalid);
    assert.equal(engine.current,live);
    assert.equal(core.current,live);
    assert.deepEqual(frame,core.frame({a:{beat:7},b:{beat:18}}));
  }
});

test('Maximum harmony record survives previews of all legacy record sizes and memory growth',()=>{
  const rows=Array.from({length:64},(_,i)=>'key(dawn, at: '+(i===63?1000000:i)+'beat, value: Bb_minor)');
  const cues=Array.from({length:64},(_,i)=>'cue(dusk.drop, at: '+i+'beat)');
  const pace=Array.from({length:64},(_,i)=>'pace('+i/4+'beat, speed: 1)');
  const text=add([...rows,...cues,...pace].join('\n'),score.replace(/^    pace\(.*\)$/gm,''));
  const plan=engine.compile(text);
  assert(plan.ok,plan.message);
  assert.equal(plan.pace.length,64);
  assert.equal(plan.phrase.cues.length,64);
  assert.equal(plan.harmony.keys.length,64);
  assert.deepEqual(plan.harmony.keys[63],{deck:0,beat:1000000,key:22});
  assert(!core.check(add('key(dusk, at: 0beat, value: C_major)',text)).ok);
  const frame=core.frame({a:{beat:1},b:{beat:3}});
  for(const small of [phrase,lock,base]){
    assert.equal(check(small).harmony,undefined);
    assert.equal(core.current,plan);
    engine.wasm.memory.grow(1);
    assert.deepEqual(core.frame({a:{beat:1},b:{beat:3}}),frame);
    assert.equal(core.pace(4,plan),1);
  }
  assert.equal(engine.compile(base).harmony,undefined);
  assert.equal(core.pace(7,plan),1);
});
