import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';

const read = path => readFileSync(new URL('../'+path, import.meta.url));
const binary=read('dist/mleko.wasm');
const example=read('Lock.mleko').toString();
const legacy=read('Carbon.mleko').toString();
const engine=await makeEngine(binary,{events:[],kicks:[]});
const core=engine.carbon;
const near=(x,y,epsilon=1e-10)=>assert(Math.abs(x-y)<epsilon,x+' versus '+y);
const lock='lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)';

test('Carbon Lock handles legacy scores, explicit bypass, implicit enablement and typed offset',()=>{
  const old=engine.compile(legacy);
  assert(old.ok,old.message);
  assert.equal(old.lock,undefined);
  assert.deepEqual(old.pace,[]);
  near(core.pace(19),1);
  assert.throws(()=>core.align(0,1),RangeError);
  const plan=engine.compile(example);
  assert(plan.ok,plan.message);
  assert.deepEqual(plan.lock,{leader:0,follower:1,offset:0,pitch:'preserve',enabled:true});
  assert.deepEqual(plan.pace,[{beat:0,speed:1},{beat:6,speed:1.04},{beat:12,speed:0.98}]);
  assert(Object.isFrozen(plan.lock)&&Object.isFrozen(plan.pace)&&plan.pace.every(Object.isFrozen));
  const implicit=core.check(example.replace(', enabled: true','').replace('offset: 0beat','offset: 0.125beat'));
  assert(implicit.ok && implicit.lock.enabled);
  near(core.align(.25,-1.65,implicit),-1.625);
  const bypass=core.check(example.replace('enabled: true','enabled: false'));
  assert(bypass.ok && !bypass.lock.enabled);
  assert.deepEqual(bypass.pace,plan.pace);
  assert.equal(engine.current,plan);
  assert.equal(core.current,plan);
  near(core.pace(6),1.04);
  near(core.pace(6,old),1);
});

test('Malformed locks, unsupported units, pace order and ranges fail before publication',()=>{
  const plan=engine.compile(example);
  for(const [from,to] of [
    [lock,''], [lock,lock+' '+lock], ['lock(dusk','lock(dawn'],['to: dawn','to: missing'],
    ['master: dawn','master: dusk'], ['pitch: preserve','pitch: shift'],
    ['enabled: true','enabled: 1'], ['offset: 0beat','offset: 1.2beat'],
    ['offset: 0beat','offset: 1s'], ['offset: 0beat','offset: 0'],
    ['pace(0beat','pace(1beat'], ['pace(6beat','pace(0beat'],
    ['pace(6beat','pace(8s'],['pace(12beat','pace(16beat'],['pace(12beat','pace(5beat'],
    ['speed: 1.04','speed: 1.26'],['speed: 0.98','speed: 0.7499'],['speed: 1.04','speed: 1beat']
  ]){
    const bad=engine.compile(example.replace(from,to));
    assert(!bad.ok && bad.line>0 && bad.column>0,from+' / '+to+' '+bad.message);
    assert.equal(engine.current,plan);
    near(core.pace(6),1.04);
  }
  for(const value of [Infinity,-Infinity,NaN,1e13]){
    assert.throws(()=>core.pace(value),RangeError);
    assert.throws(()=>core.align(0,value),RangeError);
    assert.throws(()=>core.align(value,0),RangeError);
  }
});

test('Native pace interpolation is cyclic and continuous, with zero slopes at keys',()=>{
  const plan=engine.compile(example);
  const noPace=core.check(example.replace(/^\s*pace\(.*\)$/gm,''));
  assert(noPace.ok,noPace.message);
  near(core.pace(17,noPace),1);
  const smooth=t=>t*t*(3-2*t);
  for(const [i,a] of plan.pace.entries()){
    const b=plan.pace[i+1]??{...plan.pace[0],beat:plan.cycle};
    for(let j=0;j<=1024;j++) {
      const t=j/1024,expected=a.speed+(b.speed-a.speed)*smooth(t);
      const beat=a.beat+(b.beat-a.beat)*t;
      near(core.pace(beat),expected);
      near(core.pace(beat-4096*plan.cycle),expected);
    }
    near((core.pace(a.beat+1e-6)-core.pace(a.beat-1e-6))/2e-6,0,1e-6);
  }
  const dense=n=>example.replace(/^\s*pace\(.*\)$/gm,'').replace(lock,lock+'\n'+Array.from(
    {length:n},(_,i)=>'pace('+(i/8)+'beat, speed: '+(i%2?1.25:.75)+')').join('\n'));
  const packed=core.check(dense(64));
  assert(packed.ok,packed.message);
  assert.equal(packed.pace.length,64);
  near(core.pace(63/8,packed),1.25);
  assert(!core.check(dense(65)).ok);
  near(core.pace(6),1.04);
});

test('Acquisition keeps the nearest follower beat and requested phase across negative and distant beats',()=>{
  const plan=engine.compile(example.replace('offset: 0beat','offset: 0.375beat'));
  assert(plan.ok,plan.message);
  for(let i=-2000;i<=2000;i++){
    const a=i*75.143,b=i*.91;
    const aligned=core.align(a,b);
    assert(Math.abs(aligned-b)<=.5+1e-9);
    near(aligned-a-.375, Math.round(aligned-a-.375),1e-8);
  }
  near(core.align(3,.875),1.375);
  engine.wasm.memory.grow(1);
  near(core.align(4,1.43),1.375);
  near(core.pace(12),.98);
});

test('Lock editor addresses exact tokens, preserves comments and retargets both references atomically',()=>{
  const text=example.replaceAll('dawn','lock').replaceAll('dusk','pace')
    .replace('pitch: preserve','pitch: preserve # offset: 0.3beat\n')
    .replaceAll('\n','\r\n');
  const syntax=carbonSyntax(text);
  assert.equal(syntax.lock.follower.text,'pace');
  assert.equal(syntax.lock.to.text,'lock');
  assert.equal(syntax.lock.enabled.text,'true');
  assert.equal(syntax.pace.length,3);
  const swap=syntax.setMaster('pace','lock');
  const reversed=core.check(swap);
  assert(reversed.ok,reversed.message);
  assert.equal(reversed.master,1);
  assert.equal(reversed.lock.follower,0);
  const changed=syntax.replace([[syntax.lock.offset,.25],[syntax.pace[1].speed,1.13],[syntax.pace[2].beat,14]]);
  assert.equal(changed,text.replace('offset: 0beat','offset: 0.25beat').replace('speed: 1.04','speed: 1.13').replace('12beat','14beat'));
  assert(core.check(changed).ok);
  const bypass=syntax.setLock(false,'pace');
  assert.equal(bypass,text.replace('enabled: true','enabled: false'));
  assert.equal(carbonSyntax(bypass).setLock(true,'pace'),text);
  const old=legacy.replace('16beat) {','16beat) # ignore {\n  {');
  const inserted=carbonSyntax(old).setLock(true,'dusk');
  assert(core.check(inserted).lock.enabled);
  const implicit=example.replace(', enabled: true','');
  assert.equal(carbonSyntax(implicit).setLock(false,'dusk'),example.replace('enabled: true','enabled: false'));
});
