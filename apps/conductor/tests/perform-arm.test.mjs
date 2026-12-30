import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rig} from './recorder-rig.mjs';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const source=readFileSync(new URL('../src/carbon-take.js',import.meta.url),'utf8');

test('Perform preloads a worklet without tapping the output or replacing the previous take',async t=>{
  const {recorder,registrations,routes}=rig(t);
  await recorder.prepare();
  await recorder.prepare();
  assert.equal(registrations(),1);
  assert.equal(routes.size,3);
  assert.equal(recorder.state.status,'idle');
  await recorder.start();
  const first=await recorder.stop();
  await recorder.prepare();
  assert.equal(recorder.state.frames,first.frames);
  const later=recorder.start(2300);
  await flush();
  assert.equal(recorder.state.status,'starting');
  await recorder.stop();
  assert.equal(await later,null);
  assert.equal(recorder.state.status,'ready');
  assert.equal(recorder.state.frames,first.frames);
  assert.equal(registrations(),1);
});

for(const rate of [44100,48000,96000])test('Perform begins on the requested sample inside a quantum at '+rate+' Hz',async t=>{
  const origin=2**32+72,skip=67;
  const {recorder,tick}=rig(t,{rate,origin,arm:false});
  const first=origin+128+skip,pending=recorder.start(first);
  await flush();
  tick(new Float32Array(128).fill(.875));
  assert.equal(recorder.state.startFrame,null);
  const l=Float32Array.from({length:128},(_,i)=>i/256);
  tick(l,l.map(x=>-x));
  await pending;
  tick(new Float32Array(128));
  const take=await recorder.stop();
  assert.equal(take.startFrame,first);
  assert.deepEqual(take.corrections,[]);
  assert.equal(take.frames,256-skip);
  const pcm=new Uint8Array(await take.blob.slice(44).arrayBuffer());
  function at(i){
    const x=pcm[i]+256*pcm[i+1]+65536*pcm[i+2];
    return x>=0x800000?x-0x1000000:x;
  }
  for(let i=skip;i<128;i++){
    assert.equal(at((i-skip)*6),i*32768);
    assert.equal(at((i-skip)*6+3),-i*32768);
  }
  assert(pcm.subarray(6*(128-skip)).every(x=>!x));
});

test('A missed bar reports the error and refuses a late punch',async t=>{
  const {recorder,routes}=rig(t,{origin:550});
  await assert.rejects(recorder.start(-1),/Invalid scheduled/);
  await assert.rejects(recorder.start(500),/Missed the scheduled downbeat/);
  assert.equal(recorder.state.frames,0);
  assert.equal(routes.size,3);
});

// Mount the real take controller on the same processor as the recorder
// tests. No browser, device permission or real-time waits are required.
function desk(t,{linked=true,origin=0,playing=true,leader=0,reliable=true,stall=false,loop}={}){
  const rate=48000;
  const r=rig(t,{origin,arm:false,rate});
  const log=[],context={sampleRate:rate,state:'running',currentTime:origin/rate};
  const clock={leader,playing,shift:0};
  const transport={
    takeIO:()=>({}),observeTake(map){log.push(map?'observe':'release');},
    state:()=>({duration:60,loop:false}),
    rowAt(at){
      if(loop&&at*2>=loop.at)at=(loop.at+(at*2-loop.at)%loop.length)/2;
      return {timeA:at,timeB:at+clock.shift,
        playA:clock.playing&&clock.leader===0,playB:clock.playing&&clock.leader===1};
    }
  };
  let release,film;
  const cinema={
    read:()=>({live:film,enabled:true}),async prepare(){
      log.push('encoder');film={status:'arming'};
      if(stall)await new Promise(resolve=>{release=resolve;});
      if(film)film.status='armed';
    },
    arm(){log.push('cinema');},abortLive(){film=null;log.push('abort');},
    stopping(){},set(){},finishLive(){film=null;},disarm(){}
  };
  const nothing=()=>{};
  const scope={
    createLiveCapture:nothing,installDuplex:nothing,installCinema:()=>cinema,
    installContinuous:nothing,createCarbonSession:()=>({info:async()=>null}),
    installSafetyDesk:()=>({state:{},async preflight(){return true;},finish:nothing}),
    engine:{carbon:{loopFor:rule=>rule},sync:{offset:(at,hz,seconds)=>Math.round(seconds*hz)-at}},
    plan:{master:0,performance:[{loop},{}]},source:'source',context,transport,
    decks:[0,1].map(()=>({grid:{reliable,beatAt:t=>t*2}})),busy:[false,false],
    createCarbonRecorder:()=>r.recorder,createDuplexMap:()=>({finish:()=>({anchors:[],moves:[]})}),
    createDuplexReader:()=>()=>({}),
    traceControls:{linked,read:()=>({reading:true}),keep:()=>true,panelChanged:nothing,
      beginLinked:()=>log.push('link'),endLinked:()=>true,sealLinked:nothing,
      seedLinked:()=>log.push('seed')},hardware:null,portControls:null,
    $:id=>id==='studio'?{open:false}:null,refresh:nothing,notify:nothing,
    floor:Math.floor,min:Math.min,max:Math.max,round:Math.round
  };
  const take=Function(...Object.keys(scope),source+'\nreturn installTakeSurface()')(...Object.values(scope));
  return {...r,take,context,clock,log,release:()=>release()};
}

