import assert from 'node:assert/strict';
import test from 'node:test';
import {createCarbonTransport} from '../src/carbon-transport.mjs';

const grid=(bpm,origin=0)=>({
  beatAt:time=>(time-origin)*bpm/60,
  secondsAt:beat=>origin+beat*60/bpm,
  tempoAt:()=>bpm,
});
const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-9,actual+' vs '+expected);
const link=()=>({
  links:[], connect(node){this.links.push(node);return node;},
  disconnect(){this.disconnected=true;},
});
function param(){
  return {
    events:[], setValueAtTime(...args){this.events.push(['set',...args]);},
    setTargetAtTime(...args){this.events.push(['target',...args]);},
    linearRampToValueAtTime(...args){this.events.push(['ramp',...args]);},
    cancelAndHoldAtTime(...args){this.events.push(['hold',...args]);},
  };
}
function rig(){
  const sources=[], calls=[];
  const context={
    currentTime:1,state:'running',destination:{},createWaveShaper:link,
    createGain:()=>({...link(),gain:param()}),
    createDelay:()=>({...link(),delayTime:param()}),
    createDynamicsCompressor:()=>({...link(),threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createBufferSource:()=>({...link(),playbackRate:param(),
      start(when,offset){Object.assign(this,{when,offset});sources.push(this);},
      stop(when){this.cancelled=when;},
    }),
  };
  const plan={gainA:0.6,gainB:0.5,wetA:0.2,wetB:0.1,delayA:0.5,delayB:1,bpmA:120,bpmB:100};
  let changes=0;
  const t=createCarbonTransport(context,(...args)=>{calls.push(args);return plan;},()=>changes++);
  assert.equal(changes,0);
  t.load(0,{duration:20},grid(120));
  t.load(1,{duration:30},grid(100,0.12));
  return {t,context,plan,sources,calls,get changes(){return changes;}};
}

test('Carbon starts both sources on the same clock and schedules Blood levels before playback',async()=>{
  const {t,context,calls,plan,sources}=rig();
  assert.equal(sources.length,0);
  assert(await t.play());
  const [a,b]=sources;
  near(a.when,b.when);
  assert(a.when>context.currentTime);
  near(a.links[0].gain.events.at(-1)[1],0.6);
  near(a.links[1].delayTime.events.at(-1)[1],0.25);
  near(b.links[1].delayTime.events.at(-1)[1],0.6);
  near(b.links[1].links[0].gain.events.at(-1)[1],0.1);
  assert(calls.at(-1)[0]>0.15 && calls.at(-1)[2] && calls.at(-1)[3]);
  context.currentTime=a.when+3;
  plan.gainB=0;
  t.refresh();
  assert.equal(sources.length,2);
  near(b.links[0].gain.events.at(-1)[1],0);
  near(t.state(1).time,3);
  t.pause();
});

test('pause, seek, rate, loop and replacing a recording affect only the addressed deck',async()=>{
  const {t,context,sources}=rig();
  await t.play();
  const [a,b]=sources;
  context.currentTime=a.when+2;
  t.pause(1);
  near(t.state(1).time,2);
  assert(!t.state(1).playing && t.state(0).playing);
  assert(b.cancelled>context.currentTime && !a.cancelled);
  t.seek(0,19.8);
  const jump=sources[2];
  a.onended();
  assert(t.state(0).playing && a.disconnected);
  t.setRate(0,1.5);
  t.setLoop(0,true);
  context.currentTime=jump.when+1;
  near(t.state(0).time,1.3);
  t.setLoop(0,false);
  t.setRate(0,1.1);
  context.currentTime+=1;
  near(t.state(0).time,2.4);
  t.load(1,{duration:50},grid(130));
  near(t.state(0).time,2.4);
  assert.equal(t.state(1).time,0);
  assert.equal(sources.length,3);
  assert.equal(t.state(1).duration,50);
  t.setGrid(0,grid(133));
  t.refresh();
  assert.equal(t.state(0).rate,1.1);
  assert(t.state(0).playing);
  jump.onended();
  assert(!t.state(0).playing);
  near(t.state(0).time,20);
  await t.play(0);
  near(sources[3].offset,0);
  t.pause();
});

test('Carbon sync aligns fractional phase and effective BPM during playback without restarting the leader',async()=>{
  const {t,context,sources}=rig();
  t.seek(0,1.23);
  t.seek(1,13.69);
  t.setRate(0,0.93);
  await t.play();
  const [leader,follower]=sources;
  context.currentTime=leader.when+2;
  assert(t.sync(1));
  assert(!leader.cancelled && follower.cancelled);
  assert.equal(sources.length,3);
  for (const elapsed of [0,0.13,1,5]){
    context.currentTime=sources[2].when+elapsed;
    const a=t.state(0), b=t.state(1);
    near(a.rate*120,b.rate*100);
    const diff=grid(120).beatAt(a.time)-grid(100,0.12).beatAt(b.time);
    near(diff,Math.round(diff));
  }
  t.pause();
  t.setGrid(0,grid(220));
  t.setGrid(1,grid(60));
  const prior=t.state(1);
  assert(!t.sync(1));
  assert.deepEqual(t.state(1),prior);
  t.setGrid(1,grid(150));
  assert(t.sync(1));
  assert(!t.state(1).playing);
  near(t.state(1).rate*150,220*0.93);
});

test('parallel resume can be cancelled for one deck, without reviving the old buffer or echo tail',async()=>{
  const {t,context,sources}=rig();
  let ready;
  context.state='suspended';
  context.resume=()=>new Promise(r=>ready=r);
  const pending=t.play();
  t.load(0,{duration:30},grid(120));
  ready();
  assert(await pending);
  assert(!t.state(0).playing && t.state(1).playing);
  assert.equal(sources.length,1);
  t.pause(1);
  assert(sources[0].links[1].disconnected);
  const other=t.play(0);
  t.pause();
  ready();
  assert.equal(await other,false);
  assert.equal(sources.length,1);
});

test('Carbon validates inputs and bounds speed, volume and seeks',()=>{
  const {t}=rig();
  t.setRate(1,0.1);
  assert.equal(t.state(1).rate,0.5);
  t.setRate(0,10);
  assert.equal(t.state(0).rate,2);
  t.volume=NaN;
  near(t.volume,0.72);
  t.volume=2;
  near(t.volume,1);
  t.volume=-2;
  near(t.volume,0);
  t.seek(1,40);
  near(t.state(1).time,30);
  t.seek(1,-2);
  near(t.state(1).time,0);
  assert.throws(()=>t.load(0,{duration:0},grid(120)),TypeError);
  assert.throws(()=>t.load(0,{duration:3},{}),TypeError);
  assert.equal(t.state(0).duration,20);
});

test('a paused follower synced against a playing leader rechecks phase only at launch',async()=>{
  const {t,context,sources}=rig();
  await t.play(0);
  context.currentTime+=1;
  assert(t.sync(1));
  assert(!t.state(1).playing);
  context.currentTime+=3.17;
  await t.play(1);
  context.currentTime=sources[1].when+0.15;
  const phase=grid(120).beatAt(t.state(0).time)-grid(100,0.12).beatAt(t.state(1).time);
  near(phase,Math.round(phase));
  t.pause(1);
  t.sync(1);
  t.seek(1,4.1);
  context.currentTime+=1.214;
  await t.play(1);
  near(sources[2].offset,4.1);
  t.pause();
});
