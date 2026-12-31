import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon, score=read('StemRelay.mleko').toString();
const check=code=>{
  const plan=core.check(code);
  assert.ok(plan.ok,plan.message);
  return plan;
};
const demo=check(score),duration=demo.transition.duration;
const readings=()=>new Float64Array((duration*8+1)*8);
const levels=Array(8).fill(.5);
const near=(x,y,e=1e-8)=>assert(Math.abs(x-y)<e,x+' expected '+y);

test('Relay keeps the last live record while previewing invalid, legacy and reordered scores',()=>{
  const current=engine.compile(score);
  assert.ok(Object.isFrozen(current.relay)&&current.relay.every(Object.isFrozen));
  assert.deepEqual(current.relay.map(l=>l.role),['vocals','drums','bass','harmony']);
  const baseline=core.relayPlan(current,readings());
  assert.ok(Object.isFrozen(baseline)&&baseline.every(Object.isFrozen));
  for(const invalid of [
    score.replace('at: 15beat','at: 15.125beat'),
    score.replace('mode: impact','mode: smooth'),
    score.replace('window: 2beat','window: 2s'),
    score.replace('relay(harmony','relay(vocals'),
    score.replace('counterpoint(enabled: false)','counterpoint(enabled: true)'),
    score.replace(/.*stem\(dusk\.drums.*/,'')
  ]){
    const failed=engine.compile(invalid);
    assert.equal(failed.ok,false);
    assert(failed.line>0 && failed.column>0);
    assert.equal(core.current,current);
  }
  for(const name of ['Conductor','Handoff','Stems','Lock','Carbon']){
    assert.equal(check(read(name+'.mleko').toString()).relay,undefined);
    assert.deepEqual(core.relayFrame(current,levels,baseline,0).weights,[1,1,1,1,0,0,0,0]);
    assert.deepEqual(core.relayPlan(current,readings()),baseline);
  }
});

test('Strong drum attacks move only the drum fade. A fixed fractional cue ignores them',()=>{
  const hit=beat=>{
    const tape=readings();
    for(let k=0;k<=duration*8;k++){
      tape[k*8+1]=.4;
      tape[k*8+5]=k/8>=beat ? .9 : 0;
      tape[k*8]=tape[k*8+4]=.7;
    }
    return tape;
  };
  const l=core.relayPlan(demo,hit(1.5)),r=core.relayPlan(demo,hit(3.5));
  assert.deepEqual([l[1].start,r[1].start,l[1].curve,r[0].curve],[1,3,'impact','space']);
  for(const i of [0,2,3])assert.deepEqual(l[i],r[i]);
  const fixed=check(score.replace('mode: auto,   at: 2beat','mode: fixed,  at: 2.135beat'));
  for(const data of [hit(1.5),hit(3.5),readings()]){
    const lane=core.relayPlan(fixed,data)[1];
    assert.equal(lane.start,2.135);
    assert.equal(lane.curve,'blend');
  }
  assert.throws(()=>core.relayPlan(demo,readings().fill(NaN)));
  assert.throws(()=>core.relayFrame(demo,levels,r,-.01));
  assert.throws(()=>core.relayFrame(demo,levels,[...r],3));
});

test('No whole-deck attenuation during a relay. Duck routes are gated and manual balance still works',()=>{
  const schedule=core.relayPlan(demo,readings());
  const a={playing:true,bass:1,hit:1,air:1},b={...a};
  const frame=(beat,mix=-1)=>{
    const {weights}=core.relayFrame(demo,levels,schedule,beat);
    return core.frame({a,b,mix,handoff:{leader:0,mix:beat/duration,tension:0,resolve:0,relay:{schedule,weights,beat}}},demo);
  };
  near(frame(0).gainA,.92);
  near(frame(duration).gainB,.92);
  near(frame(0).wetA,0);
  near(frame(duration).wetB,0);
  const mid=frame(8);
  near(mid.mix,.5);
  near(mid.gainA,.92*(1-.28));
  near(mid.gainB,.92*(1-.42));
  near(frame(8,0).gainB,0);
  near(frame(8,1).gainA,0);
  const isolated=check(score.replace('mute: false','mute: true'));
  const muted=core.relayFrame(isolated,levels,schedule,0);
  near(muted.gains[0],0);
  near(muted.lights[0],0);
});

function decks(plan,{drop=28,paired=true}={}){
  return [0,1].map(i=>{
    const bpm=i?123:132, duration=70;
    engine.setStructure({duration,events:[],grid:{bpm,origin:0,changes:[],confidence:1}});
    const grid={...engine.styleTimeline(plan),duration,reliable:true};
    const marker=drop+(i===plan.master?0:3);
    grid.sections=paired?[{kind:'drop',confidence:1,time:grid.secondsAt(marker)}]:[];
    grid.markers=core.arrangement.markers(grid,duration,plan,i);
    grid.keys=core.harmonic.bind(grid,duration,[],plan,i);
    const points=[];
    const split={at(t){
      const beat=grid.beatAt(t)-(marker-plan.transition.duration);
      points.push(beat);
      return [.3,i===plan.master ? .2 : beat>2.49 ? .8 : 0,.4,.1];
    }};
    return {grid,split,points,duration,speed:1,playing:true,time:0,loop:false};
  });
}
for(const from of [0,1])test('Both source clocks feed the planner once. Resume preserves Deck '+('AB'[from])+' transfers',()=>{
  const other=score.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk')
    .replace('transition(dawn, to: dusk','transition(dusk, to: dawn');
  const plan=from?check(other):demo;
  const tracks=decks(plan);
  const clock=createCarbonClock(core,plan,tracks);
  let row=clock.next();
  assert.equal(row.handoff.phase,'waiting');
  const schedule=row.handoff.relay.schedule;
  near(schedule[1].start,2);
  for(const d of tracks){
    assert.equal(d.points.length,129);
    d.points.forEach((beat,j)=>near(beat,j/8));
  }
  for(let i=0;i<1500 && row.handoff.relay.beat<6;i++)row=clock.next();
  assert.equal(row.handoff.phase,'mixing');
  const next=clock.next(),between=clock.interpolate(row,next,.5);
  near(between.handoff.relay.beat,(row.handoff.relay.beat+next.handoff.relay.beat)/2);
  tracks[0].time=row.timeA;tracks[1].time=row.timeB;
  const resumed=createCarbonClock(core,plan,tracks,row.handoff);
  let frame=resumed.next();
  assert.deepEqual(frame.handoff.relay,row.handoff.relay);
  for(let i=0;i<1200&&frame.handoff.phase!=='landed';i++)frame=resumed.next();
  assert.equal(frame.handoff.leader,1-from);
  assert.equal(frame.handoff.relay.schedule,schedule);
  assert.deepEqual(frame.handoff.relay.weights.slice((1-from)*4,(1-from)*4+4),[1,1,1,1]);
  assert(tracks.every(d=>d.points.length===129));
});

test('Relay waits for a reachable match and leaves ordinary playback available when unpaired',()=>{
  const late=decks(demo,{drop:42});
  const clock=createCarbonClock(core,demo,late);
  let row=clock.next();
  assert.equal(row.handoff.phase,'searching');
  assert(!row.handoff.relay);
  for(let i=0;i<1000&&!row.handoff.relay;i++)row=clock.next();
  assert.equal(row.handoff.phase,'waiting');
  assert.equal(row.handoff.relay.schedule.length,4);
  const empty=decks(demo,{paired:false});
  assert.equal(createCarbonClock(core,demo,empty).next().handoff.relay,undefined);
  empty[1].playing=false;
  assert.equal(createCarbonClock(core,demo,empty).next().handoff,undefined);
  const bypass=check(score.replace('resolve: native_key\n      enabled: true','resolve: native_key\n      enabled: false'));
  assert.equal(createCarbonClock(core,bypass,decks(bypass)).next().handoff,undefined);
});
