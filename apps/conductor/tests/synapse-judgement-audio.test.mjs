import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareAudio} from '../synapse/judgement/audio.mjs';
import {measureWithClips,renderMaster} from '../synapse/mastering/render.mjs';
import {stage} from '../synapse/session/timeline.mjs';

const wasm=readFileSync(new URL('../synapse/synapse.wasm',import.meta.url));
const neutral={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const windowAt=at=>({at,duration:1});
function signal(hz=1000,amp=.25,rate=24000,right=.5){
  const tones=[hz].flat(),frames=tones.length*rate;
  const left=Float32Array.from({length:frames},(_,i)=>amp*Math.sin(2*Math.PI*i*tones[Math.floor(i/rate)]/rate));
  return {rate,frames,left,right:left.map(x=>right*x)};
}
function pair(a,b){
  const songs=[a,b],profiles=songs.map(s=>Array.from({length:s.frames/s.rate},(_,i)=>windowAt(i)));
  return {songs,profiles};
}
function proposal({rate,frames},settings={},events=[],sections=[]){
  return stage({rate,frames,base:{...neutral,...settings},events},sections);
}

test('Judgement measures the exact approved-render signal after headroom trim, keeping the dry inputs intact',async()=>{
  const mix=signal(1000,.92),ref=signal(250,.18,44100),backup=structuredClone([mix,ref]);
  const candidate=proposal(mix,{gain:4,spread:115},[{frame:8000,key:'spread',value:94}]);
  const context=await prepareAudio(pair(mix,ref),wasm,2,[0,8000]);
  const {song,evidence:e}=await context.evaluate(candidate);
  const render=await renderMaster([mix,ref],[candidate],{stages:1,headroom:2});
  assert.deepEqual(song,render.song);
  assert.deepEqual([mix,ref],backup);
  assert.equal(e.peak,render.master.peak);
  assert.equal(e.trim,render.trim);
  assert.ok(e.clips>0&&e.rawPeak>0&&e.trim<0&&e.peak<=-2);
  assert.equal((await measureWithClips(song)).clips,0);
  assert.equal(e.lufs,render.master.lufs);
  assert.equal(e.loudness,Math.abs(e.lufs-render.reference.lufs));
  assert.equal(context.original.lufs,render.original.lufs);
  assert.equal(context.original.trim,0);
  assert.equal(context.reference.lufs,render.reference.lufs);
  assert.ok(Object.values(e.losses).every(v=>v>=0&&v<=1));
});

test('A reference made from the matching proposal wins on the actual render, including wet ceilings and correlation',async()=>{
  const mix=signal([1000,100]);
  for(let i=0;i<mix.frames;i++)mix.right[i]+=.11*Math.sin(2*Math.PI*i*5000/mix.rate);
  const good=proposal(mix,{gain:4,ratio:2,threshold:-22,spread:80},[],[{at:0,wet:.6}]);
  const other=proposal(mix,{gain:-4,spread:125});
  const render=await renderMaster([mix,mix],[good],{headroom:1,stages:1});
  const ref={...render.song,frames:mix.frames};
  const {evaluate,original}=await prepareAudio(pair(mix,ref),wasm,1,[mix.rate]);
  const {evidence:a}=await evaluate(good),{evidence:b}=await evaluate(other);
  for(const key of ['spectrum','dynamics','stereo','loudness','coherence']){
    assert.equal(a[key],0,key);
    assert.ok(b[key]>0&&original[key]>0,key);
  }
  const loss=x=>-Math.expm1(-x);
  assert.equal(b.losses.spectrum,loss(b.spectrum/20));
  assert.equal(b.losses.dynamics,loss(b.dynamics/6));
  assert.equal(b.losses.stereo,(loss(b.stereo/20)+loss(b.coherence/.5))/2);
  assert.deepEqual((await evaluate(good)).evidence,a);
});

test('Judgement uses the fixed phrase pairing across rates and moved sections, or explicit timing fallback',async()=>{
  const p=pair(signal([110,5000],.25,24000),signal([5000,110],.25,48000));
  p.alignment={pairs:[0,1].map(i=>({mix:windowAt(i),ref:windowAt(1-i)}))};
  const aligned=await prepareAudio(p,wasm,1);
  assert.equal(aligned.matched,2);
  assert.deepEqual(aligned.windows,p.alignment.pairs);
  assert.equal(aligned.fallback,false);
  assert.ok(aligned.original.spectrum<3);
  p.alignment={pairs:[]};
  await assert.rejects(prepareAudio(p,wasm,1),/No matched/);
  p.fallback='No match above threshold';
  const fixed=await prepareAudio(p,wasm,1);
  assert.equal(fixed.fallback,true);
  assert.ok(fixed.original.spectrum>70, String(fixed.original.spectrum));
});

test('Hard width changes are located on the sample clock without penalising a native transient or smooth ramp',async()=>{
  const mix=signal(100,.5,24000,-1),frame=12060;
  const event=(frame,value)=>({frame,key:'spread',value});
  mix.left[2000]=.75;
  const {evaluate}=await prepareAudio(pair(mix,mix),wasm,1,[2000,0,2000,mix.frames]);
  const hard=proposal(mix,{},[event(frame,125)]);
  const soft=proposal(mix,{},Array.from({length:250},(_,i)=>event(frame+i,100+(i+1)/10)));
  const {evidence:a}=await evaluate(hard),{evidence:b}=await evaluate(soft);
  assert.equal(a.worstFrame,frame);
  assert.ok(a.transitions>.1);
  assert.equal(a.losses.transitions,1);
  assert.equal(b.transitions,0);
  assert.equal(b.worstFrame,null);
});

test('Short, silent, corrupt and disjoint inputs cannot win on missing data',async()=>{
  const normal=signal(),silent=signal(200,0),tiny=signal(),bad=signal();
  tiny.left=tiny.left.slice(0,8000);tiny.right=tiny.right.slice(0,8000);
  bad.right[200]=NaN;
  await assert.rejects(prepareAudio(pair(normal,silent),wasm,1),/400 ms/);
  await assert.rejects(prepareAudio(pair(tiny,normal),wasm,1),/400 ms/);
  await assert.rejects(prepareAudio(pair(bad,normal),wasm,1),/Invalid audio/);
  const a=signal([100,200]),b=signal([100,200]);
  for(const key of ['left','right']){a[key].fill(0,0,a.rate);b[key].fill(0,b.rate)}
  await assert.rejects(prepareAudio(pair(a,b),wasm,1),/No audible/);
  const single=await prepareAudio(pair(signal(1000,.25,24000,0),normal),wasm,1);
  assert.equal(single.original.coherence,null);
  assert.equal(single.original.losses.stereo,-Math.expm1(-single.original.stereo/20));
});

test('A job bounds renders to one at a time, checks the mix clock and honours cancellation inside analysis',async()=>{
  const mix=signal(),p=pair(mix,mix),stage=proposal(mix);
  await assert.rejects(prepareAudio(p,wasm,1,[],()=>true),{name:'AbortError'});
  let cancel=false,stopOnMeasure=false;
  const job=await prepareAudio(p,wasm,1,[],()=>cancel,msg=>{
    if(stopOnMeasure&&msg.includes('rendered passages'))cancel=true;
  });
  await assert.rejects(job.evaluate(proposal(signal(200,.5,48000))),/mix clock/);
  const first=job.evaluate(stage);
  await assert.rejects(job.evaluate(stage),/current render/);
  await first;
  stopOnMeasure=true;
  await assert.rejects(job.evaluate(stage),{name:'AbortError'});
});

test('Large stereo gaps retain their order even above 20 percentage points',async()=>{
  const mix=signal(1000,.25,24000,.08),ref=signal(1000,.25,24000,1);
  const {evaluate}=await prepareAudio(pair(mix,ref),wasm,1);
  const a=(await evaluate(proposal(mix,{spread:90}))).evidence;
  const b=(await evaluate(proposal(mix,{spread:110}))).evidence;
  assert.ok(b.stereo>a.stereo&&a.stereo>20);
  assert.ok(b.losses.stereo>a.losses.stereo);
});
