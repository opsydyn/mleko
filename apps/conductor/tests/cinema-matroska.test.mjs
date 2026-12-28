import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonMatroska} from '../src/carbon-matroska.mjs';

const wasm=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const {sync}=await makeEngine(wasm,{events:[],kicks:[]});
const score='score "Cinéma ∆" { # 🎬\n}\n';
const codec='vp9';

// Independent EBML reader. Check byte boundaries, including the offsets
// unknown before the first frame and those carried in five or more bytes.
const read=(b,start=0,end=b.length)=>{
  let value=0;
  for(let i=start;i<end;i++)value=value*256+b[i];
  return value;
};
function element(bytes,offset=0){
  const width=n=>Math.clz32(n)-23;
  const idEnd=offset+width(bytes[offset]),id=read(bytes,offset,idEnd);
  const n=width(bytes[idEnd]),start=idEnd+n;
  const size=(bytes[idEnd]%(2**(8-n)))*256**(n-1)+read(bytes,idEnd+1,start);
  const end=start+size;
  return {id,offset,start,end,payload:bytes.subarray(start,end)};
}
function all(bytes){
  const rows=[];
  for(let i=0;i<bytes.length;){
    const field=element(bytes,i);
    assert(field.end>i&&field.end<=bytes.length,'incorrect element size');
    rows.push(field);
    i=field.end;
  }
  return rows;
}
const child=(bytes,id)=>all(bytes).find(x=>x.id===id).payload;
const tag=(bytes,id)=>read(child(bytes,id));
function directory(bytes){
  return new Map(all(element(bytes).payload).map(({payload})=>[tag(payload,0x53ab),tag(payload,0x53ac)]));
}
function cues(data){
  return all(data).map(({payload})=>{
    const row=child(payload,0xb7);
    assert.equal(tag(row,0xf7),1);
    return {time:tag(payload,0xb3),position:tag(row,0xf1)};
  });
}

if(process.env.CINEMA_LONG_MUX==='1')test('4h10 virtual file crosses 32-bit byte and timestamp boundaries',async t=>{
  const sampleRate=48000,frames=sampleRate*15000+41,clock=sync.video(frames,sampleRate);
  const keyframes=[],tail=[];
  let clusters=0,header,bytes=0,writes=0,maximum=0;
  const write=async b=>{
    if(!header)header=b;
    if(writes>=2&&tail.length===0&&element(b).id===0x1c53bb6b)tail.push(b);
    else if(tail.length)tail.push(b);
    else if(writes>=2){
      // Check every keyframe byte position against the actual write stream.
      for(let p=0;p<b.length;){
        const {start,end}=element(b,p);
        if(clusters++%120===0){
          // Timestamp is the first element in the cluster.
          const time=read(element(b,start).payload);
          keyframes.push({time,position:bytes+p-element(header,element(header).end).start});
        }
        p=end;
      }
    }
    bytes+=b.length;writes++;maximum=Math.max(maximum,b.length);
  };
  const mux=await createCarbonMatroska({clock,codec,frames,sampleRate,score,write,patch:(i,b)=>header.set(b,i)});
  const pcm=new Uint8Array(4800),encoded=Uint8Array.of(0,0,0,0,0);
  for(let i=0;i<clock.count;i++)
    await mux.add(i,i%120===0,encoded,i===clock.count-1?pcm.subarray(0,246):pcm);
  await mux.finish();
  const segment=element(header,element(header).end),table=Buffer.concat(tail);
  assert.equal(segment.end,bytes);
  assert.equal(directory(segment.payload).get(0x1c53bb6b),bytes-table.length-segment.start);
  const points=cues(element(table).payload);
  assert.equal(points.length,Math.ceil(clock.count/120));
  assert.deepEqual(points,keyframes);
  assert(points.at(-1).position>2**32&&points.at(-1).time>2**32);
  t.diagnostic(JSON.stringify({bytes,frames,videoFrames:clock.count,writes,maximum,cues:points.length,last:points.at(-1)}));
});

