// Memory and read-ahead probe. The generated signal is a stationary,
// low-amplitude test tone with isolated impulses. No full audio buffer,
// media file or external recording is needed to exercise a long source.
import {readFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {strict as assert} from 'node:assert';
import {makeEngine} from '../src/engine.mjs';
const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const engine=await makeEngine(binary,{events:[],kicks:[]});
const rate=48000,seconds=Number(process.argv[2]??60);
if(!Number.isFinite(seconds)||seconds<45||seconds>7200)throw Error('Use 45 to 7200 seconds.');
const length=Math.floor(seconds*rate);
const source=[0,1].map(lane=>{
  const table=Float32Array.from({length:rate},(_,i)=>
    .15*Math.sin(2*Math.PI*(431+lane*31)*i/rate)+(i%24000<6?.2:0));
  return {length,subarray(start,end){
    assert(start>=0&&end<=length&&end-start<=rate);
    const offset=start%rate,size=end-start;
    if(offset+size<=rate)return table.subarray(offset,offset+size);
    const piece=new Float32Array(size);
    piece.set(table.subarray(offset));
    piece.set(table.subarray(0,size-rate+offset),rate-offset);
    return piece;
  }};
});
const buffer={numberOfChannels:2,length,sampleRate:rate,getChannelData:k=>source[k]};
const start=performance.now(),split=await engine.splitDeck(0,buffer);
const analysisMs=performance.now()-start;
assert(split.streamed);
const render=engine.stretchDeck(0,buffer);
const initialBytes=split.pcmBytes;
const at=performance.now(),times=[];
const offset=split.cacheInfo.tileFrames*split.cacheInfo.capacity/rate-1.6;
for(let chunk=0;chunk<30;chunk++){
  const t=offset+chunk*.16;
  const before=performance.now();
  const result=render.render(Array.from({length:8},(_,i)=>t+i*.02),false,
    undefined,false,undefined,false,split.parts,true);
  times.push(performance.now()-before);
  for(let i=0;i<result[0].length;i+=91){
    const sum=result.parts.reduce((n,part)=>n+part[0][i],0);
    assert(Math.abs(sum-result[0][i])<1e-6);
  }
  await wait(Math.max(0,at+160*(chunk+1)-performance.now()));
}
const cached=split.cacheInfo;
assert(cached.prefetched>0);
assert.equal(split.pcmBytes,initialBytes);
assert.equal(split.pcmBytes,28*11264*6*4);
const summary={seconds,analysisMs,initialBytes,uncompressedStemBytes:3*2*4*length,
  indexBytes:split.indexBytes,levelBytes:split.levels.byteLength,
  renderSeconds:4.8,peakRenderMs:Math.max(...times),...cached};
console.log(JSON.stringify(summary,null,2));