for(const linked of [true,false])test('ARM then existing REC captures '+(linked?'linked stereo and score':'stereo only'),async t=>{
  const {take,log,tick,registrations}=desk(t,{linked});
  assert.equal(await take.act('arm'),true);
  assert(take.read().armed);
  assert(take.read().safety.locked);
  assert.equal(take.read().status,'idle');
  assert.equal(take.read().busy,false);
  assert.equal(log.includes('link'),false);
  assert.equal(registrations(),1);
  const pending=take.act('record');
  await flush();
  tick(new Float32Array(128));
  assert(await pending);
  assert.equal(take.read().status,'recording');
  assert.equal(take.read().linked,linked);
  assert.equal(take.read().armed,false);
  assert.equal(log.filter(v=>v==='encoder').length,Number(linked));
  assert.equal(await take.act('stop'),true);
  assert.equal(take.read().status,'ready');
  assert.equal(take.read().frames,128);
  assert.equal(take.read().paired,linked);
});

test('Pre-armed next bar follows the solo B grid and keeps the recording clock at the boundary',async t=>{
  const origin=72017;
  const {take,clock,tick,log}=desk(t,{origin,leader:1});
  clock.shift=.32;
  assert(await take.act('arm'));
  assert(await take.act('bar'));
  const ready=take.act('record');
  await flush();
  assert(take.read().waiting);
  assert.equal(take.read().countdown,1);
  const target=take.read().scheduledFrame;
  assert.equal(target,80640);
  assert(!log.includes('seed'));
  for(let i=origin;i<=target;i+=128)tick(new Float32Array(128));
  assert(await ready);
  assert.equal(take.read().startFrame,target);
  assert.equal(take.read().waiting,false);
  assert(log.includes('seed'));
  assert(await take.act('stop'));
  assert.equal(take.read().frames,128-(target-origin)%128);
});

for(const [at,origin,target] of [[0,3051,12000],[0,11900,24000],[3.75,99000,108000],[5,91376,96000]]){
  test('Bar follows a reachable half-beat loop downbeat at frame '+target,async t=>{
    const {take,tick}=desk(t,{origin,loop:{at,length:.5}});
    await take.act('bar');
    const scheduled=take.act('record');
    t.after(()=>take.act('stop'));
    await flush();
    assert.equal(take.read().scheduledFrame,target);
    for(let i=origin;i<=target;i+=128)tick(new Float32Array(128));
    assert(await scheduled);
    assert.equal(take.read().startFrame,target);
    assert(await take.act('stop'));
  });
}

for(const at of [1,3])test('Bar rejects an unreachable downbeat in a one-beat loop at '+at,async t=>{
  const {take,routes,log}=desk(t,{origin:at*24000+3600,loop:{at,length:1}});
  await take.act('arm');
  await take.act('bar');
  const scheduled=take.act('record');
  t.after(()=>take.act('stop'));
  await flush();
  assert.equal(take.read().waiting,false);
  assert.equal(await scheduled,false);
  assert.match(take.read().error,/loop has no downbeat/);
  assert.equal(take.read().armed,false);
  assert.equal(routes.size,3);
  assert(log.includes('abort'));
});

test('STOP cancels waiting for play and an already scheduled bar before either starts',async t=>{
  const {take,clock,routes}=desk(t,{playing:false,origin:87317});
  await take.act('bar');
  const pending=take.act('record');
  await flush();
  assert(take.read().waiting);
  assert.equal(take.read().countdown,null);
  await take.act('stop');
  assert.equal(await pending,false);
  assert(!take.read().waiting);
  clock.playing=true;
  const scheduled=take.act('record');
  await flush();
  assert.equal(take.read().scheduledFrame,96000);
  assert.equal(routes.size,4);
  assert(await take.act('stop'));
  assert.equal(await scheduled,false);
  assert.equal(routes.size,3);
  assert.equal(take.read().hasTake,false);
});

test('Transport changes cancel an invalidated countdown and an unreliable tempo refuses Bar',async t=>{
  const {take,clock}=desk(t,{origin:87317});
  await take.act('bar');
  const scheduled=take.act('record');
  await flush();
  clock.playing=false;
  take.transportChanged();
  assert.equal(await scheduled,false);
  assert(!take.read().waiting);
  const weak=desk(t,{reliable:false});
  await weak.take.act('bar');
  assert.equal(await weak.take.act('record'),false);
  assert.match(weak.take.read().error,/tempo/);
});

test('A cancelled encoder warm-up cannot re-arm a later take',async t=>{
  const {take,release}=desk(t,{stall:true});
  const pending=take.act('arm');
  await flush();
  assert(take.read().arming);
  assert(await take.act('stop'));
  release();
  assert.equal(await pending,false);
  assert(!take.read().armed);
  assert.equal(take.read().status,'idle');
});
