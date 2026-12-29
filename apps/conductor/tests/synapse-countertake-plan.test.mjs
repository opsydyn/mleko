import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sessionCompiler,score} from '../synapse/session/score.mjs';
import {parameters} from '../synapse/precision/curves.mjs';
import {analyse,arrange,assign,expand,flatten,groups,picks,recipe,split,switching} from '../synapse/countertake/plan.mjs';

const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const policy={correction:{eq:4,ratio:3,width:25}};
const compile=text=>parse(text,policy.correction);
const rate=48000,frames=rate*3;
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const take=(id,settings,events=[])=>({id,end:frames,take:{rate,frames,base:{...base,...settings},events}});
const pool=[
  take('A',{gain:1},[{frame:123,key:'hz',value:200}]),
  take('B',{ratio:2},[{frame:234,key:'threshold',value:-22}]),
  take('C',{spread:103},[{frame:345,key:'spread',value:116}])
];
const pair={songs:[{rate,frames}],profiles:[[{at:0,duration:3,peak:.5,side:18}],[]]};
const project={pair,key:'same'};
const store={async load(id){
  const {take:{events,...header}}=pool.find(s=>s.id===id);
  return {header,events,pairId:'same',complete:true,recordedFrames:frames};
}};
function legacy(){
  return {version:1,sources:['A','B','C'],hold:false,segments:['A','A','B'].map((source,i)=>({
    start:rate*i,end:rate*(i+1),source,fade:i===2?70:0
  }))};
}

test('Countertake expands a Comp map without aliasing lanes and round trips edits through v2',async()=>{
  const original=legacy();
  const plan=await arrange(project,store,compile,policy,original.sources,false,original);
  assert.deepEqual(plan.segments,expand(original));
  assert.deepEqual(plan.segments[2].lanes.gain,{source:'B',fade:70});
  assign(plan,1,['hz'],'C');
  assert.equal(plan.segments[1].lanes.gain.source,'A');
  assert.equal(plan.segments[2].lanes.hz.fade,70);
  assert.ok(switching(plan.segments,1,'hz'));
  plan.segments[1].lanes.hz.fade=123;
  const saved=recipe(plan);
  assert.equal(saved.version,2);
  const restored=await arrange(project,store,compile,policy,saved.sources,false,saved);
  assert.deepEqual(recipe(restored),saved);
  assert.equal(score(flatten(plan,compile)),score(flatten(restored,compile)));
  assign(plan,1,['hz'],'A');
  assert.equal(plan.segments[1].lanes.hz.fade,0);
  assert.equal(restored.segments[1].lanes.hz.fade,123);
  assign(restored,1,['hz'],'B');
  assert.equal(restored.segments[2].lanes.hz.fade,0);
  assert.equal(saved.segments[1].lanes.hz.fade,123);
  assert.deepEqual(original,legacy());
});

test('Countertake solos leave a single short passage intact and bypass unrelated processors',()=>{
  const plan=analyse(pool,pair,policy,false);
  assert.equal(plan.segments.length,1);
  const before=picks(plan);
  for(const [i,keys] of Object.values(groups).entries())assign(plan,0,keys,pool[i].id);
  const full=flatten(plan,compile);
  assert.deepEqual(full.events,pool.flatMap(s=>s.take.events));
  for(const [group,keys] of Object.entries(groups)){
    const solo=flatten(plan,compile,group);
    assert.deepEqual(solo.events,full.events.filter(e=>keys.includes(e.key)));
    for(const key of parameters)assert.equal(solo.base[key],keys.includes(key)?full.base[key]:base[key]);
  }
  assert.deepEqual(flatten(plan,compile),full);
  assert.deepEqual(picks(plan),before);
  assert.throws(()=>flatten(plan,text=>parse(text,{...policy.correction,ratio:1})),/outside score limits/);
});

test('A split keeps held values and copies independent lanes, with no synthetic join',()=>{
  const segments=expand(legacy()),plan=analyse(pool,pair,policy,false,segments);
  const original=flatten(plan,compile);
  assert.throws(()=>split(segments,rate),/cursor/);
  const i=split(segments,2*rate+rate/2);
  assert.equal(i,3);
  assert.deepEqual(flatten(plan,compile),original);
  assert.ok(parameters.every(k=>!switching(segments,i,k)&&segments[i].lanes[k].fade===0));
  segments[i].lanes.threshold.source='C';
  assert.equal(segments[i-1].lanes.threshold.source,'B');
  assert.equal(segments[i-1].lanes.threshold.fade,70);
});

test('Countertake respects source coverage on overrides and requires a compatible comparison',async()=>{
  const sources=[{...pool[0],end:rate},pool[1]];
  const plan=analyse(sources,pair,policy,false);
  assert.equal(plan.segments.length,2);
  assert.throws(()=>assign(plan,1,['hz'],'A'),/ends before/);
  assert.throws(()=>assign(plan,1,['unknown'],'B'),/Unknown parameter/);
  await assert.rejects(arrange({...project,key:'other'},store,compile,policy,['A','B'],false),/comparison/);
  await assert.rejects(arrange(project,store,compile,policy,['A','A'],false),/different performances/);
});
