import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { runInNewContext } from 'node:vm';
import { createCarbonRecorder } from '../src/carbon-recorder.mjs';

// Exercise the exact inlined processor and host, including transferred
// buffers. The test clock can deliver audio faster than the main port.
export function rig(t,{timers=globalThis,rate=48000,origin=0,arm=true,ack=true,drop=false,options={}}={}){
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
  const factory=Function('AudioWorkletNode','setTimeout','clearTimeout','return '+createCarbonRecorder.toString())(
    MockNode,timers.setTimeout,timers.clearTimeout);
  const recorder=factory(context,source,take=>{if(take)automatic.push(take);},options);
  t.after(()=>{
    recorder.dispose();recorder.dispose();
    assert.deepEqual([...routes],['main','phones','meter']);
  });
  const tick=(l,r=l)=>{const running=tap.processor.process([[l,r]]);frame+=l.length;return running;};
  return {recorder,tick,automatic,routes,skip:n=>frame+=n,registrations:()=>registrations};
}
