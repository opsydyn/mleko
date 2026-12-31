// Optional full RF64 session stress check. Reuse an immutable 1 MiB block
// to avoid a multi-gigabyte fixture. The codec still reads every PCM byte
// during export and recall. Never download or write the audio to disk.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const session=createCarbonSession(engine.carbon.check,null);
const rate=48000,frames=4*3600*rate+600*rate+41;
const header=engine.sync.wavHeader(frames,rate);
const block=new Blob([new Uint8Array(1024*1024)]);
const sentinel=Uint8Array.of(0x01,0x55,0x22,0xfe,0xaa,0xdd);
const n=6*frames-sentinel.length;
const take=new Blob([header,...Array(Math.floor(n/block.size)).fill(block),block.slice(0,n%block.size),sentinel],
  {type:'audio/wav'});
assert(take.size>2**32);
const source=read('Longplay.mleko').toString();
const anchors=Float64Array.of(0,0,0,frames-1,29999.123456789,0,frames,30000,0);
const moves=Float64Array.of(128,0,.2,frames-1,18,17/127);
const input={source,take,manual:-1,volume:.72,reduced:false,
  sync:{source:read('Trace.mleko').toString(),anchors,moves},
  decks:['A','B'].map(name=>({name,file:null,loop:false,time:0,speed:1,tune:0}))};
const start=performance.now();
const blob=await session.pack(input);
const writeMs=Math.round(performance.now()-start);
const {data,plan,syncPlan}=await session.stage(blob);
const readMs=Math.round(performance.now()-start)-writeMs;
assert.equal(plan.title,'Longplay');
assert.equal(syncPlan.title,'Trace');
assert.deepEqual(data.sync,input.sync);
assert.equal(data.takeInfo.format,'RF64');
assert.equal(data.takeInfo.frames,frames);
assert.equal(data.take.size,take.size);
assert.deepEqual(new Uint8Array(await data.take.slice(0,80).arrayBuffer()),header);
let tail;
for await(const bytes of data.take.stream())tail=bytes.slice(-6);
assert.deepEqual(tail,sentinel);
assert.equal(engine.sync.timeline(data.sync.anchors,frames)(frames-1),anchors[4]);
console.log(JSON.stringify({version:3,rf64:true,frames,rate,seconds:frames/rate,audioBytes:take.size,
  sessionBytes:blob.size,sourceIdentical:data.source===source,retainedClock:true,writeMs,readMs,
  maxResidentMiB:Math.round(process.resourceUsage().maxRSS/1024)},null,2));
