import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {judgeKernel} from '../synapse/judgement/kernel.mjs';

const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const bytes=read('synapse.wasm'),text=String(read('judgement/Judgement.mleko'));
const compile=await compiler(bytes,...Array(15).fill(true));
const policy=compile(text,5).memory.judgement,score=await judgeKernel(bytes);
const zero={spectrum:0,dynamics:0,stereo:0,loudness:0,transitions:0};

test('Judgement compiles the shipped score and keeps Countertake permissions independent',async()=>{
  const old=await compiler(bytes,...Array(14).fill(true));
  const prior=text.replace(/judgement\s*\{[^}]*\}/,'');
  const current=compile(text,5),previous=old(prior,5);
  assert.deepEqual(current.memory.judgement,{renders:5,spectrum:30,dynamics:20,stereo:20,loudness:15,transitions:15});
  delete current.memory.judgement;
  assert.deepEqual(current,previous);
  assert.throws(()=>old(text,5));
  assert.throws(()=>compile(prior,5));
  assert.throws(()=>compile(text,4),/Missing configured agent/);
  for(const renders of [2,12])
    assert.equal(compile(text.replace('renders 5','renders '+renders),5).memory.judgement.renders,renders);
});

test('Judgement requires a bounded integer render count, all five weights, a 100 total and human approval',()=>{
  for(const bad of ['renders 1','renders 13','renders 2.5','renders 5 renders 5',''])
    assert.throws(()=>compile(text.replace('renders 5',bad),5),/Line /);
  for(const bad of ['stereo 19','stereo 21','stereo 20.0','stereo 101','stereo -1','stereo 20 stereo 20',''])
    assert.throws(()=>compile(text.replace('stereo 20',bad),5),/Line /);
  for(const bad of ['approval agent','approval auto','approval human approval human',''])
    assert.throws(()=>compile(text.replace(/(transitions 15\s*)approval human/,(_,prefix)=>prefix+bad),5),/Line /);
  assert.throws(()=>compile(text.replace('loudness 15','loudness 16'),5),/weights must total 100/);
  assert.deepEqual(compile(text,5).memory.judgement,policy);
});

test('Blood ranks the same evidence differently under changed priorities and rounds only the final score',()=>{
  const a={...zero,spectrum:.1,transitions:.9},b={...zero,spectrum:.9,transitions:.1};
  assert.equal(score(policy,zero),100);
  assert.equal(score(policy,{spectrum:1,dynamics:1,stereo:1,loudness:1,transitions:1}),0);
  assert.equal(score(policy,a),83.5);
  assert.ok(score(policy,a)>score(policy,b));
  assert.equal(score(policy,{...zero,loudness:1/7}),97.86);
  const priority=text.replace('spectrum 30','spectrum 0').replace('transitions 15','transitions 45');
  const changed=compile(priority,5).memory.judgement;
  assert.ok(score(changed,a)<score(changed,b));
  for(const key of Object.keys(zero)){
    const focus={...zero,[key]:100};
    assert.equal(score(focus,{...zero,[key]:.6312}),36.88);
  }
});

test('Judgement rejects missing, coerced, nonfinite or out-of-range measurements and malformed weights',()=>{
  for(const bad of [NaN,Infinity,-Infinity,undefined,null,'0.5',-.0001,1.0001])
    assert.throws(()=>score(policy,{...zero,dynamics:bad}),/dynamics loss/);
  for(const bad of [NaN,Infinity,-100,2**32+20,20.5,undefined,null,'20'])
    assert.throws(()=>score({...policy,dynamics:bad},zero),/dynamics weight/);
  assert.throws(()=>score({...policy,stereo:19},zero),/total 100/);
  assert.equal(score(policy,zero),100);
});

test('The native Judgement ABI validates both vector sizes and values without relying on the host',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const a=w.blood_alloc(20,16),b=w.blood_alloc(40,16);
  const weights=new Uint32Array(w.memory.buffer,a,5),losses=new Float64Array(w.memory.buffer,b,5);
  weights.set([10,20,30,40,0]);losses.set([0,0,1,0,0]);
  assert.equal(w.mleko_judgement_score(a,5,b,5),7000);
  assert.ok(w.mleko_judgement_score(a,4,b,5)>10000);
  assert.ok(w.mleko_judgement_score(a,5,b,4)>10000);
  for(const bad of [NaN,Infinity,-1,1.1]){
    losses[4]=bad;
    assert.ok(w.mleko_judgement_score(a,5,b,5)>10000);
  }
  losses[4]=0;weights[4]=1;
  assert.ok(w.mleko_judgement_score(a,5,b,5)>10000);
});
