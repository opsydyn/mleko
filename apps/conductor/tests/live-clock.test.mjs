import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const {wasm,sync}=await makeEngine(binary,{events:[],kicks:[]});

function interval(rate,index){
  const i=BigInt(index),stamp=j=>(j*1000000n+30n)/60n;
  return {sample:Number(i*BigInt(rate)/60n),us:Number(stamp(i)),duration:Number(stamp(i+1n)-stamp(i))};
}

test('The live gate waits for the full sample span before publishing each picture',()=>{
  for(const rate of [8000,11025,22050,32000,44100,44101,48000,88200,96000,176400,192000,383999,384000]){
    const clock=sync.live(rate);
    assert.equal(clock.ready(0),0);
    assert.equal(clock.ready(0,true),0);
    for(let i=0;i<120;i++){
      const n=Math.ceil((i+1)*rate/60);
      assert.equal(clock.ready(n-1),i);
      assert.equal(clock.ready(n),i+1);
      assert.deepEqual(clock.at(i),interval(rate,i));
      for(const size of [n-1,n,n+1]){
        const final=sync.video(size,rate);
        const available=clock.ready(size);
        assert.equal(clock.ready(size,true),final.count);
        assert(final.count===available||final.count===available+1);
        if(available)assert.deepEqual(clock.at(available-1),final.at(available-1));
        if(available<final.count){
          const last=final.at(available);
          assert.equal(last.sample,clock.at(available).sample);
          assert.equal(last.us,clock.at(available).us);
          assert.equal(last.us+last.duration,Math.round(size*1e6/rate));
          assert(last.sample<size);
        }
      }
    }
  }
});

test('Mixed packet sizes and a partial STOP retain every timestamp and sample through four hours ten minutes',()=>{
  const rate=48000,total=720000041;
  const live=sync.live(rate),film=sync.video(total,rate);
  let received=0,frame=0,sample=0,end=0,packets=0;
  while(received<total){
    const amount=Math.min(total-received,1+packets*127%12163);
    assert(sync.packet(received,amount,received+amount));
    assert(!sync.packet(received,amount,received+amount+1));
    received+=amount;
    packets++;
    const ready=live.ready(received);
    assert(ready>=frame);
    while(frame<ready){
      const row=live.at(frame);
      assert.equal(row.sample,sample);
      assert.equal(row.us,end);
      end+=row.duration;
      sample=live.at(++frame).sample;
      assert(sample<=received);
    }
  }
  assert.equal(frame,900000);
  assert.equal(end,15000000000);
  assert.equal(live.ready(received,true),film.count);
  const last=film.at(frame);
  assert.equal(last.sample,sample);
  assert.equal(last.us,end);
  assert.equal(last.duration,854);
  assert.equal(received-sample,41);
});

test('At high offsets live time uses exact integer products before taking a quotient',()=>{
  for(const rate of [8000,32000,44101,48000,192000,384000]){
    const clock=sync.live(rate);
    const maximum=BigInt(Number.MAX_SAFE_INTEGER)*BigInt(rate)/1000000n;
    const n=maximum>1501199875790151n?1501199875790151n:maximum;
    const count=n*60n/BigInt(rate);
    assert.equal(clock.ready(Number(n)),Number(count));
    assert.equal(clock.ready(Number(n),true),sync.video(Number(n),rate).count);
    for(const i of [2**32-1,2**32,2**32+1,Number(count-1n),0]){
      const row=clock.at(i);
      assert.deepEqual(row,interval(rate,i));
      // Reading another clock must never mutate a previously returned row.
      clock.at(12);
      assert.deepEqual(row,interval(rate,i));
    }
  }
});

test('Live validation distinguishes zero progress from malformed counts, flags and offsets',()=>{
  for(const rate of [7999,38000.5,384001,NaN,Infinity,'44100'])
    assert.throws(()=>sync.live(rate),RangeError);
  const clock=sync.live(48000);
  for(const value of [NaN,Infinity,-1,1.5,Number.MAX_SAFE_INTEGER,2**53,'800',null]){
    assert.throws(()=>clock.ready(value),RangeError);
    assert.throws(()=>clock.at(value),RangeError);
  }
  for(const bad of [null,1,0,'true',{}])
    assert.throws(()=>clock.ready(800,bad),RangeError);
  for(const bad of [-1,.5,NaN,Infinity,2])
    assert.equal(wasm.mleko_sync_ready(800,48000,bad),-1);
  const ptr=wasm.blood_alloc(24,16);
  const row=new Float64Array(wasm.memory.buffer,ptr,3);
  row.fill(-1);
  assert.equal(wasm.mleko_sync_live_frame(48000,0,ptr,2),0);
  for(const bad of [-1,.5,NaN,Infinity,2**53])
    assert.equal(wasm.mleko_sync_live_frame(48000,bad,ptr,3),0);
  assert.deepEqual([...row],[-1,-1,-1]);
});
