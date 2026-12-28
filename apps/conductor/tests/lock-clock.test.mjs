import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Lock.mleko').toString();
const steady=source.replace(/^\s*pace\(.*\)$/gm,'');
const compile=text=>{
  const plan=engine.compile(text);
  assert(plan.ok,plan.message);
  return plan;
};
const near=(x,y,tolerance=1e-9)=>assert(Math.abs(x-y)<tolerance,`${x} expected ${y}`);
const clock=(plan,a,b)=>createCarbonClock(engine.carbon,plan,[a,b]);

// Use the same Blood musical grid as the decks, with known tempo marks.
// No recording or real-time wait is needed to exercise the scheduler.
function deck(bpm,options={},origin=0,changes=[]){
  const duration=options.duration??2400;
  engine.setStructure({duration,events:[],grid:{origin,bpm,changes,confidence:1}});
  const grid=engine.styleTimeline();
  return {grid,duration,time:0,playing:true,speed:1,loop:false,...options};
}

for(const leader of [0,1])test(`30 simulated minutes of opposing drift, deck ${leader?'B':'A'} leads`,t=>{
  const offset=leader ? .375 : .125;
  const score=source.replace('offset: 0beat','offset: '+offset+'beat');
  const plan=compile(!leader?score:score.replace('master: dawn','master: dusk')
    .replace('lock(dusk, to: dawn','lock(dawn, to: dusk'));
  assert.equal(plan.master,leader);
  function ramp(bpm,step,origin,time,speed){
    const interval=15;
    const changes=Array.from({length:150},(_,i)=>({time:(i+1)*interval,bpm:bpm+(i+1)*step}));
    const track=deck(bpm,{time,speed},origin,changes);
    // Integrate the staircase independently of beatAt and secondsAt.
    function beat(x){
      const n=Math.floor(x/interval);
      return (bpm*(x-origin)+step*(n*x-interval*n*(n+1)/2))/60;
    }
    return {track,beat,tempo:x=>bpm+step*Math.floor(x/interval)};
  }
  const a=ramp(100,1/3,.18,5.01,.99),b=ramp(143,-1/3,.065,11.207,1.01);
  const m=leader?b:a,f=leader?a:b;
  const k=clock(plan,a.track,b.track);
  const first=m.beat(m.track.time);
  const shift=offset+Math.round(f.beat(f.track.time)-first-offset);
  let phaseError=0,bpmError=0,paceError=0,slow=2,fast=0,prior;
  function check(row,interpolated=false){
    assert.equal(row.reason,'locked');
    const x=leader?row.timeB:row.timeA,y=leader?row.timeA:row.timeB;
    const rate=leader?row.rateB:row.rateA;
    const beat=m.beat(x);
    phaseError=Math.max(phaseError,Math.abs(f.beat(y)-beat-shift));
    bpmError=Math.max(bpmError,Math.abs(a.tempo(row.timeA)*row.rateA-b.tempo(row.timeB)*row.rateB));
    if(!interpolated){
      const expected=engine.carbon.pace(beat,plan);
      paceError=Math.max(paceError,Math.abs(expected-row.pace),Math.abs(expected*m.track.speed-rate));
      slow=Math.min(slow,row.pace); fast=Math.max(fast,row.pace);
    }
  }
  // Check every 100 Hz render control row and sample the in-between UI clock.
  for(let i=0;i<=1800*100;i++){
    const row=k.next(.01);
    check(row);
    if(prior){
      // The score must advance the actual playhead, as well as the rate readout.
      const travelled=leader ? row.timeB-prior.timeB : row.timeA-prior.timeA;
      const rate=leader ? row.rateB+prior.rateB : row.rateA+prior.rateA;
      assert(Math.abs(travelled*100-rate/2)<1e-5);
      if(i%7===0)check(k.interpolate(prior,row,.731),true);
    }
    prior=row;
  }
  const elapsed=(leader?prior.timeB:prior.timeA)-m.track.time;
  assert(elapsed>1750 && elapsed<1880);
  assert(slow<.981 && fast>1.039);
  t.diagnostic(`180001 rows, maximum phase error ${phaseError.toExponential(3)} beats, tempo difference ${bpmError.toExponential(3)} BPM`);
  assert(phaseError<1e-8);
  assert(bpmError<1e-8);
  assert(paceError<1e-9);
  assert.equal(a.track.time,5.01);
  assert.equal(b.track.time,11.207);
});

