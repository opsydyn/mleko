import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {initial,score,validate} from '../synapse/precision/curves.mjs';
import {capture,proposals} from '../synapse/touch/take.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const compile=await compiler(read('synapse.wasm'),...Array(14).fill(true));
const policy=compile(String(read('touch/Touch.mleko')),5).memory;
const patch={gain:1,hz:1000,threshold:-18,ratio:2,width:110,precision:{fade:50}};
const clip={...initial(2,85,patch),at:0,duration:1};
const moves=Array.from({length:1000},(_,i)=>({frame:i*48,value:Math.round(Math.sin(i/100)*240)/100,key:'gain'}));
const parse=text=>validate(compile.curve(text),clip,100,12,policy.correction);
test('Continuous events survive score reduction and signed Blood round trip',()=>{
  const take=capture(clip,patch,moves,48000,48000,12);
  const compiled=parse(take.original);
  assert.deepEqual(take.events,moves);
  assert.equal(compiled.direct.gain.length,12);
  assert.equal(compiled.direct.gain.at(-1)[1],moves.at(-1).value);
  assert.equal(score(compiled),take.original);
  assert.equal(capture(clip,patch,[],48000,48000,12),null);
  assert.equal(take.before,score(clip));
});
test('Multiple parameters latch independently and preserve pre-touch automation',()=>{
  const c={...clip,direct:{hz:[[0,200],[100,500]]}};
  const events=[{key:'spread',frame:200,value:96},{key:'hz',frame:750,value:2200}];
  const take=capture(c,patch,events,1000,1000,8);
  const {direct}=parse(take.original);
  assert.equal(direct.hz[0][1],200);
  assert.equal(direct.hz.at(-1)[1],2200);
  assert.equal(direct.spread.at(-1)[1],96);
  assert.deepEqual(direct.threshold,[[0,-18],[100,-18]]);
  events[0].value=111;
  assert.equal(take.events[0].value,96);
});
test('Rule agents return distinct valid edits and leave take and current score intact',()=>{
  const take=capture(clip,patch,moves,48000,48000,12);
  const c=parse(take.original),before=structuredClone([take,c]);
  const ideas=proposals(c,take,{note:'Test gap',patch:{gain:-2}});
  assert.equal(ideas.length,2);
  for(const idea of ideas){
    const edit=parse(idea.text);
    assert.notDeepEqual(edit.direct.gain,c.direct.gain);
    assert.deepEqual(edit.direct.hz,c.direct.hz);
  }
  assert.deepEqual([take,c],before);
});
test('Worklet applies a live width move at the scheduled frame using the render kernel',async()=>{
  let Processor;
  globalThis.AudioWorkletProcessor=class {port={}};
  globalThis.registerProcessor=(_,p)=>Processor=p;
  globalThis.sampleRate=48000;globalThis.currentFrame=0;
  try{
    await import('../synapse/touch/worklet.mjs');
    const p=new Processor({processorOptions:{clip,patch,fade:50}});
    p.port.onmessage({data:{start:128}});
    const data=[new Float32Array(128).fill(.2),new Float32Array(128).fill(-.2)];
    const out=[new Float32Array(128),new Float32Array(128)];
    p.process([data],[out]);assert.equal(out[0][0],0);
    p.port.onmessage({data:{key:'spread',value:85}});
    const copy=data.map(x=>x.slice());
    await processCue({sampleRate:48000,length:128,getChannelData:i=>copy[i]},
      {...patch,precision:{fade:50,clips:[{...clip,direct:{spread:[[0,85],[100,85]]}}]}});
    globalThis.currentFrame=128;
    p.process([data],[out]);assert.deepEqual(out,copy);
    // Raw playback must apply an event inside a render quantum, even
    // when its position falls between two editable percentage points.
    const replay=new Processor({processorOptions:{clip,patch,fade:50,events:[
      {frame:0,key:'spread',value:85},{frame:89,key:'spread',value:120}
    ]}});
    replay.port.onmessage({data:{start:128}});
    replay.process([data],[out]);
    assert.deepEqual(out[0].slice(0,89),copy[0].slice(0,89));
    assert.ok(out[0][89]>copy[0][89]);
    assert.ok(out[1][89]<copy[1][89]);
  }finally{
    for(const k of ['AudioWorkletProcessor','registerProcessor','sampleRate','currentFrame'])delete globalThis[k];
  }
});
