import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tasteKernel} from '../synapse/taste/kernel.mjs';
import {profile,evidence,passageId} from '../synapse/taste/profile.mjs';
import {refinement} from '../synapse/taste/agent.mjs';
import {trials} from '../synapse/blindfold/trials.mjs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';

const bytes=readFileSync(new URL('../synapse/synapse.wasm',import.meta.url));
const kernel=await tasteKernel(bytes),abx=await blindKernel(bytes);
const rules={consent:'explicit',retain:30,confidence:95,minimum:3,agreement:75,influence:10};
const blind={trials:12,listen:500,fade:12,confidence:95};
const signal=Float32Array.from({length:8000},(_,i)=>.15*Math.sin(i*.1));
const dry={left:signal,right:signal.slice(),rate:8000},wide={...dry,right:signal.map(x=>x*.5)};
const passage={start:0,rate:8000,frames:8000};
const levels=[{matched:-23,gain:0},{matched:-23,gain:-2}];
function run(preferred=1,wrong=0){
  let now=0,n=0;
  const session=trials(blind,abx,()=>n++%4);
  for(let i=0;i<12;i++){
    const {a,x}=abx.route(i%4);
    for(const label of ['a','b','x']){
      session.listen(label,now,()=>0);now+=.5;
    }
    session.answer((i>=wrong)===(a===x)?'a':'b',preferred===null?null:preferred===a?'a':'b',now);
  }
  return {...session.result(),policy:blind,levels,passage};
}
const report=run();
const accept=(r=report,clips=[dry,wide])=>evidence(kernel,rules,blind,r,clips);
const observation=accept().entry;
const day=86400000,now=40*day;
const row=(id,partial={})=>({...observation,saved:now-day,expires:now+day,id,...partial});
const model=(rows,r=rules)=>profile(kernel,r,blind,rows,now);

test('Taste follows the preferred sound across random labels and reversed source order',()=>{
  const reverse=accept(run(0),[wide,dry]);
  assert.equal(observation.width,1);
  assert.equal(reverse.entry.width,-1);
  assert.equal(reverse.direction,-1);
  assert.equal(model([row('a'),row('b',reverse.entry),row('c')]).weights.width,10);
  assert.equal(accept(run(null)).entry,undefined);
  assert.equal(accept(run(1,4)).entry,undefined);
  assert.equal(accept(report,[dry,dry]).entry,undefined);
});

test('Incomplete or inconsistent reports, mismatched scores and unlevelled sources fail closed',()=>{
  for(const extra of [{rounds:report.rounds.slice(1)},{total:11},{correct:10},{preferences:[6,6]},
    {neutral:1},{policy:{...blind,listen:250}},{levels:[levels[0],{matched:-18,gain:0}]}])
    assert.throws(()=>accept({...report,...extra}),/complete/);
  for(const extra of [{x:3},{answer:'x'},{preference:'unknown'},{b:0},{correct:false}]){
    const copy=structuredClone(report);
    Object.assign(copy.rounds[0],extra);
    assert.throws(()=>accept(copy),/complete/);
  }
  assert.equal(accept({...report,probability:1,significant:false}).direction,1);
});

test('One passage cannot dominate and stricter confidence and retention can withhold earlier evidence',()=>{
  const a=row('a'),b=row('b'),c=row('c',{correct:10});
  assert.equal(model([a,a,b]).weights.width,0);
  assert.equal(model([a,b,c]).weights.width,10);
  assert.equal(model([a,b,c],{...rules,confidence:99}).weights.width,0);
  assert.equal(profile(kernel,rules,{...blind,confidence:99},[a,b,c],now).weights.width,0);
  assert.equal(model([a,b,c],{...rules,retain:1}).history.length,0);
  assert.equal(model([a,b,{...c,expires:now}]).weights.width,0);
  const d=row('d',{width:-1});
  assert.equal(model([a,b,d]).weights.width,0);
  assert.equal(model([a,b,c,d]).weights.width,5);
  assert.equal(model([a,b,c],{...rules,influence:0}).weights.width,0);
});

test('Local duplicate keys use only the actual dry samples and clock of the cue',async()=>{
  const key=await passageId(dry,passage);
  assert.match(key,/^[0-9a-f]{64}$/);
  assert.equal(await passageId({...dry,name:'another name'},passage),key);
  assert.notEqual(await passageId(wide,passage),key);
  assert.notEqual(await passageId({...dry,rate:16000},{...passage,rate:16000}),key);
  const repeat=Float32Array.from([...signal,...signal]);
  assert.equal(await passageId({left:repeat,right:repeat,rate:8000},{...passage,start:8000}),key);
  await assert.rejects(passageId(dry,{...passage,start:-1}));
});

test('Local Taste suggestions are reversible, timing-preserving and bounded by both policies',()=>{
  const limits={eq:4,width:25,ratio:3};
  const take={base:{hz:100,threshold:-12,gain:0,spread:100,ratio:1},events:[
    ['gain',2],['hz',4000],['gain',2],['ratio',2],['threshold',-20],['spread',90],['spread',100]
  ].map(([key,value],frame)=>({frame,key,value}))};
  const before=structuredClone(take);
  assert.equal(refinement(take,{tone:0,dynamics:0,width:0},limits),null);
  const idea=refinement(take,{tone:10,dynamics:10,width:-10},limits);
  assert.deepEqual(idea.take.events.map(e=>e.value),[1.8,4000,2.2,1.9,-20,88.5,100]);
  assert.deepEqual(idea.take.events.map(e=>e.frame),take.events.map(e=>e.frame));
  assert.deepEqual(take,before);
  assert.throws(()=>refinement(take,{tone:21},limits));
});