test('A pause releases the follower and re-entry acquires the nearest phase after a seek',()=>{
  const p=compile(steady.replace('offset: 0beat','offset: 0.25beat'));
  const a=deck(120,{time:7,playing:false}),b=deck(90,{time:31.08,speed:.8});
  const solo=clock(p,a,b);
  const first=solo.next(),next=solo.next();
  assert.equal(first.reason,'armed');
  assert.equal(first.shift,null);
  near(next.timeA,7);near(next.timeB,31.088);
  const resumed=clock(p,{...a,time:3.1,playing:true},{...b,time:next.timeB}).next();
  assert.equal(resumed.reason,'locked');
  near(resumed.timeA,3.1);
  near(resumed.timeB,46.45*60/90);
  near(resumed.rateB,120/90);
  near(resumed.shift,40.25);
});

test('Short clips and extreme ratios release lock, then reacquire on a feasible phase or tempo',()=>{
  const p=compile(steady);
  const short=clock(p,deck(120,{time:.49}),deck(120,{duration:.12,time:.02}));
  assert.equal(short.next().reason,'short');
  const entered=short.next();
  assert.equal(entered.reason,'locked');
  near(entered.timeB,0);
  for(const [from,to] of [[200,80],[70,180]]){
    const k=clock(p,deck(from,{},0,[{time:.04,bpm:to}]),deck(to,{speed:.9,time:2}));
    for(let i=0;i<4;i++){
      const row=k.next();
      assert.equal(row.reason,'range');
      assert.equal(row.shift,null);
      near(row.timeB,2+.009*i);
      near(row.rateB,.9);
    }
    const row=k.next();
    assert.equal(row.reason,'locked');
    near(row.rateB,1);
    near((row.timeB*to-.04*from)/60,row.shift);
  }
});

test('An out-of-range tempo jump cannot expose an impossible rate between ticks',()=>{
  const p=compile(steady);
  const k=clock(p,deck(90,{time:3},0,[{time:3.004,bpm:195}]),deck(90,{time:3}));
  const before=k.next(),after=k.next();
  assert.equal(before.reason,'locked');
  assert.equal(after.reason,'range');
  const between=k.interpolate(before,after,.75);
  assert(between.rateB>=.5 && between.rateB<=2);
  assert.deepEqual(k.interpolate(before,after,1),after);
});

test('Missing pulse, untrusted grids and bypassed scores keep independent rates',()=>{
  const p=compile(steady);
  const a=deck(120,{time:5,speed:1.13}),b=deck(90,{time:17,speed:.89});
  for(const grid of [null,{...a.grid,reliable:false}]){
    const k=clock(p,{...a,grid},b);
    assert.equal(k.next().reason,'pulse');
    const row=k.next();
    assert.equal(row.shift,null);
    near(row.timeA,5.0113);
    near(row.timeB,17.0089);
  }
  for(const text of [source.replace('enabled: true','enabled: false'),read('Carbon.mleko').toString()]){
    const row=clock(compile(text),a,b).next();
    assert.equal(row.reason,'free');
    near(row.pace,1);
    near(row.rateA,a.speed);near(row.rateB,b.speed);
    near(row.timeB,b.time);
  }
});

test('Loop boundaries preserve phase on the live clock and a natural end releases lock',()=>{
  const p=compile(steady);
  for(const loopLeader of [false,true]){
    const looping=deck(120,{time:1.296,duration:1.3,loop:true});
    const other=deck(120,{time:1.296});
    const k=loopLeader?clock(p,looping,other):clock(p,other,looping);
    let row=k.next();
    for(let i=0;i<500;i++){
      const next=k.next();
      for(const point of [next,k.interpolate(row,next,.75)]){
        assert.equal(point.reason,'locked');
        near((point.timeB-point.timeA)*2,point.shift);
        const position=loopLeader?point.timeA:point.timeB;
        assert(position>=0 && position<1.3);
      }
      row=next;
    }
  }
  const k=clock(p,deck(120,{time:1.296}),deck(120,{time:1.296,duration:1.3}));
  assert.equal(k.next().reason,'locked');
  const ended=k.next();
  assert.equal(ended.reason,'armed');
  assert(ended.playA && !ended.playB);
  near(ended.timeB,1.3);
  near(k.next().timeB,1.3);
});
