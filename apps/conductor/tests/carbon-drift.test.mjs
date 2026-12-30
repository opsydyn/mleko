import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const engine=await makeEngine(binary,{kicks:[],events:[]});
const auto={origin:'auto',tempo:'auto'};

// Known diagnostic attack times. The scanner sees only the PCM, including
// the quiet lead-in and any missing attacks.
async function scan(speed,beats=96,skip=()=>false,noise=0,origin=.2){
  const times=[origin],sampleRate=48000;
  for(let i=0;i<beats;i++)times.push(times.at(-1)+60/speed(i));
  const pcm=new Float32Array(Math.ceil((times.at(-1)+.3)*sampleRate));
  if(noise){
    let seed=3123;
    for(let i=0;i<pcm.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      pcm[i]=noise*(seed/2**31-1);
    }
  }
  for(const [index,time] of times.entries()){
    if(skip(index))continue;
    const offset=Math.floor(sampleRate*time);
    for(let j=0;j<1200;j++)pcm[offset+j]+=.6*Math.sin(.013*j)*Math.exp(-.003*j);
  }
  const recording=await engine.scanDeck(0,{
    sampleRate,length:pcm.length,getChannelData:()=>pcm,numberOfChannels:1
  });
  const grid=recording.gridFor(auto);
  const errors=times.map((time,i)=>Math.abs(time-grid.secondsAt(i)));
  return {recording,grid,worst:Math.max(...errors)};
}

test('Carbon clocks track both directions of tempo drift through PCM and the Blood grid',async t=>{
  for(const speed of [i=>100+i*.45,i=>145-i*.43,i=>122+1.8*Math.sin(i*.11)]){
    const {recording,grid,worst}=await scan(speed);
    t.diagnostic(`Initial ${speed(0)} BPM, worst timing error ${(worst*1000).toFixed(2)} ms`);
    assert(grid.reliable && grid.adaptive);
    assert(worst<.001);
    const pinned=recording.gridFor({origin:.15,tempo:120});
    assert.equal(pinned.adaptive,false);
    assert.equal(pinned.secondsAt(86),43.15);
  }
});

test('Blood refines attack positions inside a 10 ms hop even with background noise',async t=>{
  for(const speed of [i=>100+i*.45,i=>145-i*.43]){
    const {grid,worst}=await scan(speed,96,undefined,.03);
    t.diagnostic(`Noisy ${speed(0)} BPM start, worst timing error ${(worst*1000).toFixed(2)} ms`);
    assert(grid.adaptive && grid.reliable);
    assert(worst<.002);
  }
});

test('Sudden changes keep the beat count, including a slowdown resembling a skipped beat',async()=>{
  for(const [a,b] of [[112,147],[140,96],[148,90]]){
    const {grid,worst}=await scan(i=>i>=35?b:a);
    assert(grid.adaptive && grid.reliable);
    assert(worst<.001,`${a}→${b} BPM, worst error ${worst} seconds`);
  }
});

test('A breakdown keeps the elapsed beats and reacquires the next attack',async()=>{
  const {grid,worst}=await scan(i=>120+.07*i,180,i=>i>=90 && i<102);
  assert(grid.adaptive && grid.reliable);
  assert(worst<.016,`worst error ${worst} seconds`);
});

test('Stationary clocks remain constant and silence or too few attacks cannot certify a lock',async()=>{
  const {grid,worst}=await scan(()=>120,96,undefined,0,.207);
  assert(grid.reliable);
  assert(!grid.adaptive);
  assert(worst<.001);
  for(const skip of [()=>true,i=>i>=6]){
    const {grid,recording}=await scan(()=>120,32,skip);
    assert(!grid.reliable);
    assert(recording.gridFor({origin:.2,tempo:120}).reliable);
  }
});

test('Irregular attacks cannot inherit a lucky opening phase vote',async()=>{
  let seed=9;
  const {grid}=await scan(()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return 70+110*seed/2**32;
  });
  assert.equal(grid.reliable,false);
});

test('An hour of phase drift with sixteenth-note attacks stays aligned without accumulating error',t=>{
  // Exercise the long scan as compact 100 Hz analysis lanes, without allocating
  // an hour of stereo audio. Lower-weight clicks mark the subdivisions.
  const wasm=engine.wasm, beats=7200;
  const rows=4*beats+1;
  const input=wasm.blood_alloc(7*rows*8,16)>>>0;
  const output=wasm.blood_alloc((4+2*rows)*8,16)>>>0;
  assert(input && output);
  const path=new Float64Array(wasm.memory.buffer,input,7*rows);
  const times=[.41];
  for(let beat=0;beat<beats;beat++){
    const time=times[beat], period=60/(120+1.3*Math.sin(.02*beat));
    for(let k=0;k<4;k++){
      const p=7*(4*beat+k);
      path[p]=Math.round((time+period*k/4)*100);
      path[p+1]=k===0?.9:.08;
    }
    times.push(time+period);
  }
  path[7*(rows-1)]=Math.round(times.at(-1)*100);
  path[7*(rows-1)+1]=.9;
  const points=wasm.mleko_carbon_drift(input,path.length,120,.41,.45,output,4+2*rows)-1;
  assert(points>2 && points<rows);
  const knots=new Float64Array(wasm.memory.buffer,output+32,2*points);
  assert.equal(knots.at(-1),beats);
  let i=0,worst=0;
  for(const [beat,time] of times.entries()){
    while(knots[i+3]<beat)i+=2;
    const f=(beat-knots[i+1])/(knots[i+3]-knots[i+1]);
    worst=Math.max(worst,Math.abs(time-(knots[i]+f*(knots[i+2]-knots[i]))));
  }
  t.diagnostic(`${points} knots for ${beats} beats, worst timing error ${(worst*1000).toFixed(2)} ms`);
  assert(worst<.01);
});
