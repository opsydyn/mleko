import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const {carbon,sync}=engine,session=createCarbonSession(carbon.check,null);
const source=read('Longplay.mleko').toString();
const recorded='\ufeff'+read('Trace.mleko').toString().replaceAll('\n','\r\n')+'# 🎛\r\n';
const MiB=1024*1024,lastRiff=Math.floor((0xffffffff-36)/6);
const block=new Blob([new Uint8Array(MiB)]);
// The Blob references the same block for each full MiB. Even the RF64
// header probes allocate only small buffers and perform no file I/O.
function wave(frames,rate=48000,header=sync.wavHeader(frames,rate)){
  const bytes=6*frames;
  return new Blob([header,...Array(Math.floor(bytes/MiB)).fill(block),block.slice(0,bytes%MiB)],
    {type:'audio/wav'});
}
function linked(){
  const anchors=Float64Array.of(0,0,0,128,3.456789012345,0,400,0,1,599,1,0,600,1,0);
  const moves=Float64Array.of(8,2,.2,8,2,.18,8,20,1,599,0,1/127);
  return {source,manual:-1,volume:.7,reduced:false,take:wave(600),
    sync:{source:recorded,anchors,moves},
    decks:['A','B'].map(name=>({name,file:new File([name],name+'.flac',{type:'audio/flac'}),
      loop:false,time:0,speed:1,tune:0}))};
}
async function inspect(blob){
  const prefix=Buffer.from(await blob.slice(0,20).arrayBuffer());
  const end=20+prefix.readUInt32LE(12);
  return {prefix,version:prefix.readUInt32LE(8),meta:JSON.parse(await blob.slice(20,end).text()),end};
}
async function patch(blob,edit){
  const {prefix,meta,end}=await inspect(blob);
  const body=Buffer.from(await blob.slice(end).arrayBuffer());
  edit(meta,body);
  const header=Buffer.from(JSON.stringify(meta));
  prefix.writeUInt32LE(header.length,12);
  prefix.writeUInt32LE(crc32(header),16);
  return new Blob([prefix,header,body]);
}

test('v3 restores an independent recorded plan, chronological controls and jumps with exact source bytes',async()=>{
  const input=linked(),blob=await session.pack(input),{version,meta,end}=await inspect(blob);
  assert.equal(version,3);
  assert.equal(meta.sync.frames,600);
  assert.equal(meta.sync.sampleRate,48000);
  assert.equal(meta.sync.source.size,Buffer.byteLength(recorded));
  const start=end+meta.source.size+meta.sync.source.size;
  const table=Buffer.from(await blob.slice(start,start+meta.sync.anchors.size).arrayBuffer());
  assert.equal(table.readDoubleLE(32),input.sync.anchors[4]);
  const active=engine.compile(source);
  const {data,plan,syncPlan}=await session.stage(blob);
  assert.equal(engine.carbon.current,active);
  assert.equal(data.source,input.source);
  assert.deepEqual(data.sync,input.sync);
  assert.equal(plan.title,'Longplay');
  assert.equal(syncPlan.title,'Trace');
  const lookup=sync.timeline(data.sync.anchors,data.takeInfo.frames);
  assert.equal(lookup(128),input.sync.anchors[4]);
  assert.equal(lookup(399),input.sync.anchors[4]);
  assert.equal(lookup(400),0);
  assert.equal(lookup(600),1);
  assert.equal(await data.decks[1].file.text(),'B');
  assert.deepEqual(new Uint8Array(await (await session.pack(data)).arrayBuffer()),
    new Uint8Array(await blob.arrayBuffer()));
});

test('Clock-only takes share an identical score and keep absent or empty moves distinct',async()=>{
  for(const moves of [undefined,new Float64Array(0)]){
    const data=linked();
    data.sync.source=data.source;
    if(moves===undefined)delete data.sync.moves;
    else data.sync.moves=moves;
    const blob=await session.pack(data);
    assert.equal((await inspect(blob)).meta.sync.source,null);
    const out=await session.stage(blob);
    assert.deepEqual(out.data.sync,data.sync);
    assert.equal(out.plan,out.syncPlan);
  }
  const compact=await session.pack({...linked(),source:recorded,sync:null});
  const large=await session.pack({...linked(),sync:null});
  assert.equal((await inspect(compact)).version,1);
  assert.equal((await inspect(large)).version,2);
  assert.equal((await session.unpack(compact)).sync,undefined);
  assert.equal((await session.unpack(large)).sync,undefined);
});

