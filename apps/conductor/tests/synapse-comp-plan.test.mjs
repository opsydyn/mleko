import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sessionCompiler,score} from '../synapse/session/score.mjs';
import {arrange,passages,recipe,flatten} from '../synapse/comp/arrangement.mjs';
const rate=48000,frames=rate*3,base={gain:0,threshold:-18,hz:1000,ratio:1,spread:100};
const policy={correction:{eq:4,ratio:3,width:25},automation:{cue:100}};
const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const compile=text=>parse(text,policy.correction);
const mix=Array.from({length:3},(_,at)=>({at,duration:1,level:-12,side:10,ticks:[0,.5,1]}));
const refs=[{at:0},{at:1}];
const pair={songs:[{rate,frames}],profiles:[mix,refs],alignment:{pairs:[
  {i:0,ref:refs[1],a:'drop'},{i:2,ref:refs[0],a:'verse'}
]}};
const project={pair,key:'pair'};
const sources=['a','b'].map((id,i)=>({id,pairId:'pair',complete:true,recordedFrames:frames,
  header:{rate,frames,base},events:[{frame:i*rate,key:'gain',value:i?2:-1}]}));
const store={load:async id=>structuredClone(sources.find(s=>s.id===id))};
test('Comp keeps mix order when references move, including missing and tail passages',()=>{
  const rows=passages(pair,[]);
  assert.deepEqual(rows.map(r=>r.ref),[refs[1],undefined,refs[0]]);
  assert.deepEqual(rows.map(r=>r.role),['drop','cue','verse']);
  const partial=passages({...pair,alignment:null,profiles:[[mix[0]],refs]},[]);
  assert.equal(partial[1].end,frames);
  assert.equal(partial[1].ref,undefined);
  const short=passages({...pair,alignment:null,profiles:[[{at:0,duration:3,ticks:[0,1.25,3]}],refs]},[]);
  assert.equal(short[1].start,rate*1.25);
});
test('Restoring an override uses the saved split and fade even after new analysis',async()=>{
  const before=structuredClone(sources);
  const plan=await arrange(project,store,compile,policy,['a','b'],false);
  plan.segments=[{start:0,end:60000,source:'a',fade:0},{start:60000,end:frames,source:'b',fade:93}];
  const saved=recipe(plan),master=flatten(plan,compile);
  plan.segments[1].fade=0;
  assert.equal(saved.segments[1].fade,93);
  const updated={...project,pair:{...pair,alignment:null}};
  const next=await arrange(updated,store,compile,policy,saved.sources,saved.hold,saved.segments);
  assert.equal(score(flatten(next,compile)),score(master));
  assert.deepEqual(sources,before);
});
test('An incomplete or foreign take cannot enter the pool, and held tails require opt-in',async()=>{
  const api=overrides=>({load:async id=>({...await store.load(id),...overrides})});
  const plan=(opts,hold=false)=>arrange(project,api(opts),compile,policy,['a','b'],hold);
  await assert.rejects(plan({pairId:'other'}),/comparison/);
  await assert.rejects(plan({complete:false}),/completed/);
  await assert.rejects(plan({recordedFrames:frames-100}),/covers/);
  const held=await plan({recordedFrames:rate},true);
  assert.match(held.suggestions.at(-1).reason,/Held tail/);
});
