import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setImmediate as tick} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createLiveCapture} from '../src/carbon-live.mjs';

const engine=await makeEngine(readFileSync(new URL('../dist/mleko.wasm',import.meta.url)),{events:[],kicks:[]});
const rate=44101,shot=n=>({sample:n,params:{},leader:0,reduced:false});
const take=frames=>({frames,sampleRate:rate,sync:{cinema:{score:'kept score'}}});
const audio=(start,n)=>Uint8Array.from({length:n*6},(_,i)=>(start*6+i)%251);
async function setup({skip=-1,stall=false,disk=false,seek=true,warm=false,preview}={}){
  const log={closed:0,workers:0,terminated:0,aborted:0,done:false,pictures:[],audio:[]};
  class Worker{
    constructor(){log.workers++;}
    postMessage({i,point,shot}){
      if(warm)return;
      if(i===undefined){queueMicrotask(()=>this.onmessage({data:{ready:true}}));return;}
      if(stall)return;
      const frame={timestamp:point.us,sample:shot.sample,close:()=>log.closed++};
      // Force every other worker to miss its place in the render order.
      (i%2?queueMicrotask:setImmediate)(()=>this.onmessage({data:{i,frame}}));
    }
    terminate(){log.terminated++;}
  }
  class Encoder{
    static async isConfigSupported(config){return {supported:config.codec==='vp8'};}
    constructor({output,error}){this.error=error;this.output=output;this.encodeQueueSize=0;}
    configure(config){log.config=config;if(warm)queueMicrotask(()=>this.error(Error('Startup failed')));}
    encode(frame,{keyFrame}){
      const i=log.pictures.push(frame.sample)-1;
      if(i===skip)return;
      queueMicrotask(()=>this.output({timestamp:frame.timestamp,type:keyFrame?'key':'delta',byteLength:1,
        copyTo:data=>data[0]=i%256}));
    }
    async flush(){await tick();}
    close(){this.state='closed';}
  }
  const capture=createLiveCapture({engine,rate,preview,projector:()=>{},library:'',binary:new Uint8Array(1),
    env:{VideoFrame:class{},VideoEncoder:Encoder,Worker,OffscreenCanvas:class{},URL},
    async open(){return {
      patch:seek?()=>{}:undefined,
      async abort(){log.aborted++;},
      async finish(){log.done=true;return {bytes:1234};}
    };},
    async muxer({live}){
      assert.ok(live);
      return {
        async add(i,key,data,pcm,point){
          if(disk&&i===1)throw Error('Disk stalled');
          assert.equal(key,i%120===0);
          assert.equal(i,log.audio.length);
          assert.equal(data[0],i%256);
          assert.equal(point.sample,log.pictures[i]);
          log.audio.push(pcm);
        },
        async finish({score}){log.score=score;}
      };
    }
  });
  await capture.prepare([]);
  capture.start(n=>({shot:shot(n)}));
  return {log,capture};
}
test('Out-of-order renders encode in order, release slabs, and clip the final PCM packet',async()=>{
  const {log,capture}=await setup();
  let total=0;
  for(let k=0;k<60;k++){
    const n=1907+k%7;
    const bytes=audio(total,n);
    capture.pcm(bytes,total+=n,{});
    bytes.fill(255);
    for(let i=0;i<4;i++)await tick();
  }
  capture.stopping();
  assert.ok(log.audio.length>120&&!log.done);
  assert.equal(capture.read().beforeStop,log.audio.length);
  const file=await capture.finish(take(total),shot);
  assert.equal(file?.bytes,1234,capture.read().error);
  const clock=engine.sync.video(total,rate);
  assert.equal(log.config.framerate,60);
  assert.deepEqual(log.pictures,Array.from({length:clock.count},(_,i)=>clock.at(i).sample));
  assert.equal(log.score,'kept score');
  assert.deepEqual(Buffer.concat(log.audio),Buffer.from(audio(0,total)));
  assert.equal(log.closed,clock.count);
  assert.equal(log.terminated,log.workers);
  assert.equal(capture.read().queued,0);
});
test('A sub-picture take produces one clipped picture and the exact stereo bytes',async()=>{
  const {log,capture}=await setup();
  capture.pcm(audio(0,1),1,{});
  await capture.finish(take(1),shot);
  assert.deepEqual(log.pictures,[0]);
  assert.deepEqual(log.audio,[audio(0,1)]);
});
for(const [name,options] of Object.entries({
  'dropped intermediate frame':{skip:2},'missing tail frame':{skip:5},
  'encoder failed during warmup':{warm:true},'failed disk':{disk:true},'no seekable output':{seek:false},'stalled worker':{stall:true}
})){
  test(name+' cannot silently publish a partial movie',async()=>{
    const {capture,log}=await setup(options);
    const frames=options.stall?rate*4:4410;
    capture.pcm(audio(0,frames),frames,{});
    const result=await capture.finish(take(frames),shot);
    assert.equal(result,null);
    assert.equal(capture.read().status,'failed');
    assert.ok(capture.read().peak<=180);
    assert.equal(log.done,false);
    assert.equal(log.aborted,1);
    assert.equal(log.terminated,log.workers);
    capture.abort();
    assert.equal(log.aborted,1);
  });
}

test('A failed preview leaves the live encoder and take intact',async()=>{
  const {capture,log}=await setup({preview(){throw Error('Monitor unavailable');}});
  capture.pcm(audio(0,4410),4410,{});
  await capture.finish(take(4410),shot);
  assert.equal(capture.read().monitorError,'Monitor unavailable');
  assert.equal(capture.read().status,'ready');
  assert.equal(log.audio.length,6);
});

test('A short burst of >60 scene jobs drains in order with bounded raw pictures',async()=>{
  const {capture,log}=await setup();
  const n=rate*2;
  capture.pcm(audio(0,n),n,{});
  assert.equal(capture.backlog,118);
  assert.equal(capture.read().dispatched,9);
  await capture.finish(take(n),shot);
  assert.equal(capture.read().status,'ready');
  assert.equal(capture.read().encoded,120);
  assert.equal(capture.backlog,0);
  assert.deepEqual(Buffer.concat(log.audio),Buffer.from(audio(0,n)));
});
