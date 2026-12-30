import test from 'node:test';
import assert from 'node:assert/strict';
import {createRestTransport} from '../src/rest-transport.mjs';

const near = (x,y) => assert(Math.abs(x-y) < 1e-9, x+' != '+y);
const grid = {
  beatAt: t => t <= 2 ? 2*t : 4 + t-2,
  secondsAt: b => b <= 4 ? b/2 : 2 + b-4,
};
const config = {length:0.5,gain:0.7}, buffer = {duration:10};
const gap = {time:5,sourceTime:1.875};

function setup(callbacks = {}) {
  const nodes = [];
  const link = {
    connect(other) { this.next = other; return other; },
    disconnect() { this.next = null; },
  };
  const clock = {
    currentTime:3, state:'running', destination:{},
    createDynamicsCompressor: () => ({...link,threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createGain: () => ({...link,gain:{
      events:[],
      setValueAtTime(...a) { this.events.push(a); },
      linearRampToValueAtTime(...a) { this.events.push(a); },
      setTargetAtTime(...a) { this.events.push(a); },
      cancelScheduledValues() {},
    }}),
    createBufferSource() {
      return {...link,
        start(when,offset,length) { Object.assign(this,{when,offset,length}); nodes.push(this); },
        stop(time) { this.stopTime = time; },
      };
    }
  };
  const t = createRestTransport(clock,callbacks);
  t.load(buffer,grid,config);
  return {clock,nodes,t};
}

test('Rest starts without answers and schedules arms at the target, with source-beat lengths', async () => {
  const {clock,nodes,t} = setup();
  t.seek(4);
  assert.equal(nodes.length,0);
  await t.play();
  assert.equal(nodes.length,1);
  assert.equal(t.time,4);
  t.arm(gap);
  t.arm(gap);
  assert(t.armed(gap) && t.count===1);
  assert.equal(nodes.length,2);
  const [track,answer]=nodes;
  near(answer.when-track.when,1);
  near(answer.offset,1.875);
  near(answer.length,0.375); // change of tempo in the borrowed sound
  assert.deepEqual(answer.next.gain.events.map(row => row[0]),[0,0.7,0.7,0]);
  clock.currentTime = track.when+0.3;
  near(t.time,4.3);
  t.arm(gap,false);
  assert.equal(answer.stopTime,clock.currentTime);
  assert.equal(answer.next,null);
  assert.equal(track.stopTime,undefined);
});

test('Rest preserves arms across seeks but cancels stale nodes and never backfills', async () => {
  let ended = 0;
  const {clock,nodes,t} = setup({onEnded:()=>ended++});
  t.arm(gap);
  await t.play();
  const [old,scheduled]=nodes;
  t.seek(6);
  old.onended();
  assert(t.playing);
  assert.equal(ended,0);
  assert.equal(nodes.length,3);
  assert.equal(scheduled.stopTime,clock.currentTime);
  t.seek(5);
  near(nodes[3].when,nodes[4].when);
  t.muted = true;
  assert.equal(nodes[4].stopTime,clock.currentTime);
  assert.equal(await t.tap(gap),false);
  t.muted = false;
  assert.equal(nodes.length,6);
  clock.currentTime=nodes[3].when+5;
  nodes[3].onended();
  assert(t.ended && !t.playing && ended===1 && t.time===10);
  await t.play();
  assert.equal(t.time,0);
  assert.equal(nodes.length,8);
  t.load({duration:4},grid,config);
  assert(!t.playing && !t.count && t.duration===4);
  assert.equal(nodes[7].stopTime,clock.currentTime);
});

test('Rest auditions, taps and cancels while paused without moving the recording', async () => {
  const hits=[];
  const {clock,nodes,t}=setup({onHit:(...a)=>hits.push(a)});
  t.seek(4);
  await t.audition(gap);
  await t.tap(gap);
  assert.deepEqual(hits,[[gap,'tap',4]]);
  assert.equal(t.time,4);
  assert(!t.playing);
  clock.currentTime += 0.1;
  t.pause();
  assert(nodes.every(n => n.stopTime < clock.currentTime+0.02));
  for(let i=0;i<10;i++) await t.tap(gap);
  assert.equal(nodes.filter(n=>n.stopTime===undefined).length,8);
  t.seek(0);
  assert(nodes.every(n=>n.stopTime!==undefined));
  t.arm(gap);
  t.configure(grid,{...config,gain:0});
  assert.equal(await t.audition(gap),false);
  assert(!t.count);
  t.reset();
  assert.equal(await t.play(),false);
  assert.equal(t.duration,0);
});

test('Rest cannot revive a suspended play or manual gesture after replacement or mute', async () => {
  const {clock,nodes,t}=setup();
  let resume;
  clock.state='suspended';
  clock.resume=()=>new Promise(r=>resume=r);
  const play=t.play();
  t.load(buffer,grid,config);
  resume();
  assert.equal(await play,false);
  const hit=t.tap(gap);
  t.muted=true;
  t.muted=false;
  resume();
  assert.equal(await hit,false);
  assert.equal(nodes.length,0);
});

test('Rest bounds levels and armed count, accepts only earlier clips and trims to the track end', async () => {
  const {nodes,t}=setup();
  t.volume=2;
  assert.equal(t.volume,1);
  t.volume=-1;
  assert.equal(t.volume,0);
  assert.throws(()=>t.configure(grid,{...config,gain:1.1}),RangeError);
  for (const sourceTime of [-1,NaN,Infinity,5]) assert(!t.arm({...gap,sourceTime}));
  for(let i=0;i<t.maxArmed;i++) assert(t.arm({...gap,time:5+i/10}));
  assert(!t.arm(gap));
  t.clear();
  t.arm({...gap,time:9.95});
  await t.play();
  near(nodes[1].length,0.05);
});

test('Rest lead-in compares the same target with and without a fill and excludes adjacent fills', async () => {
  const {clock,nodes,t} = setup();
  const neighbour = {...gap,time:4.75};
  t.arm(neighbour);
  assert(await t.preview(gap,4,5.25));
  assert.equal(nodes.length,1);
  assert(t.previewing);
  near(nodes[0].length,1.25);
  clock.currentTime = nodes[0].when + 2;
  near(t.time,5.25);
  nodes[0].onended();
  assert(!t.previewing && !t.playing && !t.ended);
  near(t.time,5.25);
  t.arm(gap);
  await t.preview(gap,4,5.25);
  assert.equal(nodes.length,3);
  near(nodes[2].length,0.25);
  near(nodes[2].when - nodes[1].when,1);
  t.seek(4);
  assert.equal(nodes.length,6);
  assert(!t.previewing && t.playing);
  assert.equal(t.count,2);
  assert.equal(await t.preview(gap,6,7),false);
  t.pause();
});
