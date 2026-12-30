import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCinemaTape,createCinemaScene} from '../src/carbon-cinema.mjs';
import {createDuplexMap,createDuplexReader} from '../src/carbon-duplex.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Cinema.mleko').toString();
const targets=engine.carbon.projectionTargets,rate=48000;
const grid={duration:30,beatAt:s=>s*2,sections:[{kind:'drop',time:3,end:8,confidence:.9}]};
function shot(tape,at,beat,x,leader=0,master=0,quiet=false){
  const a={beat,energy:x,bass:0,hit:1,air:.3,playing:true};
  const b={...a,energy:1-x};
  tape.capture(at/rate,{a,b,mix:x},leader,master,{'ring.bend':x},quiet);
}

test('Stage samples share the exact pre-roll, clock corrections and clipped tail of the gesture pass',()=>{
  const map=createDuplexMap(engine.sync,rate,source);
  const tape=createCinemaTape(engine,rate,[grid,grid]);
  const lane=engine.carbon.gestureTargets(engine.carbon.check(source)).indexOf('ring.bend');
  map.point(0,0);map.point(1,2);
  for(const [t,value] of [[500,.2],[995,.3],[1020,.4],[1040,.5],[1060,.6],[1100,.7]]){
    shot(tape,t,t/24000,value);
    map.move(t/rate,lane,value);
  }
  const rec=map.finish({sampleRate:rate,startFrame:1000,frames:96,corrections:[
    {at:1036,offset:32},{at:1064,offset:64}
  ]},tape);
  assert.deepEqual([...rec.cinema.rows.filter((_,i)=>i%24===0)],[0,20,36,56]);
  const scene=createCinemaScene(rec.cinema,targets),sample=createDuplexReader(engine,rec,96);
  assert.equal(scene(sample(0)).sample.a.energy,.3);
  assert.equal(scene(sample(35)).params['ring.bend'],.4);
  assert.equal(scene(sample(36)).params['ring.bend'],.5);
  assert.equal(scene(sample(95)).params['ring.bend'],.6);
  assert.equal(scene(sample(32)).sample.a.beat,sample(32).beat);
  assert.equal(scene(sample(50)).grid.performance[0].time,6);
  assert.equal(scene(sample(50)).grid.performance[0].end,16);
});

test('Rebuilds the non-master clock, cuts at seek, leader, motion changes, preserves defaults',()=>{
  const tape=createCinemaTape(engine,rate,[grid,grid]);
  shot(tape,0,4,.2,1);
  shot(tape,400,4.1,.6,1);
  shot(tape,800,2,.8,1);
  shot(tape,1200,3,.25,0,0,true);
  const scene=createCinemaScene(tape.finish(t=>t,1600),targets);
  const at=(frame,values={})=>scene({frame,values,beat:23.5});
  assert.equal(at(200).sample.b.beat,4.05);
  assert.equal(at(200).params['ring.bend'],.4);
  assert.equal(at(200).params['ring.opacity'],undefined);
  assert.equal(at(799).sample.b.beat,4.1);
  assert.equal(at(800).sample.b.beat,2);
  assert.equal(at(1199).leader,1);
  assert.equal(at(1200).leader,0);
  assert.equal(at(1200).sample.a.beat,23.5);
  assert.equal(at(1200).reduced,true);
  assert.equal(at(100,{'mix.position':0}).sample.mix,0);
  assert.equal(at(200,{'ring.bend':.123456789}).params['ring.bend'],.123456789);
});

test('Paged scene capture replaces duplicate samples, clips rollbacks and never mutates archived cues',()=>{
  const input=structuredClone(grid.sections);
  const tape=createCinemaTape(engine,rate,[{...grid,sections:input},grid]);
  for(let i=0;i<3000;i++)shot(tape,i,i/rate,.5);
  shot(tape,2999,1,.3);
  assert.equal(tape.count,3000);
  shot(tape,2000,2,.4);
  const result=tape.finish(t=>t,4000);
  assert.equal(result.rows.length,2001*24);
  assert.equal(result.rows.at(-20),.4);
  input[0].kind='flow';
  assert.equal(result.grids[0].events[0].kind,'drop');
});
