import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCarbonStretch} from '../src/carbon-stretch.mjs';

const {instance}=await WebAssembly.instantiate(readFileSync(new URL('../dist/mleko.wasm',import.meta.url)));
const wasm=instance.exports;
wasm.__wasm_call_ctors?.();
const refs=[];
function refresh(){
  for(const r of refs)r.view=new r.Type(wasm.memory.buffer,r.ptr,r.size);
}
function reserve(Type,size){
  const ptr=wasm.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
  assert(ptr);
  const r={Type,size,ptr};
  refs.push(r);
  refresh();
  return r;
}
const attach=createCarbonStretch(wasm,reserve,refresh);
const rate=48000,hop=960,count=128;
const ramp=(from,to)=>Array.from({length:count},(_,i)=>
  i*hop*(from+(to-from)*i/(2*count))/rate);
const audio=(left,right=left)=>({
  sampleRate:rate,numberOfChannels:2,length:left.length,
  getChannelData:i=>i?right:left,
});
const policy=bass=>({formants:0,bass,transients:.8,enabled:true});
const full=policy(1);
const probe=hz=>Float32Array.from({length:2*hop*count+4800},(_,i)=>{
  const t=2*Math.PI*i/rate;
  return .1125*Math.sin(t*hz)+.4*Math.sin(t*997)+.2*Math.sin(t*347);
});

// Phase-sensitive projection onto the requested pitch trajectory. A moving
// reference oscillator integrates pitch linearly over each overlap. A loud
// but detuned or periodically cancelling bass will fail this measurement.
function coherent(signal,hz,shifts) {
  const omega=shifts.map(s=>hz*2**(s/12)*2*Math.PI/rate);
  const start=8*hop;
  let phase=0,x=0,y=0;
  for(let j=start;j<signal.length;j++){
    const n=Math.floor(j/hop),f=j%hop/hop;
    phase+=omega[n-1]*(1-f)+omega[n]*f;
    x+=signal[j]*Math.cos(phase);
    y+=signal[j]*Math.sin(phase);
  }
  return 2*Math.hypot(x,y)/(signal.length-start);
}

test('Timbre recovers a weak sub under louder, unrelated partials across drift, tuning and glide',t=>{
  let dryTotal=0,wetTotal=0,dryMs=0,wetMs=0,upperDelta=0,n=0;
  for(const [from,to,st] of [[1.15,.91,0],[1,1,3],[.75,1.4,-6],[1.25,.81,6],[.9,1.2,null]]){
    const path=ramp(from,to);
    const shifts=path.map((_,i)=>st??(i/count-.5)*8);
    for(const hz of [25,45,70]){
      const src=probe(hz),voice=attach(audio(src,src.map(v=>-v)));
      const a=performance.now();
      const [dry]=voice.render(path,false,shifts,true);
      voice.reset();
      const b=performance.now();
      const [wet,right]=voice.render(path,false,shifts,true,full);
      const c=performance.now();
      const before=coherent(dry,hz,shifts),after=coherent(wet,hz,shifts);
      assert(wet.every((v,i)=>v===-right[i]));
      assert(after>.109&&after<.116,JSON.stringify({from,to,st,hz,before,after}));
      for(const f of [347,997]){
        const delta=Math.abs(coherent(dry,f,shifts)-coherent(wet,f,shifts));
        upperDelta=Math.max(upperDelta,delta);
      }
      dryTotal+=before;
      wetTotal+=after;
      dryMs+=b-a;
      wetMs+=c-b;
      n++;
    }
  }
  assert(wetTotal>1.7*dryTotal);
  assert(upperDelta<.002);
  t.diagnostic(JSON.stringify({cases:n,target:.1125,dry:dryTotal/n,wet:wetTotal/n,upperDelta,
    dryMsPerHop:dryMs/(n*count),wetMsPerHop:wetMs/(n*count)}));
});

test('Timbre leaves isolated transients, padded silence and exact unity unchanged',()=>{
  const path=ramp(.75,1.4);
  const pulses=new Float32Array(hop*count);
  for(let j=6717;j<pulses.length;j+=18973)pulses[j]=.75;
  const track=audio(pulses);
  for(const shift of [0,-6,6]){
    const shifts=path.map(()=>shift);
    const dry=attach(track).render(path,false,shifts);
    const wet=attach(track).render(path,false,shifts,false,full);
    assert.deepEqual(wet,dry);
  }
  const x=probe(45),y=probe(65);
  const [left,right]=attach(audio(x,y)).render(ramp(1,1),false,undefined,false,full);
  assert.deepEqual(left,x.slice(0,count*hop));
  assert.deepEqual(right,y.slice(0,count*hop));
});

test('Bass amount is a true blend, with independent histories across cuts, reset and memory growth',()=>{
  const track=audio(probe(47),probe(69)),voice=attach(track);
  const path=ramp(.8,1.26).map((x,i)=>i>73?x+.35:x);
  const shifts=path.map((_,i)=>i<74?3:-4);
  const render=policy=>attach(track).render(path,true,shifts,false,policy);
  const dry=render(),wet=render(full);
  assert.deepEqual(render(policy(0)),dry);
  assert.deepEqual(render({...full,enabled:false}),dry);
  const expected=render(policy(.9));
  let change=0;
  for(let lane=0;lane<2;lane++)for(let j=0;j<count*hop;j++){
    const delta=wet[lane][j]-dry[lane][j];
    change=Math.max(change,Math.abs(delta));
    assert(Math.abs(expected[lane][j]-dry[lane][j]-.9*delta)<1e-6);
  }
  assert(change>.02);
  const head=voice.render(path.slice(0,53),true,shifts.slice(0,53),false,policy(.9));
  attach(audio(probe(33))).render(path,true,shifts,false,full);
  wasm.memory.grow(1);
  const tail=voice.render(path.slice(53),true,shifts.slice(53),false,policy(.9));
  for(let lane=0;lane<2;lane++){
    assert.deepEqual(head[lane],expected[lane].slice(0,53*hop));
    assert.deepEqual(tail[lane],expected[lane].slice(53*hop));
  }
  voice.reset();
  assert.deepEqual(voice.render(path,true,shifts,false,full),wet);
});

