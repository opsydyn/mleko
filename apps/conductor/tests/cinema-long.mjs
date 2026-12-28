// No real-time wait, external media or multi-GB allocation. Use the actual
// film pipeline and Matroska bytes, substituting a frame ID for the bitmap
// and compressed video packet. Inspect the bytes before discarding them.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createDuplexReader} from '../src/carbon-duplex.mjs';
import {createCinemaTape,createCinemaScene} from '../src/carbon-cinema.mjs';
import {renderCarbonFilm} from '../src/carbon-film.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const wasm=read('dist/mleko.wasm'),score=read('Cinema.mleko').toString();
const engine=await makeEngine(wasm,{events:[],kicks:[]});
const start=performance.now();
const rate=48000,frames=rate*15000+41,count=900001;
const time=i=>Math.round(i*1e6/60);
const end=Math.round(frames*1e6/rate);
const clock=engine.sync.video(frames,rate);
assert.equal(clock.count,count);

// One movement on the fader and one on ring.morph every 200 ms. Set
// morph seven samples early so the scene's sampled value and the precise
// event edge can both be checked, even beyond the 4 GiB WAV boundary.
const targets=engine.carbon.gestureTargets(engine.carbon.check(score));
const morph=targets.indexOf('ring.morph');
assert(morph>0);
const fader=n=>(n%127)/127,ring=n=>((n*13)%251)/251;
const steps=75001,moves=new Float64Array(steps*6);
for(let n=0;n<steps;n++)
  moves.set([Math.max(0,n*9600-7),morph,ring(n),n*9600,0,fader(n)],6*n);
const anchors=Float64Array.of(0,0,0,frames,frames/24000,0);
const reader=createDuplexReader(engine,{source:score,anchors,moves},frames);
const grid={duration:15001,beatAt:s=>2*s,performance:[]};
const tape=createCinemaTape(engine,rate,[grid,grid]);
const deck={playing:true,beat:0,energy:.6,bass:.4,air:.5,hit:.1};
tape.capture(0,{a:deck,b:deck,mix:.5},0,0,{},false);
tape.capture(7500,{a:deck,b:deck,mix:.5},1,1,{},false);
const scene=createCinemaScene(tape.finish(t=>t,frames),engine.carbon.projectionTargets);
let peakBeatError=0,gestures=0,projected=0;
const canvas={width:1920,height:1080};
function paint(i,sample){
  assert.equal(sample,i*800);
  const n=Math.floor(i/12);
  if(i%12===0){
    if(n){
      assert.equal(reader(sample-8).values['ring.morph'],ring(n-1));
      assert.equal(reader(sample-7).values['ring.morph'],ring(n));
      assert.equal(reader(sample-1).values['mix.position'],fader(n-1));
    }
    gestures+=2;
  }
  const view=scene(reader(sample));
  assert.equal(view.leader,Number(i>=450000));
  assert.equal(view.sample.mix,fader(n));
  assert.equal(view.params['ring.morph'],ring(n));
  peakBeatError=Math.max(peakBeatError,Math.abs(view.sample.a.beat-i/30));
  canvas.id=i;projected++;
  return canvas;
}

// A virtual RF64 source. Only the current second exists, with unique
// stereo sample markers at every picture boundary and a short last read.
const header=engine.sync.wavHeader(frames,rate);
assert.equal(header.length,80);
let offset=header.length,audioReads=0;
const second=new Uint8Array(rate*6),tail=new Uint8Array(41*6);
const blob={size:frames*6+header.length,slice(a,b){
  assert.equal(a,offset);
  const data=b===this.size?tail:second;
  assert.equal(b-a,data.length);
  for(let p=0;p<data.length;p+=4800){
    const id=audioReads*60+p/4800;
    data[p]=id;data[p+1]=id>>8;data[p+2]=id>>16;
    data[p+3]=~id;data[p+4]=~(id>>8);data[p+5]=~(id>>16);
  }
  offset=b;audioReads++;
  return {arrayBuffer:()=>data.buffer};
}};

let released=0,encoded=0;
class Frame{
  constructor(surface,{timestamp,duration}){
    this.id=surface.id;
    this.timestamp=timestamp;
    assert.equal(timestamp,time(this.id));
    assert.equal(duration,(this.id+1===count?end:time(this.id+1))-timestamp);
  }
  close(){released++;}
}
class Encoder{
  static async isConfigSupported(){return {supported:true};}
  constructor({output}){this.output=output;this.queue=[];}
  get encodeQueueSize(){return this.queue.length;}
  configure(config){assert.equal(config.framerate,60);}
  encode({id,timestamp},{keyFrame}){
    assert.equal(id,encoded++);
    assert.equal(keyFrame,id%120===0);
    this.queue.push({type:keyFrame?'key':'delta',timestamp,byteLength:3,
      copyTo(b){b[0]=id;b[1]=id>>8;b[2]=id>>16;}});
    assert(this.queue.length<=6);
  }
  async flush(){
    while(this.queue.length)this.output(this.queue.pop());
  }
  close(){assert.equal(this.queue.length,0);}
}

