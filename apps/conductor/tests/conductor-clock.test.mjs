import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';
import {createConductorReader,createConductorHistory} from '../src/carbon-conductor.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const base=read('Conductor.mleko').toString().replace(/^ *(phrase|pair|timbre|harmony)\(.*\)$/gm,'');
function compile(text=base) {
  const plan=engine.compile(text);
  assert(plan.ok,plan.message);
  return plan;
}
function track(deck,drift=false) {
  const duration=2300,bpm=drift?(deck?146:108):120;
  const changes=drift?Array.from({length:112},(_,j)=>({time:(j+1)*20,bpm:bpm+(deck?-.25:.25)*(j+1)})):[];
  engine.setStructure({duration,events:[],grid:{origin:0,bpm,changes,confidence:1}});
  const grid={...engine.styleTimeline(),reliable:true,sections:[]};
  const split={samples:0,at(t){
    this.samples++;
    assert(t>=0 && t<duration);
    const strong=(Math.floor(t/3)%2)===deck;
    return strong?[.9,.05,.07,.96]:[.04,.93,.96,.07];
  }};
  return {grid,split,duration,time:0,playing:true,loop:false,speed:1};
}

for(const master of [0,1])test('Conductor holds decisions through 30 minutes of simulated drift with '+(master?'B':'A')+' leading',t=>{
  const every=master?3:16;
  const src=master?carbonSyntax(base).setMaster('dusk','dawn'):base;
  const plan=compile(carbonSyntax(src).setConduct({every,fade:.75}));
  const decks=[track(0,true),track(1,true)];
  const clock=createCarbonClock(engine.carbon,plan,decks);
  const decide=createConductorReader(engine.carbon,decks);
  let old, switches=0,decisions=0,peakHistory=0;
  for(let i=0;i<180000;i++){
    const r=clock.next();
    assert.equal(r.reason,'locked');
    const beat=decks[master].grid.beatAt(master?r.timeB:r.timeA);
    const c=decide(plan,r.timeA,r.timeB,beat,r);
    peakHistory=Math.max(peakHistory,r.stemBeats.length);
    assert.equal(c.at,every*Math.floor((beat+1e-8)/every));
    if(c.at!==old?.at){
      decisions++;
      if(old){
        assert.equal(c.at,old.at+every);
        assert.deepEqual(c.from,old.sources);
        if(c.sources.some((v,k)=>old.sources[k]!==v))switches++;
      }
    }else{
      assert.equal(c.evidence,old.evidence);
      assert.equal(c.sources,old.sources);
    }
    if(i%25===0){
      const {scene}=engine.carbon.stemFrame(Array(8).fill(1),plan,beat,true,c);
      for(let k=0;k<4;k++)assert(Math.abs(Math.hypot(scene.weights[k],scene.weights[k+4])-1)<1e-12);
    }
    old=c;
  }
  assert.equal(peakHistory,33);
  assert(switches>20 && decisions>180);
  for(const deck of decks)assert(deck.split.samples<=192*decisions);
  t.diagnostic(JSON.stringify({master,every,decisions,switches,peakHistory}));
});

test('Source windows remain stable across a phrase jump, live interval changes and a loop',()=>{
  const decks=[track(0),track(1)],plan=compile();
  decks[1].grid.sections=[{kind:'drop',time:8,confidence:.94}];
  const capture=createConductorHistory(0,decks);
  const read=createConductorReader(engine.carbon,decks);
  function sample(beat,offset,p=plan){
    const r={timeA:beat/2,timeB:(beat+offset)/2,shift:offset,rateA:1,rateB:1,playA:true,playB:true};
    capture(r);
    return read(p,r.timeA,r.timeB,beat,r);
  }
  const first=sample(0,0);
  assert.equal(first.section,'flow');
  assert.equal(sample(1,16).evidence,first.evidence);
  const second=sample(2,16);
  assert.equal(second.section,'drop');
  assert.deepEqual(second.from,first.sources);
  assert.equal(sample(3,0).evidence,second.evidence);
  const updated=sample(3.2,0,compile(carbonSyntax(base).setConduct({every:1})));
  assert.equal(updated.section,'flow');
  assert.deepEqual(updated.from,second.sources);
  const loop=sample(0,0);
  assert.deepEqual(loop.sources,first.sources);
  assert.deepEqual(loop.from,loop.sources);
});

test('Random access, weak section candidates and seek previews obey the score',()=>{
  const decks=[track(0),track(1)];
  decks[0].grid.candidates=[{kind:'breakdown',time:10,end:12,confidence:.48}];
  const decide=createConductorReader(engine.carbon,decks);
  const p=compile(),sensitive=compile(carbonSyntax(base).setConduct({confidence:.45}));
  assert.equal(decide(p,10.5,5.5,21).section,'flow');
  const c=decide(sensitive,10.5,5.5,21);
  assert.equal(c.section,'breakdown');
  assert.deepEqual(c.sources.slice(1,3),[3,3]);
  assert.equal(decide(sensitive,12,7,24).section,'flow');
  assert.deepEqual(decide(sensitive,10.5,5.5,21),c);
  // A seek into a long interval has no previous scheduled row. Compute
  // two projected windows just once, even while the display is polling.
  const extended=compile(carbonSyntax(base).setConduct({every:16}));
  const capture=createConductorHistory(0,decks);
  const samples=decks[0].split.samples;
  for(let i=0;i<100;i++){
    const r={timeA:31+i/100,timeB:26+i/100,shift:-10,rateA:1,rateB:1,playA:true,playB:true};
    capture(r);
    const x=decide(extended,r.timeA,r.timeB,2*r.timeA,r);
    assert.equal(x.at,48);
  }
  assert.equal(decks[0].split.samples-samples,384);
});
