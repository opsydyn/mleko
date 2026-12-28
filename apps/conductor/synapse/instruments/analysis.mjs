import {decodeAudio} from '../../weave/src/decode.mjs';
import {createAnalysis} from '../../weave/src/analysis.mjs';
import {createFeatures} from '../../weave/src/features.mjs';
import {createDiscovery} from '../../weave/src/discovery.mjs';
import {validSource} from './summary.mjs';

export async function analyse(bytes,binary,limits,progress){
  if(bytes.byteLength>limits.megabytes*1000000)throw Error('File exceeds score limit.');
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const song=await decodeAudio(bytes);
  const {rate,frames,channels,left,right}=song;
  if(!validSource(song,limits))throw Error('Recording exceeds the duration or decoded frame limit.');
  const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
  w.__wasm_call_ctors?.();
  const m=createAnalysis(w).measure(left,right,0,frames);
  const features=await createFeatures(w).scan(song,x=>progress?.(x*.5));
  // Feed the very same hops to Taffeta's attack detector and band meters.
  const discovery=createDiscovery(w,{scan:async()=>features});
  const {events}=await discovery.scan(song,x=>progress?.(.5+x*.5));
  const hits=events.filter(e=>e.kind==='transient').sort((a,b)=>b.score-a.score);
  const energy=['bass','mid','treble'].map(key=>{
    let sum=0;
    for(let i=0;i<features.count;i++)
      sum+=features[key][i]*Math.min(features.hop,frames-i*features.hop);
    return sum;
  });
  const total=energy.reduce((a,b)=>a+b);
  return {hash,rate,frames,channels,peak:Math.max(...m.peaks.slice(0,2)),
    rms:Math.sqrt(m.power[2]+m.power[3]),corr:Number.isFinite(m.corr)?m.corr:null,
    side:Number.isFinite(m.ratio)?m.ratio:null,bands:energy.map(e=>total?e/total:0),
    envelope:m.env.map(([l,r])=>Math.hypot(l,r)/Math.SQRT2),
    count:hits.length,hits:hits.slice(0,9).map(h=>h.event).sort((a,b)=>a-b)};
}
