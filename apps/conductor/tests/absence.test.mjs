import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAbsence} from '../src/absence.mjs';

const wasm = new WebAssembly.Instance(new WebAssembly.Module(
  readFileSync(new URL('../dist/mleko.wasm', import.meta.url)))).exports;
wasm.__wasm_call_ctors?.();
const refs = [];
function refresh() {
  for (const r of refs) r.view = new r.Type(wasm.memory.buffer,r.ptr,r.size);
}
function reserve(Type,size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT,16) >>> 0;
  assert(ptr);
  const r = {ptr,Type,size};
  refs.push(r);
  refresh();
  return r;
}
const detect = createAbsence(wasm,reserve,refresh);
const grid = {beatAt:t=>t*2,secondsAt:b=>b/2};
const defaults = {cycle:4,step:0.5,history:3,threshold:0.72,band:'all'};
const near = (a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);

// 10 ms analysis readings only. No audio is generated or played here.
function empty(duration=16) {
  const zeros = () => new Float32Array(Math.ceil(duration*100));
  return {power:zeros(),low:zeros(),air:zeros(),duration};
}
function stamp(features,t,band='kick',gain=1) {
  const [p,k,h] = {kick:[.5,.48,.02], snare:[.5,.12,.08], accent:[.12,.008,.19]}[band];
  const start = Math.round(t*100);
  features.power.fill(p*gain,start,start+3);
  features.low.fill(k*gain,start,start+3);
  features.air.fill(h*gain,start,start+3);
}

test('Rest finds the missing member of each attack family despite an unrelated hit',()=>{
  for (const [band,other] of [['kick','snare'],['snare','accent'],['accent','kick']]) {
    const input = empty();
    for (let i=0;i<8;i++) stamp(input,2*i+0.25,i===5 ? other : band);
    const gaps = detect(input,grid,defaults);
    assert.equal(gaps.length,1,band);
    const [gap] = gaps;
    assert.equal(gap.band,band);
    near(gap.time,10.25);
    assert.equal(gap.gridBeat,20.5);
    assert(gap.confidence>=0.98 && gap.observed===0 && gap.expected>0.98);
    assert(gap.sourceTime<gap.time && gap.sourceGridBeat<gap.gridBeat);
    assert(Object.isFrozen(gaps) && Object.isFrozen(gap) && Object.isFrozen(gap.history));
    assert.equal(gap.history.length,3);
    assert(Object.isFrozen(gap.historyTimes));
    assert(gap.historyTimes.includes(gap.sourceTime));
    assert.deepEqual(gap.historyTimes,[4.25,6.25,8.25]);
    assert.deepEqual(gap.historyTimes,[4.25,6.25,8.25]);
    assert(Object.isFrozen(gap.historyTimes));
    assert.deepEqual(detect(input,grid,{...defaults,band}),gaps);
    assert.deepEqual(detect(input,grid,{...defaults,band:other}),[]);
    wasm.memory.grow(1);
    assert.deepEqual(detect(input,grid,defaults),gaps);
    stamp(input,10.25,band);
    assert.deepEqual(detect(input,grid,defaults),[]);
  }
});

test('Rest uses learned swing in beats across a tempo transition',()=>{
  const clock = {beatAt:t=>t<6?t*2:12+(t-6)/0.75,
    secondsAt:b=>b<12?b/2:6+(b-12)*0.75};
  const input = empty(17);
  for (const beat of [0,4,8,16,20,24]) stamp(input,clock.secondsAt(beat+0.16));
  const [gap] = detect(input,clock,defaults);
  assert.equal(gap.gridBeat,12);
  near(gap.beat,12.16);
  near(gap.time,6.12);
  near(gap.sourceBeat,8.16);
  near(gap.sourceTime,4.08);
  assert.deepEqual(gap.historyTimes,[0.08,2.08,4.08]);
  stamp(input,6.12);
  assert.deepEqual(detect(input,clock,defaults),[]);
});

test('Rest requires phase-coherent history, adapts after a dropout and gates silence',()=>{
  for (const level of [0,0.000001,0.22]) {
    const f = empty();
    for (const k of ['power','low','air']) f[k].fill(level);
    assert.deepEqual(detect(f,grid,defaults),[]);
  }
  const input = empty();
  for (const t of [0.5,2.5,4.5]) stamp(input,t);
  assert.deepEqual(detect(input,grid,defaults),[]);
  stamp(input,8.5);
  assert.equal(detect(input,grid,defaults).length,1);
  assert.deepEqual(detect(input,grid,{...defaults,history:4}),[]);
  assert.deepEqual(detect(input,grid,{...defaults,cycle:8}),[]);
  assert.deepEqual(detect(input,grid,{...defaults,history:8}),[]);
  const loose = empty();
  for (const t of [0.42,2.58,4.42,8.58]) stamp(loose,t);
  assert.deepEqual(detect(loose,grid,defaults),[]);
});

test('Rest caps output, keeps the most recent exemplar on ties and survives resized windows',()=>{
  const large = empty(5000);
  for (let t=0;t<5000;t+=0.5) if (t%1.5!==1) {
    stamp(large,t);
    stamp(large,t+0.25);
  }
  const opts = {...defaults,cycle:1,history:2,step:0.25};
  const result = detect(large,grid,opts);
  assert.equal(result.length,4096);
  assert.equal(result[0].sourceTime,0.5);
  assert(result.every((x,i)=>!i || x.time>result[i-1].time));
  assert.deepEqual(detect(empty(),grid,defaults),[]);
});

test('Rest rejects malformed policies, non-finite envelopes and non-increasing grids',()=>{
  const input = empty();
  for (const change of [{step:0},{step:0.75},{history:1},{history:9},{cycle:2.5},
    {cycle:0},{cycle:17},{threshold:0.45},{threshold:Infinity},{band:'clap'}])
    assert.throws(()=>detect(input,grid,{...defaults,...change}),/settings/);
  assert.throws(()=>detect(input,{...grid,secondsAt:()=>0.5},defaults),/measurements/);
  for(const v of [NaN,Infinity,-Infinity,-0.01]) {
    input.air[85]=v;
    assert.throws(()=>detect(input,grid,defaults),/measurements/);
  }
  assert.deepEqual(detect(undefined,grid,defaults),[]);
  assert.deepEqual(detect(empty(1),grid,defaults),[]);
});