// Decode the actual EBML clusters to check every muxed timestamp,
// frame ID, sample range and the final duration independently of the clock.
function integer(b,p,end){
  let v=0;
  while(p<end)v=v*256+b[p++];
  return v;
}
function field(b,i){
  const idEnd=i+Math.clz32(b[i])-23,width=Math.clz32(b[idEnd])-23;
  const begin=idEnd+width;
  const size=(b[idEnd]%(2**(8-width)))*256**(width-1)+integer(b,idEnd+1,begin);
  return {id:integer(b,i,idEnd),begin,end:begin+size};
}
const idAt=(b,i)=>b[i]+256*b[i+1]+65536*b[i+2];
let bytes=0,writes=0,maxWrite=0,clusters=0,beyond4GiB=0,audioFrames=0;
let videoEndUs=0,patched=false,headerBytes,seekTableAt;
function write(b){
  if(!writes)headerBytes=b;
  else if(writes===1)assert.equal(new TextDecoder().decode(b),score);
  else if(!seekTableAt){
    if(field(b,0).id===0x1c53bb6b)seekTableAt=bytes;
    else for(let p=0;p<b.length;){
      const c=field(b,p),stamp=field(b,c.begin),v=field(b,stamp.end);
      const block=field(b,v.begin),duration=field(b,block.end),audio=field(b,v.end);
      assert.equal(c.id,0x1f43b675);
      assert.equal(audio.end,c.end);
      const t=integer(b,stamp.begin,stamp.end);
      assert.equal(t,time(clusters));
      assert.equal(t,videoEndUs);
      videoEndUs=t+integer(b,duration.begin,duration.end);
      assert.equal(integer(b,block.begin+1,block.begin+3),0);
      assert.equal(integer(b,audio.begin+1,audio.begin+3),0);
      assert.equal(idAt(b,block.begin+4),clusters);
      assert.equal(idAt(b,audio.begin+4),clusters);
      assert.equal(idAt(b,audio.begin+7),0xffffff-clusters);
      assert.equal(audioFrames,800*clusters);
      audioFrames+=(audio.end-audio.begin-4)/6;
      if(bytes+p>=2**32)beyond4GiB++;
      p=c.end;clusters++;
    }
  }
  writes++;bytes+=b.length;maxWrite=Math.max(maxWrite,b.length);
}
function patch(at,b){
  headerBytes.set(b,at);
  const segment=field(headerBytes,field(headerBytes,0).end);
  assert.equal(segment.end,bytes);
  patched=true;
}

const output=await renderCarbonFilm({clock,take:{frames,sampleRate:rate,blob},score,
  write,patch,paint,Encoder,Frame});
assert.equal(gestures,steps*2);
assert(peakBeatError<1e-10);
assert.equal(audioFrames,frames);
assert.equal(offset,blob.size);
assert.equal(audioReads,15001);
for(const n of [output.frames,projected,released,encoded,clusters])assert.equal(n,count);
assert.equal(output.peakBatch,6);
assert.equal(output.peakQueue,6);
assert.equal(videoEndUs,end);
assert(patched&&seekTableAt>2**32&&beyond4GiB>0);
assert(maxWrite<=1024*1024);

const report={
  scope:'Accelerated Node simulation. Actual Blood/WASM clocks, gesture reader, two-row scene, film adapter and Matroska mux. Virtual RF64 stereo with sample markers. Frame IDs stand in for rasterization and compressed video. Output inspected in memory and discarded. No codec performance, hardware or sustained disk test.',
  node:process.version,wasmSHA256:hash(wasm),scoreSHA256:hash(score),
  filmSHA256:hash(read('src/carbon-film.mjs')),muxSHA256:hash(read('src/carbon-matroska.mjs')),
  rate,audioFrames,seconds:frames/rate,videoFrames:clusters,videoEndUs,finalFrameSamples:41,
  gestures,peakBeatError,movieBytes:bytes,framesBeyond4GiB:beyond4GiB,seekTableAt,
  writes,maxWrite,audioReads,peakBatch:output.peakBatch,peakQueue:output.peakQueue,
  maxResidentMiB:Math.round(process.resourceUsage().maxRSS/1024),
  elapsedMs:Math.round(performance.now()-start)
};
const evidence=new URL('../evidence/',import.meta.url);
mkdirSync(evidence,{recursive:true});
const text=JSON.stringify(report,null,2)+'\n';
writeFileSync(new URL('conductor-cinema-long.json',evidence),text);
console.log(text);
