// Sweep the actual pair at 100 Hz. All decoded PCM stays in memory.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {makeEngine} from '../src/engine.mjs';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const engine=await makeEngine(readFileSync('dist/mleko.wasm'),{kicks:[],events:[]});
const text=readFileSync('Carbon.mleko','utf8');
const plan=engine.compile(text);
assert(plan.ok,plan.message);
assert.equal(plan.kind,'carbon');
async function decode(name){
  const p=spawn('ffmpeg',['-v','error','-i','assets/'+name+'.mp3','-f','f32le','-ar','48000','-ac','2','pipe:1'],{stdio:['ignore','pipe','inherit']});
  const chunks=[];
  p.stdout.on('data',b=>chunks.push(b));
  const [status]=await once(p,'close');
  assert.equal(status,0);
  const raw=Buffer.concat(chunks);
  const pcm=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
  const channels=[0,1].map(k=>Float32Array.from({length:pcm.length/2},(_,i)=>pcm[2*i+k]));
  return {length:channels[0].length,sampleRate:48000,numberOfChannels:2,getChannelData:i=>channels[i]};
}
const songs=await Promise.all(['loop','last-ride'].map(decode));
const decks=await Promise.all(songs.map((s,i)=>engine.scanDeck(i,s)));
const grids=decks.map((d,i)=>d.gridFor(plan.decks[i]));
const read=(i,t)=>decks[i].signals(grids[i],t,true);
const lo={},hi={};
let worst=0, overlap=0, handoffs=0;
const noSectionMix=engine.check(text.replace(', mix: 0.15 }',' }'));
assert(noSectionMix.ok);
const checkpoints=[];
const frames=Math.floor(Math.min(...decks.map(d=>d.duration))*100);
for(let k=0;k<frames;k++){
  const t=k/100, a=read(0,t),b=read(1,t);
  const f=engine.carbon.frame({a,b});
  const lone=engine.carbon.frame({a,b:{...b,playing:false}});
  assert(lone.wetA===0&&lone.wetB===0&&lone.duckA===0&&lone.duckB===0);
  for(const [key,value] of Object.entries(f)){
    assert(Number.isFinite(value));
    lo[key]=Math.min(lo[key]??Infinity,value);
    hi[key]=Math.max(hi[key]??-Infinity,value);
  }
  const base=engine.carbon.frame({a,b},noSectionMix);
  if(Math.abs(base.mix-f.mix)>1e-8){
    assert.equal(b.section,'breakdown');
    handoffs++;
    assert(Math.abs(f.mix-.15) < Math.abs(base.mix-.15));
  }
  if(f.duckA*f.duckB*f.wetA*f.wetB>0.000001)overlap++;
  for(let i=0;i<2;i++) worst=Math.max(worst,Math.abs(grids[i].secondsAt(grids[i].beatAt(t))-t));
  if([0,240,550,810,1070,1720,2320,2650].includes(k))checkpoints.push({time:t,a,b,frame:f});
}
for(const key of ['duckA','duckB','wetA','wetB','reaction'])assert(hi[key]>.01,key);
assert(handoffs>300);
assert(hi.mix>.79 && lo.mix<.21 && worst<1e-8 && overlap>0);
const pinned=decks[1].gridFor({tempo:142,origin:.4});
assert(Math.abs(pinned.beatAt(.4))<1e-8);
assert.equal(pinned.tempoAt(7),142);
assert.notEqual(grids[1].tempoAt(7),142);
const control=engine.carbon.frame({a:read(0,3),b:read(1,4)});
const silent=new Float32Array(120000);
const quiet=await engine.scanDeck(1,{sampleRate:48000,length:silent.length,numberOfChannels:1,getChannelData:()=>silent});
const level=quiet.signals(quiet.gridFor(plan.decks[1]),.5,true);
assert(level.energy===0&&level.hit===0&&level.air===0&&level.bass===0);
assert.deepEqual(engine.carbon.frame({a:read(0,3),b:read(1,4)}),control);
console.log(JSON.stringify({
  frames,overlap,handoffs,worstGridErrorSeconds:worst,
  decks:decks.map(d=>({grid:d.detected,duration:d.duration,sections:d.sections})),
  min:lo,max:hi,checkpoints,isolated:true,silence:true
},null,2));
