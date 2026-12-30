import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';
import {createConductorReader} from '../src/carbon-conductor.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const score=read('Conductor.mleko').toString().replace(/^ *(phrase|pair|timbre|harmony|pace)\(.*\)$/gm,'');
assert(engine.compile(score).ok);
const near=(a,b,tolerance=1e-8)=>assert(Math.abs(a-b)<tolerance,`${a} expected ${b}`);

function deck(duration,markers=[],origin=0){
  engine.setStructure({duration,events:[],grid:{origin,bpm:120,changes:[],confidence:1}});
  const grid={...engine.styleTimeline(),markers,reliable:true};
  const split={at(t){
    assert(t>=0 && t<duration);
    return [.7,.4,.5,.6];
  }};
  return {grid,split,duration,playing:true,time:0,loop:true,speed:1};
}

function setup(leader,follower,{master=0,locked=true,fade=.5,every=2}={}){
  const source=master?carbonSyntax(score).setMaster('dusk','dawn'):score;
  const plan=engine.compile(carbonSyntax(locked?source:source.replace('enabled: true','enabled: false')).setConduct({every,fade}));
  assert(plan.ok,plan.message);
  const decks=master?[follower,leader]:[leader,follower];
  const clock=createCarbonClock(engine.carbon,plan,decks);
  const decide=createConductorReader(engine.carbon,decks);
  function sample(row=clock.next()){
    const time=master?row.timeB:row.timeA,beat=leader.grid.beatAt(time);
    const c=decide(plan,row.timeA,row.timeB,beat,row);
    const {scene}=engine.carbon.stemFrame(Array(8).fill(.5),plan,beat,true,c);
    return {row,time,beat,c,scene};
  }
  return {sample,clock};
}

const parts=[
  {kind:'breakdown',time:0,end:.8,confidence:1},
  {kind:'drop',time:1.8,confidence:1}
];
for(const master of [0,1])test('Leader '+(master?'B':'A')+' finishes a truncated fade and starts the next at the pickup',()=>{
  // At 120 BPM the last drop occurs 120 ms before the file ends.
  const origin=.087,leader=deck(2+origin+.12,parts,origin);
  const {sample}=setup(leader,deck(44),{master});
  let prior=sample(),wraps=0,pickups=0;
  assert.deepEqual(prior.c.from,prior.c.sources);
  for(let i=0;i<2700;i++){
    const next=sample();
    assert.equal(next.row.reason,'locked');
    if(next.time<prior.time){
      wraps++;
      assert.equal(prior.c.section,'drop');
      assert.equal(next.c.section,'breakdown');
      assert.deepEqual(next.c.from,prior.c.sources);
      assert.notDeepEqual(next.c.from,next.c.sources);
      assert(next.beat<0);
      for(const [k,w] of next.scene.weights.entries())near(w,prior.scene.weights[k],.04);
    }
    if(wraps && next.beat<0){
      near(next.c.elapsed,2*next.time);
      if(next.scene.progress>0)pickups++;
    }
    if(next.c.at===4)near(next.c.elapsed,(next.time-origin-2)*.5/.12);
    prior=next;
  }
  assert(wraps>=12 && pickups>=75);
});

test('Only unfinished fades within the final automation step coalesce with the last full interval',()=>{
  for(const [duration,fade,loop,expected] of [
    [3,.5,true,4],       // An accumulated 2.99999999999998 must not trigger beat 6.
    [2.001,.5,true,2],
    [2.021,.5,true,4],
    [2.001,0,true,4],
    [2.001,.5,false,4]
  ]){
    const leader=deck(duration,parts);
    leader.loop=loop;
    const {sample}=setup(leader,deck(10),{fade});
    let before=sample(),after;
    for(let i=0;i<305;i++){
      after=sample();
      if(!after.row.playA || after.time<before.time)break;
      before=after;
    }
    assert.equal(before.c.at,expected);
    if(loop)assert.deepEqual(after.c.from,before.c.sources);
  }
});

test('Sub-beat loops refresh the first window without retaining chains of older laps',()=>{
  const follower=deck(2,[{kind:'drop',time:.5,end:1.3,confidence:1}]);
  const {sample,clock}=setup(deck(.175),follower,{locked:false,every:16,fade:1});
  let prior=sample(),wraps=0,changes=0;
  for(let i=0;i<4000;i++){
    const next=sample();
    if(next.time<prior.time){
      wraps++;
      assert.notEqual(next.c.evidence,prior.c.evidence);
      assert.deepEqual(next.c.from,prior.c.sources);
      assert.equal(next.row.stemTail.length,1);
      assert.deepEqual(Object.keys(next.row.stemTail[0]).sort(),['beat','times']);
      const between=sample(clock.interpolate(prior.row,next.row,.99));
      assert.equal(between.c.evidence,prior.c.evidence);
      if(next.c.section!==prior.c.section)changes++;
    }else assert.equal(next.c.evidence,prior.c.evidence);
    prior=next;
  }
  assert(wraps>=220 && changes>=35);
});

for(const locked of [true,false])test('Independent follower loops hold the '+(locked?'locked':'free')+' decision until the next boundary',()=>{
  const follower=deck(1.687,[{kind:'drop',time:0,end:.6,confidence:.95}]);
  const {sample}=setup(deck(39),follower,{locked});
  let prior=sample(),wraps=0,changes=0;
  for(let i=0;i<3600;i++){
    const next=sample();
    if(next.c.at===prior.c.at){
      if(next.row.timeB<prior.row.timeB)wraps++;
      assert.equal(next.c.evidence,prior.c.evidence);
    }else{
      assert.deepEqual(next.c.from,prior.c.sources);
      const time=next.row.timeB-(next.beat-next.c.at)/2;
      assert.equal(next.c.section,time<.6?'drop':'flow');
      if(next.c.section!==prior.c.section)changes++;
    }
    prior=next;
  }
  assert(wraps>=15 && changes>=12);
});
