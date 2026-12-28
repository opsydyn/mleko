import test from 'node:test';
import assert from 'node:assert/strict';
import {createGesturePass,gestureParts} from '../src/carbon-trace.mjs';

test('Trace captures beat positions, snaps only on request and replaces only the punched interval',()=>{
  const take=createGesturePass(),a='mix.position',b='ring.scatter';
  const base=[0,1,2,4,6].map(beat=>({target:a,beat,value:.5,curve:'smooth'}));
  base.push({target:b,beat:2,value:1,curve:'hold'});
  take.push(a,1.94,.1,.25);
  take.push(a,1.99,0,.25);
  take.push(a,4,1,.25);
  take.push(a,3,.75,.25);
  assert.equal(take.size,3);
  assert.deepEqual(take.points(a).map(p=>p.beat),[2,3,4]);
  const next=take.finish(base);
  assert.equal(next.filter(p=>p.target===a&&p.beat===2).length,1);
  assert.equal(next.find(p=>p.target===a&&p.beat===2).value,0);
  assert(next.includes(base[0])&&next.includes(base[1])&&next.includes(base[4])&&next.includes(base[5]));
  assert.equal(next.find(p=>p.target===a&&p.beat===2).curve,'hold');
  assert.equal(base[2].value,.5);
});

test('Free capture keeps adjacent floats, tiny movements, rests and rapid repeated values across page boundaries',()=>{
  const take=createGesturePass(),key='ring.morph',sub='dusk.sub';
  const n=7500;
  for(let i=n-1;i>=0;i--){
    assert(take.push(key,i/3000, i===429?Number.MIN_VALUE:(i%499)/499));
    assert(take.push(sub,i/3000,1));
  }
  assert(take.push(sub,1+Number.EPSILON,.12345678901234566));
  assert(take.push(sub,1,1-Number.EPSILON));
  assert.equal(take.size,2*n+1);
  const keys=take.finish([]);
  assert.equal(keys.length,take.size);
  assert.equal(take.points(key)[429].value,Number.MIN_VALUE);
  const lane=take.points(sub);
  assert.equal(lane[3000].value,1-Number.EPSILON);
  assert.equal(lane[3001].beat,1+Number.EPSILON);
  assert.equal(lane[3001].value,.12345678901234566);
  assert.equal(take.points(key,0,3,1).length<500,true);
  assert.deepEqual(take.finish([]),keys);
});

test('Invalid and unrepresentable input cannot poison a pass',()=>{
  const pass=createGesturePass();
  for(const beat of [NaN,Infinity,1000001])assert(!pass.push('a',beat,1));
  assert(!pass.push('a',2,NaN));
  assert(!pass.push('a',2,1,-1));
  assert.deepEqual(pass.finish([]),[]);
  assert(pass.push('a',-3,1.1));
  assert.deepEqual(pass.finish([]),[{target:'a',beat:0,value:1,curve:'linear'}]);
});

import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

test('Oversize recovery emits independently playable scores and preserves every absolute key',async()=>{
  const read=file=>readFileSync(new URL('../'+file,import.meta.url));
  const base=read('Longplay.mleko').toString();
  const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
  const old=engine.compile(base),pass=createGesturePass();
  for(let i=0;i<5000;i++)pass.push('mix.volume',i*.1234,i/5001);
  const keys=pass.finish(old.gestures);
  const parts=[...gestureParts(base,keys,carbonSyntax,48000)];
  assert(parts.length>5);
  const actual=[];
  for(const [i,part] of parts.entries()){
    assert.equal(part.number,i+1);
    assert.equal(part.last,i===parts.length-1);
    assert(Buffer.byteLength(part.source)<=48000);
    const plan=engine.check(part.source);
    assert(plan.ok,plan.message);
    assert.deepEqual(plan.controls,old.controls);
    actual.push(...plan.gestures);
  }
  assert.deepEqual(actual,keys.sort((a,b)=>a.beat-b.beat));
});
