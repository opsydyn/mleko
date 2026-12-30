import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCinemaTape,createCinemaScene} from '../src/carbon-cinema.mjs';
import {createDuplexMap,createDuplexReader} from '../src/carbon-duplex.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Cinema.mleko').toString();
const rate=48000;
const grid={duration:80,beatAt:t=>t*2,performance:[{kind:'drop',time:4,end:10,confidence:.9}]};
const targets=engine.carbon.projectionTargets;
const morph=engine.carbon.gestureTargets(engine.carbon.check(source)).indexOf('ring.morph');
function setup(startFrame=0){
  const map=createDuplexMap(engine.sync,rate,source);
  const tape=createCinemaTape(engine,rate,[grid,grid]);
  const live=map.liveReader(engine,tape);
  const timing={startFrame,sampleRate:rate,corrections:[]};
  function snapshot(at,x,leader=0,master=0){
    const a={beat:at/rate,energy:x,bass:.4,hit:.8,air:0,playing:true};
    const b={...a,energy:1-x};
    tape.capture(at/rate,{a,b,mix:x},leader,master,{'ring.bend':x},false);
  }
  function compare(frames,positions){
    const observed=positions.map(frame=>live(frame,timing));
    const saved=map.finish({...timing,frames},tape);
    const read=createDuplexReader(engine,saved,frames);
    const scene=createCinemaScene(saved.cinema,targets);
    const match=(a,b)=>assert(Math.abs(a-b)<1e-11,a+' != '+b);
    for(let j=0;j<positions.length;j++){
      const sample=read(positions[j]),expected=scene(sample);
      const {beat,values,shot}=observed[j];
      match(beat,sample.beat);
      assert.deepEqual(Object.keys(values).sort(),Object.keys(sample.values).sort());
      for(const k in sample.values)match(values[k],sample.values[k]);
      assert.equal(shot.leader,expected.leader);
      assert.deepEqual(shot.grid.performance,expected.grid.performance);
      assert.equal(shot.reduced,expected.reduced);
      assert.equal(shot.sample.a.energy,expected.sample.a.energy);
      assert.equal(shot.sample.b.energy,expected.sample.b.energy);
      match(shot.sample.a.beat,expected.sample.a.beat);
      match(shot.sample.mix,expected.sample.mix);
      for(const k in expected.params)match(shot.params[k],expected.params[k]);
    }
  }
  return {map,tape,live,timing,snapshot,compare};
}

test('The live stage and sealed movie agree through hardware gaps, repeated samples and pre-roll',()=>{
  const {map,tape,live,timing,snapshot,compare}=setup(1000);
  assert.throws(()=>live(0,timing),/clock/);
  map.point(0,0);map.point(2048/rate,256);
  assert.throws(()=>live(0,timing),/inputs/);
  assert.throws(()=>live(1.25,timing),/clock/);
  assert.equal(tape.grids[1].events[0].time,8);
  assert.deepEqual(structuredClone(tape.grids),tape.grids);
  map.initial(0,.25);
  map.move(999/rate,0,.876);
  snapshot(0,.2);snapshot(990,.4);
  assert.equal(live(0,timing).shot.sample.mix,.25);
  assert.equal(live(0,timing).shot.sample.a.energy,.4);
  timing.corrections.push({at:1036,offset:32},{at:1064,offset:64});
  for(const t of [1016,1031,1032,1035,1036,1050,1064,1066,1089,1095])
    snapshot(t,t/2000,t>=1064?1:0);
  // Last arrival at a clamped sample wins regardless of source timestamp order.
  for(const [t,v] of [[1080,.1],[1035,.2],[1033,.4],[1031,.5],[1033,.625]])
    map.move(t/rate,0,v);
  assert.equal(live(30,timing).shot.sample.mix,.25);
  assert.equal(live(31,timing).shot.sample.mix,.625);
  assert.equal(live(63,timing).beat,1067/8);
  assert.equal(live(64,timing).beat,1064/8);
  assert.equal(live(64,timing).shot.leader,1);
  compare(96,Array.from({length:96},(_,i)=>95-i));
});

test('A growing take supports projection replacement, pauses, late moves and distinct returns',()=>{
  const {map,live,timing,snapshot,compare}=setup();
  map.point(0,0);
  map.point(1000/rate,4);
  map.point(2000/rate,8);
  snapshot(0,.625);
  assert.equal(live(1500,timing).beat,6);
  map.point(1000/rate,16,true);
  map.point(1500/rate,16);
  map.point(2000/rate,4,true);
  map.point(3000/rate,8);
  snapshot(800,.125);
  map.move(1010/rate,morph,.75);
  map.move(1250/rate,morph,.375);
  assert.equal(live(1100,timing).shot.params['ring.morph'],.75);
  map.move(1050/rate,morph,.2);
  assert.equal(live(1100,timing).shot.params['ring.morph'],.2);
  map.move(1050/rate,morph,.625);
  assert.equal(live(1100,timing).shot.params['ring.morph'],.625);
  assert.equal(live(1500,timing).beat,16);
  assert.equal(live(1500,timing).shot.params['ring.morph'],.375);
  assert.equal(live(2500,timing).beat,6);
  assert.equal(live(800,timing).shot.sample.a.energy,.125);
  compare(3000,[0,25,999,1000,1010,1050,1200,1250,1999,2000,2100,2999]);
});

test('Hours of sparse input stay seekable across all three paged logs and 32-bit device wrap',()=>{
  const origin=2**32+456;
  const {map,live,timing,snapshot,compare}=setup(origin);
  const seconds=15000;
  const checkpoints=[];
  for(let i=0;i<seconds;i++){
    const frame=origin+i*rate;
    map.point(frame/rate,i*2);
    snapshot(frame,i%31/31);
    map.move((frame+40)/rate,morph,(i%127)/127);
    if(!(i%7)){
      assert.equal(live(i*rate+40,timing).shot.params['ring.morph'],i%127/127);
      checkpoints.push(i*rate+40);
    }
  }
  compare(seconds*rate,checkpoints.concat([0,40,1024*rate,4096*rate,8192*rate,(seconds-1)*rate+42]));
});
