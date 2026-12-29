import test from 'node:test';
import assert from 'node:assert/strict';
import {proposals} from '../synapse/session/agents.mjs';

const policy={correction:{eq:4,ratio:3,width:25}};
const row=(at,side)=>({at,duration:1,level:-12,side,bands:[35,45,20],crest:14,ticks:[0,.48,1]});
const pair={alignment:{pairs:[
  {i:0,a:'drop',mix:row(0,35),ref:row(2,20)},
  {i:2,a:'verse',mix:row(2,20),ref:row(0,35)}
]}};
const take=events=>({rate:48000,frames:144000,base:{hz:1000,gain:0,spread:100,threshold:-18,ratio:1},events});
const move=(frame,value,key='gain')=>({frame,value,key});
const find=(name,t,p=pair)=>proposals(t,p,policy).find(a=>a.name===name)?.take.events;

test('Motion smooths nonuniform interleaved turns without crossing holds or changing originals',()=>{
  const t=take([move(0,0),move(5,200,'hz'),move(10,3),move(40,2),move(12000,-2)]);
  const saved=structuredClone(t);
  const edits=proposals(t,pair,policy);
  const motion=edits.find(a=>a.name==='Motion').take;
  assert.deepEqual(motion.events,t.events.with(2,move(10,2.38)));
  for(const edit of edits){
    assert.ok(edit.reason);
    edit.take.events[0].value=-1;edit.take.base.ratio=3;
  }
  assert.deepEqual(t,saved);
});

test('Pulse respects drifted beats, simultaneous controls, gaps and track end',()=>{
  const t=take([move(24000,1),move(24000,110,'spread'),move(24200,2),move(72000,2),move(143999,3)]);
  const pulse=find('Pulse',t);
  assert.deepEqual(pulse.map(e=>e.frame),[23520,23520,23720,72000,143999]);
  const noTicks={profiles:[[row(0,10)],[row(0,10)]].map(list=>list.map(s=>({...s,ticks:null})))};
  assert.equal(find('Pulse',t,noTicks),undefined);
});

test('Balance follows reordered reference pairs and leaves unmatched and silent moments alone',()=>{
  const t=take([move(0,100,'spread'),move(48000,96,'spread'),move(96000,124,'spread')]);
  const edited=find('Balance',t);
  assert.deepEqual(edited.map(e=>e.value),[96,96,125]);
  const quiet=structuredClone(pair);
  for(const {mix} of quiet.alignment.pairs)mix.level=-120;
  assert.equal(find('Balance',t,quiet),undefined);
});

test('Balance selects the active EQ band and respects compressor and gain limits',()=>{
  const p=structuredClone(pair);
  Object.assign(p.alignment.pairs[0].ref,{bands:[45,45,10],crest:9});
  const t=take([move(20,100,'hz'),move(21,3.98),move(22,2.9,'ratio'),move(23,6000,'hz'),
    move(24,1),move(25,-47.8,'threshold')]);
  assert.deepEqual(find('Balance',t,p).map(e=>e.value),[100,4,3,6000,.4,-48]);
});

test('High resolution suggestions retain every event even when evidence is weak',()=>{
  const t=take(Array.from({length:100001},(_,i)=>move(i,i%2?1.21:1)));
  const options=proposals(t,null,policy);
  assert.deepEqual(options.map(p=>p.name),['Motion','Restraint']);
  for(const {take:{events}} of options){
    assert.equal(events.length,100001);
    assert.ok(events.every((e,i)=>e.frame===i&&e.value===+e.value.toFixed(2)));
  }
  assert.deepEqual(proposals(take([]),pair,policy),[]);
  assert.deepEqual(proposals(take([move(0,0)]),pair,policy),[]);
});
