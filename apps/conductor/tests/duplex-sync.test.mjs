import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const wasmFile=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const engine=await makeEngine(wasmFile,{events:[],kicks:[]});
const {wasm,sync}=engine;

test('Duplex native clock maps absolute device timestamps without packet duration drift',()=>{
  const base=2**32+32768;
  for(const rate of [8000,44100,48000,88200,96000,192000,384000]){
    for(const frame of [-128,-1,0,1,128,441,490,2**32+49,rate*24*3600+37])
      assert.equal(sync.offset(base,rate,(base+frame)/rate),frame);
    let total=0;
    for(let i=1;i<=20000;i++){
      const n=(i*1171)%1024+1;
      assert(sync.packet(total,n,total+n));
      total+=n;
      assert.equal(sync.offset(base,rate,(base+total)/rate),total);
    }
  }
  assert(sync.packet(base,1,base+1));
  assert(!sync.packet(base,1,base));
  assert(!sync.packet(base,1,base+2));
  assert(!sync.packet(base,0,base));
  assert(!sync.packet(base,1.5,base+1.5));
  assert(!sync.packet(-1,1,0));
  assert(!sync.packet(Infinity,1,Infinity));
  assert(!sync.packet(2**53,1,2**53));
  for(const args of [[-1,44100,0],[1.5,44100,0],[0,7999,1],[0,384001,1],[0,44100.5,1],
                     [0,44100,-1],[0,48000,NaN],[0,48000,Infinity],[0,48000,2**53]])
    assert.throws(()=>sync.offset(...args),RangeError);
});

test('Blood supplies valid RIFF and RF64 lengths and offsets, including large integer sample counts',()=>{
  const boundary=Math.floor((0xffffffff-36)/6);
  for(const frames of [0,1,44100*900+1,96000*3600,boundary,boundary+1,2**32+1,2**36+123,1501199875790151]){
    const rate=frames%2===0?44100:48000;
    const h=sync.wavHeader(frames,rate),large=frames>boundary;
    const bytes=Buffer.from(h);
    const fmt=large?48:12;
    assert.equal(h.length,large?80:44);
    assert.equal(bytes.toString('ascii',0,4),large?'RF64':'RIFF');
    assert.equal(bytes.readUInt32LE(4),large?0xffffffff:36+frames*6);
    assert.equal(bytes.toString('ascii',8,12),'WAVE');
    if(large){
      assert.equal(bytes.toString('ascii',12,16),'ds64');
      assert.equal(bytes.readUInt32LE(16),28);
      assert.equal(bytes.readBigUInt64LE(20),BigInt(frames)*6n+72n);
      assert.equal(bytes.readBigUInt64LE(28),BigInt(frames)*6n);
      assert.equal(bytes.readBigUInt64LE(36),BigInt(frames));
      assert.equal(bytes.readUInt32LE(44),0);
    }
    assert.equal(bytes.toString('ascii',fmt,fmt+4),'fmt ');
    assert.equal(bytes.readUInt32LE(fmt+4),16);
    assert.equal(bytes.readUInt16LE(fmt+8),1);
    assert.equal(bytes.readUInt16LE(fmt+10),2);
    assert.equal(bytes.readUInt32LE(fmt+12),rate);
    assert.equal(bytes.readUInt32LE(fmt+16),rate*6);
    assert.equal(bytes.readUInt16LE(fmt+20),6);
    assert.equal(bytes.readUInt16LE(fmt+22),24);
    assert.equal(bytes.toString('ascii',fmt+24,fmt+28),'data');
    assert.equal(bytes.readUInt32LE(fmt+28),large?0xffffffff:frames*6);
    sync.wavHeader(frames+1>1501199875790151?0:frames+1,32000);
    assert.deepEqual(Buffer.from(h),bytes);
  }
  for(const frames of [-100,1.25,NaN,Infinity,1501199875790152])
    assert.throws(()=>sync.wavHeader(frames,48000),RangeError);
  const ptr=wasm.blood_alloc(80,16);
  try{
    const out=new Uint8Array(wasm.memory.buffer,ptr,80);
    out.fill(0x99);
    assert.equal(wasm.mleko_sync_wav(2**32,48000,ptr,79),0);
    assert.equal(wasm.mleko_sync_wav(40000,48000,ptr,43),0);
    assert(out.every(x=>x===0x99));
  }finally{wasm.blood_free(ptr,80);}
});

