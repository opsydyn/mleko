// Feed the exact inlined processor in accelerated 128-frame quanta. The
// transfer port and writable OPFS boundary are simulated. The mock file
// verifies each byte as it arrives, storing only distinct periodic slabs.
// No microphone, speaker, downloaded media or large temporary file is used.
import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createDuplexMap,createDuplexReader} from '../src/carbon-duplex.mjs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonRecorder} from '../src/carbon-recorder.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const wasm=read('dist/mleko.wasm');
const engine=await makeEngine(wasm,{events:[],kicks:[]});
const {sync}=engine;
const report={node:process.version,accelerated:true,simulatedStorage:true,
  wasmSHA256:sha(wasm),recorderSHA256:sha(read('src/carbon-recorder.mjs')),runs:[]};

async function run(rate,length){
  const origin=4294967296+123456;
  const large=length*6+36>0xffffffff;
  const header=large?80:44;
  const map=large?createDuplexMap(sync,rate,read('Duplex.mleko').toString()):null;
  let row=0;
  let setFrame,Processor,tap,processPort,frames=0,packets=0,removed=0,closed=false;
  const context={sampleRate:rate,state:'running',audioWorklet:{
    async addModule(url){
      const code=await resolveObjectURL(url).text();
      setFrame=Function('registerProcessor','AudioWorkletProcessor','currentFrame',
        code+'\nreturn value=>{currentFrame=value};')(
        (_,Type)=>Processor=Type,class{constructor(){this.port=processPort;}},origin);
    }
  }};
  const source={connect(){},disconnect(){}};
  const turn=()=>new Promise(resolve=>setImmediate(resolve));
  // The stereo probe repeats after 17 quanta, deliberately offset from
  // transfer boundaries. Include polarity, zero crossings and near-peaks.
  const period=17*128;
  const left=Float32Array.from({length:period},(_,i)=>((i*1773)%8192-4096)/4096);
  const right=Float32Array.from({length:period},(_,i)=>((i*123+351)%4096-2048)/2048);
  const expected=new Map(),parts=[],digest=createHash('sha256');
  function block(at,count){
    const key=(at%period)+':'+count;
    let item=expected.get(key);
    if(!item){
      const pcm=Buffer.alloc(count*6);
      for(let j=0;j<count;j++){
        const i=(at+j)%period;
        pcm.writeIntLE(left[i]*8388608,j*6,3);pcm.writeIntLE(right[i]*8388608,j*6+3,3);
      }
      item={pcm,blob:new Blob([pcm])};
      expected.set(key,item);
    }
    return item;
  }
  const writer={
    async write(bytes){
      assert(!closed);
      const n=bytes.length/6;
      assert(Number.isInteger(n)&&n>0);
      const {pcm,blob}=block(frames,n);
      assert(pcm.equals(bytes),'Incorrect stereo PCM at slab starting at frame '+frames);
      digest.update(bytes);
      parts.push(blob);frames+=n;packets++;
    },
    async close(){closed=true;},
    async abort(){throw Error('Unexpected abort');}
  };
  const storage={
    async getDirectory(){return this;},
    async getDirectoryHandle(){return this;},
    async getFileHandle(){return this;},
    async createWritable(){return {getWriter:()=>writer};},
    async getFile(){assert(closed);return new Blob(parts);},
    async removeEntry(){removed++;}
  };
  function transfer(port,data,buffers){
    const copy=structuredClone(data,{transfer:buffers});
    queueMicrotask(()=>port.onmessage?.({data:copy}));
  }
  class Tap{
    constructor(ctx,name,options){
      tap=this;
      this.port={postMessage:(v,t)=>transfer(processPort,v,t),close(){}};
      processPort={postMessage:(v,t)=>transfer(this.port,v,t),close(){}};
      this.processor=new Processor(options);
      queueMicrotask(()=>send(0));
    }
    disconnect(){}
  }
  function send(at){
    const i=at%period,n=Math.min(length-at,128);
    // Run the same 100 Hz master clock as the live transport and
    // capture a fader event every fifth of a second throughout RF64.
    if(map && row*rate/100<at+n){
      const seconds=(origin+row*rate/100)/rate;
      map.point(seconds,row/50);
      if(row%20===0)map.move(seconds,0,(row/20%127)/127);
      row++;
    }
    setFrame(origin+at);
    assert(tap.processor.process([[left.subarray(i,i+n),right.subarray(i,i+n)]]));
  }
  const factory=Function('AudioWorkletNode','return '+createCarbonRecorder.toString())(Tap);
  const recorder=factory(context,source,()=>{},{storage,clock:sync});
  const started=await recorder.start();
  assert.equal(started.startFrame,origin);
  for(let i=128;i<length;i+=128){
    if(i%(128*256)===0)await turn();
    send(i);
  }
  const take=await recorder.stop();
  assert.equal(take.storage,'opfs');
  assert.equal(take.frames,length);
  assert.equal(frames,length);
  assert.equal(take.startFrame,origin);
  assert.equal(take.endFrame,origin+length);
  assert.equal(take.blob.size,header+length*6);
  assert.equal(take.format,large?'RF64':'RIFF');
  const bytes=new Uint8Array(await take.blob.slice(0,header).arrayBuffer());
  assert.deepEqual(bytes,sync.wavHeader(length,rate));
  for(const sample of [0,rate*900-3,rate*900,length-127]){
    const begin=header+6*sample;
    // Node's native slice offsets are uint32. The sink already
    // compares every byte, including the final slab, before returning.
    if(begin+6*127>0xffffffff)continue;
    const pcm=Buffer.from(await take.blob.slice(begin,begin+6*127).arrayBuffer());
    assert(block(sample,127).pcm.equals(pcm));
  }
  let timing;
  if(map){
    const recorded=map.finish(take),sample=createDuplexReader(engine,recorded,take.frames);
    assert.equal(recorded.moves.length,Math.ceil(row/20)*3);
    let after4GiB=0;
    for(let i=0;i<recorded.moves.length;i+=3){
      const frame=i/3*rate/5;
      assert.equal(recorded.moves[i],frame);
      assert.equal(recorded.moves[i+2],(i/3%127)/127);
      if(header+frame*6>0xffffffff)after4GiB++;
      if(i%300===0 || i>=recorded.moves.length-6 || i%123===0){
        const {beat,values}=sample(frame);
        assert.equal(beat,(i/3*20)/50);
        assert.equal(values['mix.position'],recorded.moves[i+2]);
      }
    }
    assert(after4GiB>0);
    timing={anchors:recorded.anchors.length/3,exactMoves:recorded.moves.length/3,after4GiB};
  }
  recorder.clear();
  assert.equal(removed,1);
  recorder.dispose();
  return {sampleRate:rate,frames,seconds:take.seconds,startFrame:origin,endFrame:take.endFrame,
    packets,format:take.format,timing,bytes:take.blob.size,checkedStereoSamples:frames*2,pcmSHA256:digest.digest('hex')};
}

for(const rate of [44100,48000,96000]){
  const result=await run(rate,rate*960+37);
  report.runs.push(result);
  console.log(result);
}
report.multiHour=await run(48000,15000*48000+41);
console.log(report.multiHour);
const firstLarge=Math.floor((0xffffffff-36)/6)+1;
const before=sync.wavHeader(firstLarge-1,48000),after=sync.wavHeader(firstLarge,48000);
assert.equal(before.length,44);
assert.equal(after.length,80);
const view=new DataView(after.buffer,after.byteOffset,after.byteLength);
assert.equal(view.getBigUint64(20,true),BigInt(firstLarge*6+72));
assert.equal(view.getBigUint64(28,true),BigInt(firstLarge*6));
assert.equal(view.getBigUint64(36,true),BigInt(firstLarge));
report.headerBoundary={firstRF64FrameCount:firstLarge,headerBytes:after.length};
mkdirSync(new URL('../evidence/',import.meta.url),{recursive:true});
writeFileSync(new URL('../evidence/conductor-duplex-stream.json',import.meta.url),
  JSON.stringify(report,null,2)+'\n');
