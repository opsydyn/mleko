import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recommend,refinement} from '../synapse/context/advice.mjs';
import {score,sessionCompiler} from '../synapse/session/score.mjs';
import {sessionReader} from '../synapse/session/timeline.mjs';

const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const correction={eq:4,width:25,ratio:3};
const weights={tone:10,dynamics:10,width:10};
const rate=24000;
const move=(frame,key,value)=>({frame,key,value});
const base={hz:100,gain:2,threshold:-20,ratio:2,spread:110};
const take={rate,frames:200,base,events:[
  move(2,'spread',115),move(30,'gain',3),move(40,'hz',1000),
  move(42,'hz',5000),move(75,'ratio',1.5),move(100,'spread',105),
  move(170,'threshold',-15)
]};
const read=t=>sessionReader({take:t,sections:[]});
const spans=[{start:10,end:100},{start:120,end:140}];

test('Only matching sections change, including held moves, with exact restoration on the first excluded sample',()=>{
  const before=structuredClone(take);
  const idea=refinement(take,weights,correction,spans);
  assert.equal(idea.name,'Context');
  assert.deepEqual(idea.take.base,take.base);
  assert.deepEqual(parse(score(idea.take),correction),idea.take);
  assert.deepEqual(take,before);
  const dry=read(take),wet=read(idea.take);
  for(let i=0;i<take.frames;i++){
    const old=dry(i).direct,next=wet(i).direct;
    if(!spans.some(s=>s.start<=i&&i<s.end))assert.deepEqual(next,old);
    else{
      assert.equal(next.gain,i<30?1.8:i<40?2.7:i<42?3:3.1);
      assert.equal(next.ratio,i<75?1.9:1.45);
      assert.equal(next.spread,i<100?116:107);
    }
  }
  // The recorded spread at the exact exit supersedes the prior latch.
  assert.deepEqual(idea.take.events.filter(e=>e.frame===100&&e.key==='spread'),[move(100,'spread',105)]);
  assert.deepEqual(idea.take.events.filter(e=>e.frame===140).map(e=>e.key),['gain','ratio','spread']);
});

test('Opposing contexts can adjust the same hold independently, without a false edge at a join',()=>{
  const t={...take,events:[]},one=[{start:0,end:100}],two=[{start:100,end:200}];
  const first=refinement(t,weights,correction,one).take;
  const second=refinement(t,{tone:-10,dynamics:-10,width:-10},correction,two).take;
  assert.deepEqual(read(first)(0).direct,{...base,gain:1.8,ratio:1.9,spread:111.5});
  assert.deepEqual(read(first)(100).direct,base);
  assert.deepEqual(read(second)(99).direct,base);
  assert.deepEqual(read(second)(100).direct,{...base,gain:2.2,ratio:2.1,spread:109});
  assert.deepEqual(second.events.map(e=>e.frame),[100,100,100]);
  const whole=refinement(t,weights,correction,[...one,...two]).take;
  assert.deepEqual(whole.events.map(e=>e.frame),[0,0,0]);
  assert.deepEqual(parse(score(whole),correction),whole);
});

test('Simultaneous events use the final bell frequency while preserving all original event ordering',()=>{
  const t={...take,events:[
    move(10,'gain',1),move(10,'gain',2),move(10,'hz',2000),
    move(40,'gain',3),move(40,'gain',0),move(40,'hz',100)
  ]};
  const idea=refinement(t,{tone:10,width:0,dynamics:0},correction,[{start:10,end:40}]);
  assert.deepEqual(idea.take.events,t.events.map((e,i)=>i===1?{...e,value:2.2}:e));
  assert.equal(refinement(t,{tone:10,width:0,dynamics:0},correction,[{start:40,end:80}]),null);
});

test('Empty, malformed or oversized contexts cannot generate an unrestricted alternative',()=>{
  assert.equal(refinement(take,weights,correction,[]),null);
  assert.equal(refinement(take,weights,correction),null);
  for(const mask of [[{start:2,end:2}],[{start:-1,end:20}],[{start:2,end:201}],[{start:.2,end:20}],
    [{start:2,end:80},{start:50,end:90}],[null],{},[...spans].reverse()]){
    assert.throws(()=>refinement(take,weights,correction,mask),/windows/);
    assert.throws(()=>recommend({},weights,{left:{length:200}},mask),/windows/);
  }
  assert.throws(()=>refinement(take,{...weights,width:21},correction,spans),/influence/);
  assert.throws(()=>refinement({...take,events:[move(NaN,'spread',115)]},weights,correction,spans),/timing/);
  // Even a legal million-event take must leave room for its boundary latches.
  const crowded={...take,events:Array(1000000).fill(move(15,'gain',2))};
  assert.equal(refinement(crowded,weights,correction,spans),null);
});

function signal(pan1,pan2){
  const left=Float32Array.from({length:rate},(_,i)=>.5*Math.sin(i*.07));
  return {rate,left,right:left.map((v,i)=>v*(i<rate/2?pan1:pan2))};
}
const dry=signal(.5,.5);
const choice={tone:0,dynamics:0,width:10};
const halves=[{start:0,end:rate/2},{start:rate/2,end:rate}];
function contest(){
  return {rate,cues:[{start:0,frames:rate}],rows:[
    {index:4,fit:79,clips:[signal(.1,.9)]},
    {index:2,fit:83,clips:[signal(.9,.1)]}
  ]};
}

test('Context ranks the matching part of the rendered cue and ignores even nonfinite audio outside it',()=>{
  const results=contest(),before=structuredClone(results);
  const first=recommend(results,choice,dry,[halves[0]]);
  assert.equal(first.index,4);
  assert.deepEqual(first.rows,[
    {index:4,fit:79,adjustment:10,score:89},
    {index:2,fit:83,adjustment:-10,score:73}
  ]);
  assert.equal(recommend(results,choice,dry,[halves[1]]).index,2);
  assert.equal(recommend(results,{...choice,width:-10},dry,[halves[0]]).index,2);
  assert.deepEqual(results,before);
  for(const row of results.rows)row.clips[0].right.fill(NaN,rate/2);
  assert.deepEqual(recommend(results,choice,dry,[halves[0]]),first);
  assert.equal(recommend(results,choice,dry,[halves[1]]),null);
});

test('Context uses cue offsets in the original mix, skips duplicates and abstains without a matching render',()=>{
  const results=contest();
  const start=rate/4,frames=rate/2;
  results.cues=[{start,frames},{start,frames}];
  for(const row of results.rows){
    const clip=row.clips[0];
    const view={left:clip.left.slice(start,start+frames),right:clip.right.slice(start,start+frames),rate};
    row.clips=[view,view];
  }
  const before=structuredClone(results);
  const rank=spans=>recommend(results,choice,dry,spans);
  assert.equal(rank([]),null);
  assert.equal(rank(),null);
  assert.equal(rank([{start:0,end:start}]),null);
  assert.equal(rank([halves[0]]).index,4);
  assert.equal(rank([halves[1]]).index,2);
  assert.equal(rank([{start:0,end:rate/2},{start:rate*5/8,end:rate}]).adjustment,10/3);
  assert.deepEqual(results,before);
  results.rows[0].clips[0].rate=22050;
  assert.throws(()=>rank([halves[0]]),/aligned/);
});