test('Master take clock preserves jumps, seek direction and zero-length gestures on repeated beats',()=>{
  const start=2**32+987,rows=Float64Array.of(0,0,1,20,1,0,21,0,1,200,0,0,start,4,0,start+1,5,0,start+2,1,1);
  const at=sync.timeline(rows,start+2048);
  rows.fill(NaN);
  assert.equal(at(-1),0);
  assert.equal(at(10),.5);
  assert.equal(at(20.999),1);
  assert.equal(at(21),0);
  assert.equal(at(180),0);
  assert.equal(at(start),4);
  assert.equal(at(start+.25),4.25);
  assert.equal(at(start+1.999),5);
  assert.equal(at(start+2),1);
  assert.equal(at(start+4000),1);
  assert.equal(at(start+1),5);
  assert.equal(at(20),1);
  assert.throws(()=>at(NaN),RangeError);
  assert.throws(()=>at(-Infinity),RangeError);
  const single=sync.timeline(Float64Array.of(0,.95,0),8000);
  assert.equal(single(7999),.95);
});

test('Clock import validates span, step flags and strict ordering, including boundaries between pages',()=>{
  for(const rows of [[],[0],[1,1,0],[0,0.5,1.5],[0,1,2],[0,1,-1],[0,NaN,0],[0,1000001,0],
        [0,-1,1],[0,1,0,0,2,1],[0,1,0,44101,2,0],[0,1,0,2.1,3,1],[0,1,0,2,3,1,1,4,0]])
    assert.throws(()=>sync.timeline(Float64Array.from(rows),44100),RangeError);
  const rows=new Float64Array(1025*3);
  for(let i=0;i<1025;i++)rows[3*i]=i;
  rows[3*512]=511;
  assert.throws(()=>sync.timeline(rows,1024),RangeError);
  rows[3*512]=512;
  rows[3*1024]=1023;
  assert.throws(()=>sync.timeline(rows,1024),RangeError);
  rows[3*1024]=1024;
  assert.equal(sync.timeline(rows,1024)(1024),0);
  for(const total of [0,1.5,NaN,Infinity,2**53])assert.throws(()=>sync.timeline(rows,total),RangeError);
});

test('A two-hour timeline supports random and reverse seeks with no proportional WASM memory growth',()=>{
  const count=2*60*60*100+1,rate=48000,step=rate/100;
  const rows=new Float64Array(count*3);
  for(let i=0;i<count;i++){
    rows[3*i]=i*step;
    rows[3*i+1]=(i%130003)/50;
    rows[3*i+2]=Number(i%130003===0);
  }
  const memory=wasm.memory.buffer.byteLength;
  const at=sync.timeline(rows,(count-1)*step);
  for(let j=0;j<100000;j++){
    const i=(j*32237)%(count-1);
    const expected=rows[i*3+1];
    assert.equal(at(i*step),expected);
    const next=rows[i*3+5]===1?expected:rows[i*3+4];
    assert.equal(at(i*step+120),expected+(next-expected)*.25);
  }
  assert.equal(wasm.memory.buffer.byteLength,memory);
});

test('Repeated preview switches and WASM growth never mix active clocks or their page endpoints',()=>{
  const n=2049;
  const timelines=Array.from({length:44},(_,lane)=>{
    const rows=new Float64Array(3*n);
    for(let i=0;i<n;i++){
      rows[3*i]=i*2;
      rows[3*i+1]=lane+i/4096;
    }
    return sync.timeline(rows,2*n);
  });
  const sequence=[1023,1024,1025,2047,2048,2049,4095,4096,0,1];
  for(let j=0;j<4;j++){
    if(j===2)wasm.memory.grow(1);
    for(const t of sequence)for(const [i,at] of timelines.entries())assert.equal(at(t),i+t/8192);
  }
});
