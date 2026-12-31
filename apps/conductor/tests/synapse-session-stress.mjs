// Optional offline soak. No media is written to disk.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sessionCompiler,score} from '../synapse/session/score.mjs';
import {stage} from '../synapse/session/timeline.mjs';
import {renderMaster,encodeWav} from '../synapse/mastering/render.mjs';
const parse=await sessionCompiler(readFileSync(new URL('../synapse/synapse.wasm',import.meta.url)));
const rate=48000,frames=600*rate,n=1000000;
const base={gain:0,hz:1000,threshold:-18,ratio:1,spread:100};
const events=Array.from({length:n},(_,i)=>({
  frame:Math.floor(i*(frames-1)/(n-1)),key:['hz','gain','threshold','ratio','spread'][i%5],
  value:[400+i%3200,i%7-3,-12-i%9,1+(i%3),80+i%41][i%5]
}));
const text=score({rate,frames,base,events});
const t=performance.now();
const take=parse(text,{eq:4,ratio:3,width:25});
assert.equal(take.events.length,n);
for(let i=0;i<n;i++){
  const a=events[i],b=take.events[i];
  assert.ok(a.frame===b.frame&&a.key===b.key&&a.value===b.value);
}
console.log('Verified all',n,'events in',text.length,'bytes in',Math.round(performance.now()-t),'ms');
const left=Float32Array.from({length:frames},(_,i)=>.3*Math.sin(i*.1));
const mix={left,right:left.map(v=>-.25*v),rate,frames};
const parts=Array.from({length:150},(_,i)=>({at:i*rate*4,wet:i%2?.8:1}));
const result=await renderMaster([mix,mix],[stage(take,parts)],{headroom:1,stages:1},()=>false,console.log);
assert.ok(Number.isFinite(result.master.peak)&&result.master.peak<=-1);
assert.ok(Number.isFinite(result.master.lufs));
const file=await encodeWav(result.song);
assert.equal(file.size,44+frames*6);
assert.notDeepEqual(result.song.left.slice(-64),left.slice(-64));
console.log({frames,bytes:file.size,master:result.master,elapsedSeconds:(performance.now()-t)/1000});
