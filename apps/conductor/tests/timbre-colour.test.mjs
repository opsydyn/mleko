import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {rate,hop,buffer,vowel,centroids,error,amplitude} from '../tools/timbre-probes.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const {timbre}=engine.compile(read('Timbre.mleko').toString());
const voice=(x,y)=>engine.stretchDeck(0,buffer(x,y));
const path=Array.from({length:48},(_,i)=>.1+.02*i);
const input=vowel(96,2);
const rms=(x,y)=>Math.sqrt(x.reduce((s,v,i)=>s+(v-y[i])**2,0)/x.length);

test('Carbon reduces measured resonance displacement while keeping the transposed harmonic carriers',()=>{
  for(const shift of [-3,3]){
    const shifts=path.map(()=>shift);
    const [a]=voice(input).render(path,false,shifts);
    const [b]=voice(input).render(path,false,shifts,false,timbre);
    const f=96*2**(shift/12);
    assert(error(centroids(b,f))<.6*error(centroids(a,f)));
    // Near the centre of the first resonance, output remains harmonic
    // at the new pitch. It has not just returned to the input note.
    const k=Math.round(640/f);
    assert(amplitude(b,k*f)>.008);
    assert(amplitude(b,k*f)>10*amplitude(b,k*96));
    const [unity]=voice(input).render(path,false,shifts,false,{...timbre,formants:0,bass:0});
    assert.deepEqual(unity,a);
  }
});

test('Timbre preserves polarity and silence, skips sparse spectra and backs off at attacks',()=>{
  const shifts=path.map(()=>3);
  const [l,r]=voice(input,input.map(v=>-v)).render(path,false,shifts,false,timbre);
  assert(l.every((v,i)=>Math.abs(v+r[i])<1e-6));
  const zero=new Float32Array(input.length);
  const [left,right]=voice(input,zero).render(path,false,shifts,false,timbre);
  assert(left.some(v=>Math.abs(v)>.01) && right.every(v=>Math.abs(v)<1e-8));
  const single=input.map((_,i)=>.25*Math.cos(i*2*Math.PI*610/rate));
  for(const x of [zero,single]){
    const dry=voice(x).render(path,false,shifts);
    assert.deepEqual(voice(x).render(path,false,shifts,false,timbre),dry);
  }

  const hit=input.map((v,i)=>i>5568 && i<5780?4*v:v);
  const render=(x,t)=>voice(x).render([.1],false,[3],false,
    {...timbre,transients:Math.max(0,t),bass:0,enabled:t>=0})[0];
  const ref=render(hit,-1),max=rms(render(hit,0),ref);
  assert(max>.02);
  assert(Math.abs(rms(render(hit,.5),ref)/max-.5)<1e-5);
  assert.deepEqual(render(hit,1),ref);
  assert.deepEqual(render(input,1),render(input,0));
});

test('Residual and reference stay sample aligned through glides, zero crossings, cuts, tile boundaries and reset',()=>{
  const times=path.map((t,i)=>i<19?t:t-.3);
  const glide=path.map((_,i)=>i>23&&i<31?0:Math.sin(.23*i)*6);
  const ref=voice(input).render(times,true,glide,true);
  const wet=voice(input).render(times,true,glide,true,timbre);
  const unarmed=voice(input).render(times,true,glide,true,{...timbre,enabled:false});
  assert.deepEqual(ref,unarmed);
  assert(rms(ref[0],wet[0])>.005);
  const shared=voice(input),other=voice(input.map(v=>v*.8));
  const out=new Float32Array(wet[0].length);
  for(let i=0;i<path.length;i+=8){
    const p=times.slice(i,i+8),s=glide.slice(i,i+8);
    const [a,b,dl,dr]=shared.render(p,true,s,true,{...timbre,enabled:false},true);
    const at=i*hop;
    assert.deepEqual(a,ref[0].slice(at,at+a.length));
    assert.deepEqual(b,ref[1].slice(at,at+a.length));
    assert(dl.every((v,j)=>Math.abs(a[j]+v-wet[0][at+j])<1e-7));
    assert(dr.every((v,j)=>Math.abs(b[j]+v-wet[1][at+j])<1e-7));
    other.render(p,true,s.map(x=>-x),true,timbre);
  }
  shared.reset();
  for(let i=0;i<path.length;i+=3)
    out.set(shared.render(times.slice(i,i+3),true,glide.slice(i,i+3),true,timbre)[0],i*hop);
  assert.deepEqual(out,wet[0]);
  shared.reset();
  assert.deepEqual(shared.render(times,true,glide,true,timbre),wet);
  assert.throws(()=>shared.render(times,true,glide,true,{...timbre,formants:NaN}),RangeError);
});

test('Native formant ABI rejects invalid windows, modes, strengths, ratios and scratch lengths',async()=>{
  const {instance}=await WebAssembly.instantiate(read('dist/mleko.wasm'));
  const w=instance.exports;
  w.__wasm_call_ctors?.();
  const a=n=>[w.blood_alloc(4*n,16),n];
  const args=[...a(15360),1441,1,1.25,.85,.8,w.blood_alloc(8*11264,16),11264,...a(1920),...a(1920)];
  assert.equal(w.mleko_carbon_colour(...args),1);
  for(const [idx,n] of [[1,0],[2,0],[2,5762],[3,5],[4,NaN],[5,-1],[6,1.01],[8,8192],[10,0],[12,100]]){
    const b=args.slice();b[idx]=n;
    assert.equal(w.mleko_carbon_colour(...b),0);
  }
});
