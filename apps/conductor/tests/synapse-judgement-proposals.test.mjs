import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyse,assign,flatten} from '../synapse/countertake/plan.mjs';
import {sessionCompiler,score} from '../synapse/session/score.mjs';
import {proposals} from '../synapse/judgement/proposals.mjs';

const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const compile=text=>parse(text,{eq:4,ratio:3,width:25});
const policy=(renders,changes)=>({judgement:{renders,spectrum:30,dynamics:20,stereo:20,loudness:15,transitions:15,...changes}});
const rate=48000,frames=3*rate;
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const move=(frame,key,value)=>({frame,key,value});
const source=(id,settings={},events=[],end=frames)=>({id,end,recordedFrames:end,
  take:{rate,frames,base:{...base,...settings},events}});
function plan(sources,hold=false){
  const profile=[0,1,2].map(at=>({at,duration:1,side:26,peak:.75,level:-14,ticks:[0,.5,1]}));
  const pair={songs:[{rate,frames}],profiles:[profile,[]]};
  return analyse(sources,pair,policy(5),hold);
}
function passes(){
  const a=[],b=[],c=[];
  for(let t=0;t<frames;t+=rate){
    a.push(move(t,'gain',2.5),move(t,'hz',240));
    if(t===rate)a.push(move(t,'spread',88));
    a.push(move(t+rate/2,'gain',0),move(t+rate/2,'hz',1000),move(t+rate/2,'spread',100));
    b.push(move(t,'ratio',1.5),move(t,'threshold',-24),move(t+rate/2,'ratio',1),move(t+rate/2,'threshold',-18));
    if(t!==rate)c.push(move(t,'spread',80),move(t+rate/2,'spread',100));
  }
  return plan([source('A',{},a),source('B',{},b),source('C',{},c)]);
}
test('Judgement proposes distinct, source-backed alternatives within the score limit',()=>{
  const original=passes(),before=structuredClone(original);
  const rows=proposals(original,policy(5),compile);
  assert.equal(rows.length,5);
  assert.deepEqual(rows.map(p=>p.agent),['Editor','Continuity','Tone','Dynamics','Benchmark']);
  assert.equal(rows[4].solo,'A');
  assert.equal(rows[1].plan.segments[1].lanes.spread.source,'C');
  assert.ok(rows[2].take.events.every(e=>e.key!=='gain'||!e.value));
  assert.ok(rows[3].take.events.every(e=>e.key!=='ratio'||e.value===1));
  const texts=rows.map(r=>score(r.take));
  assert.equal(new Set(texts).size,5);
  assert.deepEqual(texts,proposals(original,policy(5),compile).map(r=>score(r.take)));
  for(const row of rows){
    assert.equal(row.plan.sources,original.sources);
    assert.notEqual(row.plan.segments,original.segments);
    assert.deepEqual(row.take,flatten(row.plan,compile));
    const ids=new Set(row.plan.segments.flatMap(s=>Object.values(s.lanes).map(l=>l.source)));
    assert.equal(row.solo,ids.size===1?[...ids][0]:null);
  }
  rows[0].plan.segments[0].lanes.gain.source='C';
  assert.deepEqual(original,before);
});

test('Manual edits and transitions are preserved ahead of original picks and specialist priorities follow policy',()=>{
  const original=passes();
  const picks=flatten(original,compile);
  assign(original,1,['hz'],'C');
  original.segments[1].lanes.hz.fade=83;
  const rows=proposals(original,policy(2),compile);
  assert.deepEqual(rows.map(r=>r.agent),['Editor','Countertake']);
  assert.equal(rows[0].plan.segments[1].lanes.hz.fade,83);
  assert.deepEqual(rows[0].take,flatten(original,compile));
  assert.deepEqual(rows[1].take,picks);
  const width=proposals(passes(),policy(5,{spectrum:10,stereo:40}),compile);
  assert.equal(width[2].agent,'Image');
  assert.ok(width[2].take.events.every(e=>e.key!=='spread'||e.value===100));
  for(const invalid of [0,1,3.5,13,NaN])assert.throws(()=>proposals(original,policy(invalid),compile),/renders/);
});

test('Equivalent latch states do not consume render slots, including dormant partners and same-frame reversals',()=>{
  const a=source('A',{gain:1});
  const b=source('B',{gain:3,threshold:-24},[move(0,'gain',2),move(0,'gain',1),move(400,'gain',1)]);
  assert.throws(()=>proposals(plan([a,b]),policy(12),compile),/different audible/);
  const plain=source('Dry',{hz:220});
  const dry=proposals(plan([source('A',{gain:1}),source('B')]),policy(12),compile);
  assert.equal(dry.length,2);
  assert.equal(dry[1].take.base.gain,0);
  assert.throws(()=>proposals(plan([source('Zero'),plain]),policy(12),compile),/different audible/);
});

test('Short takes contribute only where covered, and held tails require opt-in',()=>{
  const sources=[source('A',{gain:1}),source('B',{spread:115},[],rate)];
  const original=plan(sources);
  const rows=proposals(original,policy(12),compile);
  for(const row of rows){
    assert.equal(row.plan.hold,false);
    for(const part of row.plan.segments.slice(1))assert.ok(Object.values(part.lanes).every(l=>l.source==='A'));
  }
  const held=plan([sources[0],{...sources[1],end:frames}],true);
  const extended=proposals(held,policy(12),compile);
  assert.ok(extended.some(r=>r.solo==='B'));
  assert.ok(extended.every(r=>r.plan.hold));
});

test('A short alternate survives stronger but duplicate full passes without extending its coverage',()=>{
  const events=[move(0,'gain',2),move(rate/2,'gain',0)];
  const input=plan([
    source('A',{},events),source('B',{},events),
    source('C',{gain:3},[],rate)
  ]);
  const rows=proposals(input,policy(5),compile);
  assert.equal(rows.length,2);
  assert.equal(rows[1].agent,'Punch');
  assert.equal(rows[1].take.base.gain,3);
  assert.equal(rows[1].plan.segments[1].lanes.gain.source,'A');
});
