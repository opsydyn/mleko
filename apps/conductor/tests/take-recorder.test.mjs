import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { runInNewContext } from 'node:vm';
import { createCarbonRecorder } from '../src/carbon-recorder.mjs';

// Exercise the exact inlined processor and host, including transferred
// buffers. The test clock can deliver audio faster than the main port.
function rig(t,{rate=48000,limit,arm=true,ack=true,drop=false}={}){
  const routes=new Set(['main','phones','meter']),automatic=[];
  let Processor,tap,port,registrations=0;
  const context={sampleRate:rate,state:'running',audioWorklet:{
    async addModule(url){
      registrations++;
      const source=await resolveObjectURL(url).text();
      runInNewContext(source,{
        registerProcessor(name,Type){assert.equal(name,'carbon-stereo-recorder');Processor=Type;},
        AudioWorkletProcessor:class{constructor(){this.port=port;}}
      });
    }
  }};
  const source={
    connect(n){routes.add(n);},disconnect(n){assert.ok(routes.delete(n));}
  };
  class MockNode{
    constructor(ctx,name,{processorOptions}){
      assert.equal(ctx,context);
      assert.equal(name,'carbon-stereo-recorder');
      tap=this;
      function message(destination,payload,transfer){
        const data=structuredClone(payload,{transfer});
        queueMicrotask(()=>destination.onmessage?.({data}));
      }
      const p=port={
        postMessage:(data,transfer)=>{
          if(drop&&data.bytes){drop=false;return;}
          message(this.port,data,transfer);
        },close(){}
      };
      this.port={postMessage(data,transfer){
        if(ack||typeof data==='string')message(p,data,transfer);
      },close(){}};
      if(limit)processorOptions.limit=limit;
      this.processor=new Processor({processorOptions});
      if(arm)queueMicrotask(()=>this.processor.process([[new Float32Array(128)]]));
    }
    disconnect(){}
  }
  const factory=Function('AudioWorkletNode','return '+createCarbonRecorder.toString())(MockNode);
  const recorder=factory(context,source,take=>{if(take)automatic.push(take);});
  t.after(()=>{
    recorder.dispose();recorder.dispose();
    assert.deepEqual([...routes],['main','phones','meter']);
  });
  const tick=(l,r=l)=>tap.processor.process([[l,r]]);
  return {recorder,tick,automatic,routes,registrations:()=>registrations};
}
const wait=()=>new Promise(resolve=>setImmediate(resolve));

test('Take encodes little-endian 24-bit stereo, signed full scale, nonfinite input and an incomplete last packet',async t=>{
  const {recorder:r,tick}=rig(t,{rate:44100});
  assert.equal(r.state.limitSeconds,900);
  await r.start();
  const left=Float32Array.of(0,1,-1,2,0.5,-0.5,NaN,1/8388608);
  tick(left,left.map(x=>-x));
  const take=await r.stop();
  const data=new DataView(await take.blob.arrayBuffer());
  assert.equal(take.blob.size,44+(128+8)*6);
  assert.equal(data.getUint32(24,true),44100);
  assert.equal(data.getUint32(28,true),44100*6);
  assert.equal(data.getUint16(34,true),24);
  const samples=c=>Array.from({length:8},(_,j)=>{
    const at=44+6*(128+j)+c*3;
    return data.getUint16(at,true)+(data.getInt8(at+2)<<16);
  });
  assert.deepEqual(samples(0),[0,8388607,-8388608,8388607,4194304,-4194304,0,1]);
  assert.deepEqual(samples(1),[0,-8388608,8388607,-8388608,-4194304,4194304,0,-1]);
  assert.equal(r.state.status,'ready');
  assert.equal(await r.stop(),take);
  assert.ok(r.clear());assert.equal(await r.stop(),null);
});

test('Take settles once on automatic limit, preserving the precise partial packet',async t=>{
  const {recorder:r,tick,automatic}=rig(t,{limit:6501});
  await r.start();
  tick(new Float32Array(8000).fill(.125));
  await wait();
  assert.equal(automatic.length,1);
  assert.equal(r.state.status,'ready');assert.ok(r.state.autoStopped);
  assert.equal(automatic[0].frames,6501);
  assert.equal(automatic[0].blob.size,44+6501*6);
  assert.equal(await r.stop(),automatic[0]);
  assert.equal(automatic.length,1);
});

test('Take rejects a missing packet and fails explicitly under prolonged recorder backpressure',async t=>{
  for(const variant of [{ack:false},{drop:true}]){
    const {recorder:r,tick}=rig(t,variant);
    await r.start();
    const audio=new Float32Array(6016);
    for(let j=0;j<25;j++)tick(audio);
    await wait();
    assert.equal(r.state.status,'error');
    await assert.rejects(r.stop(),variant.drop?/Discontinuous/:/queue full/);
    assert.ok(r.clear());
  }
});

test('Take isolates consecutive starts, cancellation, concurrent stops and disposal',async t=>{
  const {recorder:r,tick,registrations,routes}=rig(t,{rate:96000});
  assert.ok(r.state.limitSeconds>460&&r.state.limitSeconds<470);
  const cancelled=r.start();assert.equal(await r.stop(),null);assert.equal(await cancelled,null);
  for(let j=0;j<3;j++){
    await r.start();
    await assert.rejects(r.start(),/busy/);assert.equal(r.clear(),false);
    tick(new Float32Array(1025+j));
    const [a,b]=await Promise.all([r.stop(),r.stop()]);
    assert.equal(a,b);assert.equal(a.frames,128+1025+j);
    assert.equal(routes.size,3);
  }
  assert.equal(registrations(),1);
  await r.start();const pending=r.stop();r.dispose();
  await assert.rejects(pending,/closed/);
  await assert.rejects(r.start(),/closed/);
});

test('Take cannot be revived by a late processor start after cancellation',async t=>{
  const {recorder:r,routes}=rig(t,{arm:false});
  const pending=r.start();
  await wait();assert.equal(routes.size,4);
  await r.stop();
  assert.equal(await pending,null);
  assert.equal(routes.size,3);assert.equal(r.state.status,'idle');
});
