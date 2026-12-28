import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { runInNewContext } from 'node:vm';
import { createCarbonRecorder } from '../src/carbon-recorder.mjs';

// Exercise the exact inlined processor and host, including transferred
// buffers. The test clock can deliver audio faster than the main port.
function rig(t,{rate=48000,origin=0,arm=true,ack=true,drop=false,options={}}={}){
  const routes=new Set(['main','phones','meter']),automatic=[];
  let Processor,tap,port,registrations=0,frame=origin;
  const context={sampleRate:rate,state:'running',audioWorklet:{
    async addModule(url){
      registrations++;
      const source=await resolveObjectURL(url).text();
      runInNewContext(source,{
        get currentFrame(){return frame;},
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
      this.processor=new Processor({processorOptions});
      if(arm)queueMicrotask(()=>tick(new Float32Array(128)));
    }
    disconnect(){}
  }
  const factory=Function('AudioWorkletNode','return '+createCarbonRecorder.toString())(MockNode);
  const recorder=factory(context,source,take=>{if(take)automatic.push(take);},options);
  t.after(()=>{
    recorder.dispose();recorder.dispose();
    assert.deepEqual([...routes],['main','phones','meter']);
  });
  const tick=(l,r=l)=>{const running=tap.processor.process([[l,r]]);frame+=l.length;return running;};
  return {recorder,tick,automatic,routes,skip:n=>frame+=n,registrations:()=>registrations};
}
const wait=()=>new Promise(resolve=>setImmediate(resolve));

test('Take encodes little-endian 24-bit stereo, signed full scale, nonfinite input and an incomplete last packet',async t=>{
  const {recorder:r,tick}=rig(t,{rate:44100});
  assert.equal(r.state.limitSeconds,null);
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

test('A partial final slab preserves exact frame origin, length and exclusive end without an automatic stop',async t=>{
  const origin=4294967296+827;
  const {recorder:r,tick,automatic}=rig(t,{origin});
  const started=await r.start();
  assert.equal(started.startFrame,origin);
  tick(new Float32Array(8000).fill(.125));
  const take=await r.stop();
  assert.equal(automatic.length,0);
  assert.equal(r.state.status,'ready');assert.equal(r.state.autoStopped,false);
  assert.equal(take.frames,8128);
  assert.equal(take.startFrame,origin);assert.equal(take.endFrame,origin+8128);
  assert.equal(take.blob.size,44+8128*6);
  assert.equal(take.format,'RIFF');
  assert.equal(await r.stop(),take);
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
  assert.equal(r.state.limitSeconds,null);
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

test('A hardware time jump updates the mapping while retaining every delivered frame',async t=>{
  const {recorder:r,tick,skip}=rig(t);
  await r.start();
  skip(128);tick(new Float32Array(128));
  await wait();
  const take=await r.stop();
  assert.equal(take.frames,256);
  assert.deepEqual(take.corrections,[{at:take.startFrame+256,offset:128}]);
});

test('OPFS quota failure releases only the failed writer and keeps the previous take pinned across clear',async t=>{
  const files=new Map(),storage={
    full:false,
    async getDirectory(){return this;},
    async getDirectoryHandle(){return this;},
    async getFileHandle(name){
      const recorded=[];files.set(name,recorded);
      const writer={async abort(){},async close(){},async write(view){
        if(storage.full)throw new DOMException('Full','QuotaExceededError');
        recorded.push(new Blob([view]));
      }};
      return {
        async createWritable(){return {getWriter:()=>writer};},
        async getFile(){return new Blob(recorded);}
      };
    },
    async removeEntry(name){assert(files.delete(name));}
  };
  const {recorder:r,tick}=rig(t,{options:{storage}});
  await r.start();tick(new Float32Array(128));
  const take=await r.stop(),unpin=take.pin();
  assert.equal(take.storage,'opfs');
  assert.equal(files.size,1);
  storage.full=true;
  await r.start();tick(new Float32Array(8000));
  await wait();
  await assert.rejects(r.stop(),/Insufficient recording space/);
  assert.equal(files.size,1);
  assert.equal(r.state.frames,take.frames);
  r.clear();
  assert.equal(files.size,1);
  unpin();unpin();
  await wait();
  assert.equal(files.size,0);
});

test('Accepted packets must pass native validation and a failed clock check cannot publish a take',async t=>{
  let called=0;
  const {recorder:r,tick}=rig(t,{options:{clock:{
    packet(previous,used,total){
      called++;assert.equal(previous,0);assert.equal(total,used);return false;
    },
    wavHeader(){assert.fail('No header on failure');}
  }}});
  await r.start();tick(new Float32Array(6016));
  await wait();
  assert.equal(called,1);
  await assert.rejects(r.stop(),/Discontinuous audio data/);
});

test('RIFF to RF64 switches at the exact 32-bit file-size boundary for optional non-native callers',()=>{
  const r=createCarbonRecorder({sampleRate:48000},{});
  const count=Math.floor((0xffffffff-36)/6);
  assert.equal(r.wavHeader(count).length,44);
  const bytes=r.wavHeader(count+1),view=new DataView(bytes.buffer);
  assert.equal(bytes.length,80);
  assert.equal(Buffer.from(bytes.slice(0,4)).toString(),'RF64');
  assert.equal(Buffer.from(bytes.slice(12,16)).toString(),'ds64');
  assert.equal(view.getUint32(4,true),0xffffffff);
  assert.equal(view.getBigUint64(20,true),BigInt(72+(count+1)*6));
  assert.equal(view.getBigUint64(28,true),BigInt((count+1)*6));
  assert.equal(view.getBigUint64(36,true),BigInt(count+1));
  assert.equal(view.getUint32(76,true),0xffffffff);
  assert.throws(()=>r.wavHeader(1.5),/Invalid/);
});