for(const sampleRate of [44100,48000,11025,380001]){
  test('Matroska video, stereo, score and keyframe index at '+sampleRate+' Hz',async()=>{
    const frames=sampleRate+13,clock=sync.video(frames,sampleRate),parts=[],expected=[];
    const mux=await createCarbonMatroska({clock,frames,sampleRate,score,codec,
      write:b=>parts.push(Buffer.from(b)),patch:(i,b)=>parts[0].set(b,i)});
    for(let i=0;i<clock.count;i++){
      const current=clock.at(i);
      const stop=i+1===clock.count?frames:clock.at(i+1).sample;
      const pcm=Uint8Array.from({length:(stop-current.sample)*6},(_,k)=>i+k);
      const video=Uint8Array.of(i,255-i);
      const key=i%15===0;
      expected.push({current,pcm:pcm.slice(),video:video.slice(),key});
      await mux.add(i,key,video,pcm);
      // The caller is free to reuse PCM and encoded views after add.
      pcm.fill(0);video.fill(0);
    }
    await mux.finish();
    assert(parts.length<clock.count/3);
    const file=new Uint8Array(Buffer.concat(parts)),[meta,segment]=all(file);
    assert.equal(meta.id,0x1a45dfa3);
    assert.equal(segment.id,0x18538067);
    const data=segment.payload,offsets=directory(data),fields=all(data);
    for(const id of [0x1549a966,0x1654ae6b,0x1941a469,0x1c53bb6b])
      assert.equal(element(data,offsets.get(id)).id,id);
    const info=child(data,0x1549a966);
    assert.equal(tag(info,0x2ad7b1),1000);
    assert.equal(Buffer.from(child(info,0x4489)).readDoubleBE(),Math.round(frames/sampleRate*1e6));
    const source=child(child(data,0x1941a469),0x61a7);
    assert.equal(Buffer.from(child(source,0x466e)).toString(),'Cinema.mleko');
    assert.equal(Buffer.from(child(source,0x465c)).toString(),score);
    const [video,audio]=all(child(data,0x1654ae6b));
    assert.equal(Buffer.from(child(video.payload,0x86)).toString(),'V_VP9');
    assert.equal(tag(child(video.payload,0xe0),0xb0),1920);
    assert.equal(tag(child(video.payload,0xe0),0xba),1080);
    assert.equal(Buffer.from(child(audio.payload,0x86)).toString(),'A_PCM/INT/LIT');
    assert.equal(tag(child(audio.payload,0xe1),0x6264),24);
    assert.equal(tag(child(audio.payload,0xe1),0x9f),2);
    assert.equal(Buffer.from(child(child(audio.payload,0xe1),0xb5)).readDoubleBE(),sampleRate);
    const clusters=fields.filter(f=>f.id===0x1f43b675),keys=[];
    assert.equal(clusters.length,clock.count);
    for(const [i,{current,video,pcm,key}] of expected.entries()){
      const {offset,payload}=clusters[i],time=tag(payload,0xe7);
      const group=child(payload,0xa0),frame=child(group,0xa1),stereo=child(payload,0xa3);
      assert.equal(frame[0],0x81);
      assert.equal(stereo[0],0x82);
      assert.equal(time+read(frame,1,3),current.us);
      assert.equal(time+read(stereo,1,3),Math.round(current.sample/sampleRate*1e6));
      assert.equal(tag(group,0x9b),current.duration);
      assert.deepEqual(frame.subarray(4),video);
      assert.deepEqual(stereo.subarray(4),pcm);
      assert.equal(all(group).some(f=>f.id===0xfb),!key);
      if(key)keys.push({time:current.us,position:offset});
      else assert.equal(tag(group,0xfb)-65536,clock.at(i-1).us-current.us);
    }
    assert.deepEqual(cues(child(data,0x1c53bb6b)),keys);
  });
}

test('Single-tick tail on an append-only sink with VP8',async()=>{
  // A one-sixtieth of a sample remainder can be shorter than a µs.
  const frames=6000,sampleRate=359999,clock=sync.video(frames,sampleRate);
  const parts=[];
  const mux=await createCarbonMatroska({clock,frames,sampleRate,score,codec:'vp8',write:b=>parts.push(b)});
  await mux.add(0,true,Uint8Array.of(1),new Uint8Array(6*(frames-1)));
  await mux.add(1,false,Uint8Array.of(2),new Uint8Array(6));
  await mux.finish();
  const file=Buffer.concat(parts),data=element(file,element(file).end).payload;
  const [track]=all(child(data,0x1654ae6b));
  assert.equal(Buffer.from(child(track.payload,0x86)).toString(),'V_VP8');
  const clusters=all(data).filter(f=>f.id===0x1f43b675);
  assert.equal(tag(child(clusters[1].payload,0xa0),0x9b),1);
  assert.equal(cues(child(data,0x1c53bb6b)).length,1);
});

test('Out-of-order video, early finish, inaccurate stereo, and duplicate finish fail',async()=>{
  const frames=800,sampleRate=48000,clock=sync.video(frames,sampleRate);
  const options={codec,clock,score,frames,sampleRate,write(){}};
  const mux=await createCarbonMatroska(options);
  const packet=Uint8Array.of(0),pcm=new Uint8Array(frames*6);
  await assert.rejects(createCarbonMatroska({...options,codec:'unknown'}),/codec/);
  await assert.rejects(createCarbonMatroska({...options,sampleRate:0}),/stereo/);
  await assert.rejects(mux.finish(),/incomplete/);
  await assert.rejects(mux.add(1,true,packet,pcm),/unexpected/);
  await assert.rejects(mux.add(0,false,packet,pcm),/keyframe/);
  await assert.rejects(mux.add(0,true,packet,pcm.subarray(6)),/length/);
  await mux.add(0,true,packet,pcm);
  await mux.finish();
  await assert.rejects(mux.finish(),/closed/);
  await assert.rejects(mux.add(1,true,packet,pcm),/unexpected/);
});