test('v3 preserves binary64 triples exactly across many checksum slices, including simultaneous movements',async()=>{
  const rows=92003,data=linked();
  const anchors=new Float64Array(3*rows),moves=new Float64Array(3*rows);
  for(let i=0;i<rows;i++){
    anchors.set([i,i/113,i%17===0?1:0],3*i);
    moves.set([Math.floor(i/2),i%21,i===13?Number.MIN_VALUE:(i%9991)/9991],3*i);
  }
  data.sync.anchors=anchors;
  data.sync.moves=moves;
  data.take=wave(rows);
  const blob=await session.pack(data);
  const out=await session.unpack(blob);
  assert.deepEqual(out.sync,data.sync);
  assert.equal(out.takeInfo.frames,rows);
});

test('A damaged recorded score, anchor, movement or mismatched format fails before publication',async()=>{
  const before=engine.compile(source);
  const blob=await session.pack(linked()),{end,meta}=await inspect(blob);
  const score=end+meta.source.size,clock=score+meta.sync.source.size,moves=clock+meta.sync.anchors.size;
  for(const [offset,reason] of [[score,/score/],[clock,/clock/],[moves,/movement/],[blob.size-1,/audio/]]){
    const damaged=new Blob([blob.slice(0,offset),'!',blob.slice(offset+1)]);
    await assert.rejects(session.stage(damaged),reason);
  }
  // An attacker can recalculate CRCs. Schema validation must also reject the
  // new rate, invalid table lengths, decreasing frames or an illegal lane.
  for(const edit of [
    m=>m.sync.frames=599,
    m=>m.sync.sampleRate=44100,
    m=>m.sync.anchors.size+=1,
    m=>m.sync.moves.size=-4,
    m=>m.sync.moves.size=2**53,
    m=>m.take=null,
    (m,b)=>{
      const start=clock-end;
      b.writeDoubleLE(0,start+24);
      m.sync.anchors.crc=crc32(b.subarray(start,start+m.sync.anchors.size));
    },
    (m,b)=>{
      const start=moves-end;
      b.writeDoubleLE(21,start+8);
      m.sync.moves.crc=crc32(b.subarray(start,start+m.sync.moves.size));
    }
  ])await assert.rejects(session.stage(await patch(blob,edit)));
  const unchecked=createCarbonSession(()=>({ok:true,kind:'carbon'}),null);
  const bad=linked();
  bad.sync.source=bad.sync.source.replace('0.86, smooth','1.86, smooth');
  await assert.rejects(session.stage(await unchecked.pack(bad)),/gesture/i);
  assert.equal(engine.carbon.current,before);
});

test('Writer rejects invalid sample positions, beat ranges, steps, sources and malformed moves',async()=>{
  const input=linked();
  for(const rows of [[],[1,2,0],[0,2,0,5],[0,2,0,.5,2,0],[0,2,0,0,1,0],[0,0,0,601,1,0],
    [0,2,2],[0,1000001,0],[0,NaN,0],[0,-1,0]])
    await assert.rejects(session.pack({...input,sync:{...input.sync,anchors:new Float64Array(rows)}}),/clock/);
  for(const rows of [[-1,2,0],[600,2,0],[1,2.25,0],[1,21,0],[2,1,1,1,0,0],[0,2,1.1],
    [0,2,-1],[0,2,NaN],[0,2,0,.5,2,0]])
    await assert.rejects(session.pack({...input,sync:{...input.sync,moves:new Float64Array(rows)}}),/movement/);
  await assert.rejects(session.pack({...input,take:null}),/clock/);
  await assert.rejects(session.pack({...input,sync:{...input.sync,source:'\udfff'}}),/Unicode/);
});

test('Full-length 24-bit takes accept the last RIFF count and require all RF64 length fields',async()=>{
  for(const [frames,rate] of [[1,8000],[48000*901,48000],[48000*7200,48000],[lastRiff,384000],
    [lastRiff+1,96000],[2**32+103,44100]]){
    const info=await session.wavInfo(wave(frames,rate));
    assert.deepEqual(info,{frames,seconds:frames/rate,sampleRate:rate,format:frames>lastRiff?'RF64':'RIFF'});
  }
  const frames=lastRiff+111;
  for(const offset of [0,4,8,12,16,20,24,28,32,36,40,44,48,52,56,58,60,64,68,70,72,76]){
    const header=sync.wavHeader(frames,48000);
    header[offset]^=1;
    await assert.rejects(session.wavInfo(wave(frames,48000,header)),/PCM/);
  }
  const take=wave(frames);
  await assert.rejects(session.wavInfo(wave(frames-1,48000,sync.wavHeader(frames,48000))),/PCM/);
  await assert.rejects(session.wavInfo(new Blob([take,'!'])),/PCM/);
});
