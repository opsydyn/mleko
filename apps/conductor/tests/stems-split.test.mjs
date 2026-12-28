import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCarbonSplit} from '../src/carbon-split.mjs';
import {audio,probes,quality} from '../tools/stems-probes.mjs';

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
  const r={Type,size,ptr};
  refs.push(r);
  refresh();
  return r;
}
const split=createCarbonSplit(wasm,reserve,refresh);
const power=x=>x.reduce((total,v)=>total+v*v,0);
const pairPower=({left,right})=>power(left)+power(right);

test('Real stereo separation improves each known source against the complete mixture',async t=>{
  for(const [f0,mono] of [[137,false],[96,false],[204,false],[137,true],[96,true]]){
    const probe=probes({f0,mono});
    const progress=[];
    const start=performance.now();
    const {parts}=await split(probe.buffer,value=>progress.push(value));
    const ms=performance.now()-start;
    assert.equal(parts.length,4);
    assert.equal(progress[0],0);
    assert.equal(progress.at(-1),1);
    assert(progress.every((v,i)=>!i||v>progress[i-1]));
    for(const {left,right} of parts){
      assert.equal(left===right,mono);
      assert.equal(left.length,probe.buffer.length);
      assert.equal(right.length,probe.buffer.length);
    }
    const q=quality(probe,parts);
    t.diagnostic(JSON.stringify({f0,mono,ms,...q}));
    assert(q.peakError<4e-8);
    for(const [j,r] of q.roles.entries()){
      const limit=mono?[4,4,17,6]:[11,4,17,12];
      assert(r.outputDb>limit[j] && r.improvementDb>8,JSON.stringify(r));
    }
  }
});

test('Single-source probes favour their intended output with no stereo cancellation',async()=>{
  const {sources}=probes({seconds:1.3});
  for(const [role,x] of sources.entries()){
    const {parts}=await split(audio(x.left,x.right));
    const levels=parts.map(y=>pairPower(y)/pairPower(x));
    assert(levels[role]>.75 && levels.every((v,i)=>i===role||v<.1),JSON.stringify(levels));
  }
  // The same voiced series panned fully to the side is ambiguous.
  // Side-only energy must not disappear or register as a centred voice.
  const x=sources[0].left;
  const {parts}=await split(audio(x,x.map(v=>-v)));
  assert(pairPower(parts[0])<1e-10);
  assert(pairPower(parts[3])>power(x));
  for(const {left,right} of parts)
    assert(left.every((v,i)=>Math.abs(v+right[i])<1e-7));
});

test('One-sample clips, silence, stereo impulses, partial final hops and reset preserve alignment',async()=>{
  for(const n of [1,1001,1024,4097,48241]){
    const x=new Float32Array(n),y=new Float32Array(n);
    x[0]=.75;y[n-1]=-.4;
    const {parts}=await split(audio(x,y));
    // Two impulses inside one HPSS history partially mask each other.
    // Their dominant peaks must stay on the original samples.
    const {left,right}=parts[1];
    assert(left[0]>.7*x[0] && left.every(v=>Math.abs(v)<=left[0]));
    assert(right[n-1]<.7*y[n-1] && right.every(v=>Math.abs(v)<=-right[n-1]));
    for(let i=0;i<n;i++){
      assert(Math.abs(parts.reduce((s,p)=>s+p.left[i],0)-x[i])<1e-7);
      assert(Math.abs(parts.reduce((s,p)=>s+p.right[i],0)-y[i])<1e-7);
    }
  }
  const silent=await split(audio(new Float32Array(9021)));
  assert(silent.parts.every(p=>pairPower(p)===0));
});

test('Concurrent deck scans, cancellation and memory growth do not contaminate another deck',async()=>{
  const a=probes({f0:118}).buffer,b=probes({f0:233,mono:true}).buffer;
  const expectedA=await split(a),expectedB=await split(b);
  let second;
  const first=await split(a,v=>{
    if(v>0 && !second){
      wasm.memory.grow(1);
      second=split(b);
    }
  });
  assert.deepEqual(first,expectedA);
  assert.deepEqual(await second,expectedB);
  assert.equal(await split(b,v=>v===0),undefined);
  assert.equal(await split(a,()=>false),undefined);
  assert.deepEqual(await split(a),expectedA);
  assert.equal(refs.length,3);
});

test('Splitter rejects malformed PCM and invalid native workspace lengths',async()=>{
  const x=new Float32Array(5000);
  await assert.rejects(split({...audio(x),sampleRate:44100}),RangeError);
  await assert.rejects(split(audio(new Float32Array(0))),RangeError);
  x[4444]=NaN;
  await assert.rejects(split(audio(x)),/separation/);
  const [src,work,ola]=refs;
  const args=[src.ptr,src.size,0,work.ptr,work.size,ola.ptr,ola.size];
  for(const i of [1,4,6]){
    const bad=args.slice();bad[i]--;
    assert.equal(wasm.mleko_carbon_split(...bad),0);
  }
});
