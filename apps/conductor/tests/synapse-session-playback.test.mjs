import test from 'node:test';
import assert from 'node:assert/strict';
import {sections,stage,sessionReader} from '../synapse/session/timeline.mjs';
import {journal,fingerprint} from '../synapse/session/journal.mjs';
import {processCue} from '../synapse/correction/dsp.mjs';
import {renderMaster,encodeWav} from '../synapse/mastering/render.mjs';

const rate=48000;
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const take={base,rate,frames:rate,events:[
  {frame:21,key:'spread',value:110},{frame:21,key:'spread',value:125},
  {frame:rate/2+19,key:'spread',value:75}
]};
const caps=sections({songs:[{rate}],profiles:[[{at:0},{at:.5}]],alignment:{pairs:[{i:0,a:'drop'}]}},
  {automation:{drop:100,cue:50}});
const patch=stage(take,caps);
test('Performance holds through transitions, applies score caps and renders same-frame changes precisely',async()=>{
  const left=new Float32Array(rate).fill(.25),right=left.map(v=>-v);
  const mix={rate,left,right};
  const {song,trim}=await renderMaster([mix,mix],[patch],{headroom:1,stages:1});
  assert.equal(trim,0);
  const pcm=Buffer.from(await (await encodeWav(song)).arrayBuffer());
  for(const [i,x] of [[20,1],[21,1.25],[23999,1.25],[24000,1.125],[24018,1.125],[24019,.875],[47999,.875]]){
    assert.equal(pcm.readIntLE(44+i*6,3),x*2097152);
    assert.equal(pcm.readIntLE(47+i*6,3),-x*2097152);
  }
  assert.equal(left[21],.25);
});

test('Live worklet and master kernel agree at every sample for dense stereo automation',async()=>{
  const moves=Array.from({length:700},(_,i)=>({frame:i*6,key:['gain','threshold','ratio','hz','spread'][i%5],
    value:[-4+i%8,-30+i%12,1+i%3,400+i*20,80+i%40][i%5]}));
  const p=stage({...take,events:moves},[{at:0,wet:1},{at:2901,wet:.75}]);
  let Processor;
  globalThis.AudioWorkletProcessor=class {port={}};
  globalThis.registerProcessor=(name,processor)=>{if(name==='synapse-session')Processor=processor};
  globalThis.sampleRate=rate;
  try{
    await import('../synapse/session/processor.mjs');
    const instance=new Processor({processorOptions:p});
    instance.port.onmessage({data:{start:0}});
    const inputs=[.4,.3].map((v,c)=>Float32Array.from({length:4096},(_,i)=>v*Math.sin(i*(.13+c*.07))));
    const expected=inputs.map(data=>data.slice());
    await processCue({sampleRate:rate,length:4096,getChannelData:i=>expected[i]},p);
    for(let i=0;i<4096;i+=128){
      globalThis.currentFrame=i;
      const out=[new Float32Array(128),new Float32Array(128)];
      instance.process([inputs.map(data=>data.subarray(i,i+128))],[out]);
      for(let j=0;j<2;j++)assert.deepEqual(out[j],expected[j].subarray(i,i+128));
    }
  }finally{
    for(const k of ['AudioWorkletProcessor','registerProcessor','sampleRate','currentFrame'])delete globalThis[k];
  }
});
test('Very long holds and same-frame updates remain aligned without percent resampling',()=>{
  const frames=rate*3600;
  const events=[{key:'gain',frame:0,value:-2.12},{key:'gain',frame:frames-1,value:1.22}];
  const read=sessionReader({take:{...take,frames,events},sections:caps});
  assert.equal(read(frames-2).direct.gain,-2.12);
  assert.equal(read(frames-1).direct.gain,1.22);
});
test('Checkpoint failure blocks later writes and sealing without destroying the local take',async()=>{
  const calls=[],events=Array(10000).fill(take.events[0]);
  const store={begin:async()=>1,append:async(id,index,batch)=>{
    calls.push([index,batch.length]);if(index===1)throw Error('full');
  },finish:()=>assert.fail('must not seal partial data')};
  const log=await journal(store,'key',{...take,events},null,()=>{});
  log.flush();events.push(take.events[2]);
  await assert.rejects(log.seal(rate),/full/);
  assert.deepEqual(calls,[[0,4096],[1,4096]]);
  assert.equal(events.length,10001);
});
test('Take fingerprints bind ordered content regardless of names',async()=>{
  const a=new Blob(['a']),b=new Blob(['b']);
  const id=await fingerprint([a,b]);
  assert.match(id,/^[0-9a-f]{64}$/);
  assert.equal(id,await fingerprint([new Blob(['a']),b]));
  assert.notEqual(id,await fingerprint([b,a]));
});
