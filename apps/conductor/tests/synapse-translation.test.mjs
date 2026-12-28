import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {compare} from '../synapse/reference/compare.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true,true,true,true,true,true,true);
const score=String(read('translation/Translation.mleko')).replace('iterations 2','iterations 1').replace('access local','access approved');
const policy=compile(score,5).memory;
import {lockPlan,carbon,renderReference} from '../synapse/translation/stretch.mjs';
function pulses(hz,bpm,rate=16000){
  const period=Math.round(rate*60/bpm);
  const frames=hz.length*8*period;
  const b=Buffer.alloc(44+frames*4);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  [16,131073,rate,rate*4,1048580].forEach((v,i)=>b.writeUInt32LE(v,16+i*4));
  b.write('data',36);b.writeUInt32LE(frames*4,40);
  for(let i=0;i<frames;i++){
    const frequency=hz[Math.floor(i/period/8)];
    const x=Math.round(24576*Math.exp(-6*(i%period)/period)*Math.sin(2*Math.PI*frequency*(i%period)/rate));
    b.writeInt16LE(x,44+4*i);b.writeInt16LE(x,46+4*i);
  }
  return new Blob([b]);
}
test('Translation policy is typed and isolated',async()=>{
  assert.deepEqual(policy.translation,{locked:true,band:'full',mono:false});
  for(const band of ['low','mid','high']){
    const alt=score.replace('clock locked','clock original').replace('monitor stereo','monitor mono').replace('band full','band '+band);
    assert.deepEqual(compile(alt,5).memory.translation,{locked:false,band,mono:true});
  }
  for(const field of ['clock locked','band full','monitor stereo'])
    assert.throws(()=>compile(score.replace(field,field+'x'),5));
  const old=await compiler(wasm,true,true,true,true,true,true,true,true);
  assert.throws(()=>old(score,5));
});
test('Reordered phrases keep local beat maps at different sample rates',async()=>{
  const r=await compare([pulses([60,800,4500],120,44100),pulses([60,4500,800],100,48000)],wasm,policy);
  const row=r.alignment.pairs[1], plan=lockPlan(row);
  assert.equal(row.ref.at,9.6);
  assert.equal(plan.duration,4);
  assert.ok(Math.abs(plan.sourceAt(.5)-.6)<.01);
  assert.ok(Math.abs(plan.sourceAt(4)-4.8)<.01);
});
const cue=ticks=>({at:0,duration:ticks.at(-1),ticks});
const grid=step=>cue(Array.from({length:9},(_,i)=>step*i));
test('Drift follows each anchor and invalid maps fall back',()=>{
  const mix=cue([0,.5,1]),ref=cue([0,.6,1]);
  const plan=lockPlan({mix,ref});
  assert.equal(plan.sourceAt(.5),.6);
  assert.equal(plan.sourceAt(.75),.8);
  for(const bad of [{}, {...ref,duration:2},cue([0,1]),cue([0,.01,1]),cue([0,.5,3]),cue([0,.5,.5])])
    assert.ok(lockPlan({mix,ref:bad}).reason);
});
const rate=48000;
for(const step of [.6,.4])test('Carbon stereo pitch and beat placement at '+step+' seconds per beat',async()=>{
  const attach=await carbon(wasm),row={mix:grid(.5),ref:grid(step)},plan=lockPlan(row);
  const period=step*rate;
  const left=Float32Array.from({length:period*8},(_,i)=>.65*Math.sin(2*Math.PI*440*i/rate));
  const song={rate,left,right:left.map(x=>-x)};
  assert.equal(await renderReference(attach,song,row,plan,()=>true),null);
  const out=await renderReference(attach,song,row,plan);
  assert.equal(out.left.length,4*rate);
  let cycles=0;
  for(let i=rate/2;i<3.5*rate;i++){
    if(out.left[i-1]<=0&&out.left[i]>0)cycles++;
    assert.ok(Math.abs(out.left[i]+out.right[i])<1e-6);
  }
  console.log('Measured Hz',cycles/3);
  assert.ok(Math.abs(cycles/3-440)<2);
  const click=left.map((x,i)=>x*Math.exp(-(i%period)/600));
  const beats=await renderReference(attach,{rate,left:click,right:click},row,plan);
  for(let j=1;j<8;j++){
    const expected=j*rate/2;
    let peak=expected;
    for(let i=expected-4800;i<expected+4800;i++)
      if(Math.abs(beats.left[i])>Math.abs(beats.left[peak]))peak=i;
    assert.ok(Math.abs(beats.left[peak])>.1);
    assert.ok(Math.abs(peak-expected)<.03*rate,'Beat error in samples '+(peak-expected));
  }
});
