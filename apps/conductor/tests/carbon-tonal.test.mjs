import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createChroma} from '../src/chroma.mjs';
import {createCarbonTonal} from '../src/carbon-tonal.mjs';

const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const {instance}=await WebAssembly.instantiate(binary);
const wasm=instance.exports;
wasm.__wasm_call_ctors?.();
const refs=[];
function refresh(){
  for(const r of refs)r.view=new r.Type(wasm.memory.buffer,r.ptr,r.size);
}
function reserve(Type,size){
  const ptr=wasm.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
  assert(ptr);
  const block={ptr,Type,size};
  refs.push(block);
  refresh();
  return block;
}
const analyse=createChroma(wasm,reserve,refresh);
const detect=createCarbonTonal(wasm,reserve,refresh);
const rate=48000;
const classes=key=>[key%12,key%12+(key<12?4:3),key%12+7];

// Basic isolated triads. Do not supply the analyser a key, tonic or tempo.
function measure(slots,seconds=4){
  const pcm=new Float32Array(slots.length*seconds*rate);
  for(const [j,slot] of slots.entries()){
    for(const n of Array.isArray(slot)?slot:classes(slot)){
      const phase=2*Math.PI*440*2**((n-9)/12)/rate;
      for(let i=0;i<seconds*rate;i++)pcm[j*seconds*rate+i]+=.14*Math.sin(i*phase);
    }
  }
  return detect(analyse(pcm,pcm.map(x=>-x),rate),pcm.length/rate);
}

test('Carbon identifies all twelve major and twelve minor triads from anti-phase stereo PCM',()=>{
  for(let key=0;key<24;key++){
    const map=measure([key],2);
    assert.equal(map.length,1);
    assert.equal(map[0].key,key);
    assert(map[0].confidence>.8);
    assert(Object.isFrozen(map)&&Object.isFrozen(map[0]));
  }
});

test('Carbon follows modal, relative and chromatic changes and ignores passing chords',()=>{
  for(const keys of [[0,21,0],[0,12,0],[0,7,0],[0,9,5,3,6,20,21]]){
    const map=measure(keys,6);
    assert.deepEqual(map.map(e=>e.key),keys);
    for(const [j,e] of map.entries()){
      assert(Math.abs(e.time-6*j)<=.25 && e.confidence>.65,JSON.stringify(e));
    }
  }
  const passing=measure([0,7,5,0,7,5,0],1);
  assert.deepEqual(passing.map(e=>e.key),[0]);
  const paused=measure([[],21,[],0,[]],4);
  assert.deepEqual(paused.map(e=>e.key),[-1,21,-1,0,-1]);
});

test('Carbon abstains on silence, single pitches, impulses and broadband noise',()=>{
  const unknown=[{time:0,key:-1,confidence:0}];
  for(const data of [[[]],[[0]],[[0,7]],[[0],[2],[4],[5]]])
    assert.deepEqual(measure(data),unknown);
  const input=new Float32Array(6*rate);
  for(let i=0;i<input.length;i+=rate/2)input[i]=1;
  assert.deepEqual(detect(analyse(input,null,rate),6),unknown);
  let seed=111;
  for(let i=0;i<input.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    input[i]=seed/2**31-1;
  }
  assert.deepEqual(detect(analyse(input,null,rate),6),unknown);
});

test('Carbon can change key on a block boundary with bounded scratch and clean subsequent scans',()=>{
  const map=new Float32Array(193*20*12);
  const keys=[13,7,19,19];
  for(let i=0;i<map.length/12;i++)
    for(const n of classes(keys[Math.floor(i/1280)]))map[i*12+(n%12)]=1/Math.sqrt(3);
  const first=detect(map,193);
  assert.deepEqual(first.map(({time,key})=>[time,key]),[[0,13],[64,7],[128,19]]);
  const count=refs.length;
  wasm.memory.grow(1);
  assert.deepEqual(detect(map,193),first);
  assert.equal(refs.length,count);
  assert.equal(detect(map.slice(0,120),.5)[0].key,-1);
  assert.throws(()=>detect(map.subarray(1),193));
  assert.throws(()=>detect(map,NaN));
  map[0]=NaN;
  assert.throws(()=>detect(map,193));
});
