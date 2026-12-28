import test from 'node:test';
import assert from 'node:assert/strict';
import {createGesturePass} from '../src/carbon-trace.mjs';

test('Trace captures beat positions, coalesces hand jitter and replaces only the punched interval',()=>{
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
  assert(next.some(p=>p.beat===2.9375 && p.value===0));
  assert.equal(base[2].value,.5);
});

test('Trace gives each lane both endpoints, preserves peaks and bounds stored events',()=>{
  const take=createGesturePass({capacity:400,limit:8});
  for(let i=0;i<200;i++){
    take.push('ring.morph',i/48,i===100?1:0);
    take.push('dusk.sub',i/48,i/199);
  }
  assert(!take.push('mix.volume',6,.5));
  assert(take.full && take.size===400);
  const keys=take.finish([]);
  assert(keys.length<=8);
  assert.deepEqual(keys.filter(p=>p.target==='dusk.sub').map(p=>p.value),[0,1]);
  assert(keys.some(p=>p.value===1 && p.target==='ring.morph'));
  assert.throws(()=>take.finish([],3),/free keys/);
  assert.equal(take.finish([]).length,keys.length);
});

test('Invalid and unrepresentable input cannot poison a pass',()=>{
  const pass=createGesturePass();
  for(const beat of [NaN,Infinity,65536])assert(!pass.push('a',beat,1));
  assert(!pass.push('a',2,NaN));
  assert(!pass.push('a',2,1,-1));
  assert.deepEqual(pass.finish([]),[]);
  assert(pass.push('a',-3,1.1));
  assert.deepEqual(pass.finish([]),[{target:'a',beat:0,value:1,curve:'linear'}]);
});
