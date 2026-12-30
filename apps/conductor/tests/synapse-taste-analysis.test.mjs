import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';
import {matchClips} from '../synapse/blindfold/audio.mjs';
import {renderMaster} from '../synapse/mastering/render.mjs';
import {stage} from '../synapse/session/timeline.mjs';
import {contrast,recommend} from '../synapse/taste/analysis.mjs';

const rate=24000,frames=rate/2;
const flat={tone:0,dynamics:0,width:0};
function signal(hz=500,{amp=.25,pan=1,pulse=1}={}){
  const left=Float32Array.from({length:frames},(_,i)=>
    amp*Math.cos(2*Math.PI*hz*i/rate)*(i>=frames/2?pulse:1));
  return {left,right:left.map(x=>x*pan),rate};
}

test('Taste observes directions in audio independent of gain, channel order and labels',()=>{
  const mono=signal();
  const bright=signal(2000,{amp:.014});
  const transient=signal(500,{pulse:.25});
  const wide=signal(500,{pan:.45});
  assert.deepEqual(contrast(mono,bright),{...flat,tone:1});
  assert.deepEqual(contrast(mono,transient),{...flat,dynamics:1});
  assert.deepEqual(contrast(mono,wide),{...flat,width:1});
  assert.deepEqual(contrast(wide,mono),{...flat,width:-1});
  assert.deepEqual(contrast(wide,{left:wide.right,right:wide.left,rate}),flat);
  assert.deepEqual(contrast(mono,signal(500,{amp:.007})),flat);
  assert.deepEqual(contrast(mono,{...mono,name:'A much brighter master',agent:'Dynamics'}),flat);
  const changed=signal(2000,{amp:.1,pulse:.2,pan:.2});
  assert.deepEqual(contrast(mono,changed),{tone:1,dynamics:1,width:1});
  assert.deepEqual(contrast(changed,mono),{tone:-1,dynamics:-1,width:-1});
});

test('Quiet, invalid and negligible changes do not become preferences',()=>{
  const mono=signal();
  assert.deepEqual(contrast(mono,signal(501,{pulse:.995,pan:.995})),flat);
  for(const amp of [0,1e-8,NaN,Infinity])
    assert.deepEqual(contrast(signal(2000,{amp}),mono),flat);
  assert.throws(()=>contrast(mono,{...mono,rate:44100}),/aligned/);
  assert.throws(()=>contrast(mono,{...mono,left:mono.left.slice(1)}),/aligned/);
});

function contest(){
  const dry=signal();
  const dull=signal(125),bright=signal(4000);
  const results={rate,cues:[{start:0,frames}],rows:[
    {index:2,name:'Bright',fit:82,clips:[dull]},
    {index:0,name:'Neutral',fit:81,clips:[dry]},
    {index:1,name:'Dull',fit:80,clips:[bright]}
  ]};
  return {dry,results};
}

test('The advisory ranking uses measured clips and reverses with the taste weight, preserving Judgement',()=>{
  const {dry,results}=contest();
  const original=structuredClone(results);
  const pick=tone=>recommend(results,{...flat,tone},dry);
  assert.equal(pick(0),null);
  assert.equal(pick(7).index,1);
  assert.equal(pick(-7).index,2);
  assert.equal(pick(.5).index,2);
  assert.deepEqual(pick(1).rows.map(r=>r.index),[2,0,1]);
  assert.deepEqual(results,original);
  assert.equal(recommend(results,{...flat,width:10},dry),null);
  assert.equal(recommend(results,{...flat,tone:10},signal(75)),null);
  results.rows[0].fit=80;
  results.rows[1].fit=80;
  results.rows[0].clips[0]=dry;
  assert.deepEqual(pick(-7).rows.map(r=>r.index),[0,2,1]);
});

test('Recommendations on quantised master renders agree with the level-matched Blindfold cues',async()=>{
  const kernel=await blindKernel(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
  const dry={...signal(500,{pan:.45}),frames};
  const results={rows:[],cues:[{start:0,frames}],rate};
  for(const [index,spread] of [75,125].entries()){
    const base={hz:1000,gain:0,threshold:-18,ratio:1,spread};
    const pass=stage({rate,frames,base,events:[]},[]);
    const {song}=await renderMaster([dry,dry],[pass],{stages:1,headroom:1});
    const {clips}=await matchClips(kernel,[dry,song]);
    assert.deepEqual(contrast(...clips),{...flat,width:index?1:-1});
    results.rows.push({index,fit:80,clips:[song]});
  }
  const choice=recommend(results,{...flat,width:10},dry);
  assert.deepEqual(choice.rows.map(r=>[r.index,r.adjustment]),[[1,10],[0,-10]]);
});

test('Agreement across all Taste axes cannot multiply the adjustment ceiling',()=>{
  const {dry,results}=contest();
  results.rows[2].clips[0]=signal(2000,{pulse:.2,pan:.3});
  results.rows[2].fit=96;
  const weights={tone:20,width:20,dynamics:20};
  const before=structuredClone(results);
  const choice=recommend(results,weights,dry);
  assert.deepEqual(choice.rows[0],{index:1,fit:96,adjustment:20,score:116});
  for(const row of choice.rows)assert.ok(Math.abs(row.adjustment)<=20);
  const inverse=recommend(results,{tone:-20,width:-20,dynamics:-20},dry);
  assert.equal(inverse.rows.find(row=>row.index===1).adjustment,-20);
  assert.deepEqual(results,before);
});

test('Each audible mix frame contributes once despite repeated or overlapping cue windows',()=>{
  const {dry,results}=contest();
  const weights={...flat,tone:10};
  const joined=Float32Array.from([...dry.left,...dry.left]);
  const mix={rate,left:joined,right:joined};
  const second={start:frames,frames};
  results.cues.push(second);
  for(const row of results.rows)row.clips.push(dry);
  const choice=recommend(results,weights,mix);
  assert.equal(choice.adjustment,5);
  results.cues.unshift(second);
  for(const row of results.rows)row.clips.unshift(dry);
  assert.deepEqual(recommend(results,weights,mix),choice);
  results.cues.push({start:frames/2,frames});
  for(const row of results.rows)row.clips.push(dry);
  assert.deepEqual(recommend(results,weights,mix),choice);
  for(const row of results.rows)row.clips[1]=signal(1000,{amp:0});
  assert.equal(recommend(results,weights,mix),null);
});

test('Taste declines unusable windows and rejects malformed results or excess influence',()=>{
  const {dry,results}=contest();
  const weights={...flat,tone:10};
  for(const tone of [NaN,Infinity,-21,20.01,'2',null,undefined])
    assert.throws(()=>recommend(results,{...flat,tone},dry),/influence/);
  assert.equal(recommend(null,weights,dry),null);
  assert.equal(recommend(results,null,dry),null);
  assert.throws(()=>recommend(results,weights,{...dry,rate:44100}),/aligned/);
  assert.throws(()=>recommend({...results,cues:[{start:1,frames}]},weights,dry),/passage/);
  const row=results.rows[0];
  row.clips[0].left[800]=NaN;
  assert.equal(recommend(results,weights,dry),null);
  row.clips[0].right=new Float32Array(1);
  assert.throws(()=>recommend(results,weights,dry),/aligned/);
  row.fit=Infinity;
  assert.throws(()=>recommend(results,weights,dry),/Judgement/);
});
