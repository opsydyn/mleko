// Fast-forward the production clock and Blood routing with independent
// synthetic section grids. No audio rendering or wall-clock timing claims.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';
import {createConductorReader} from '../src/carbon-conductor.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';

const file=name=>new URL('../'+name,import.meta.url);
const engine=await makeEngine(readFileSync(file('dist/mleko.wasm')),{events:[],kicks:[]});
const base=readFileSync(file('Conductor.mleko'),'utf8').replace(/^ *(phrase|pair|timbre|harmony|pace)\(.*\)$/gm,'');
assert(engine.compile(base).ok);
function deck(duration,bpm,origin){
  engine.setStructure({duration,events:[],grid:{origin,bpm,confidence:1,changes:[]}});
  const markers=['breakdown','buildup','drop'].map((kind,i)=>({kind,time:i*duration/3,confidence:1}));
  const grid={...engine.styleTimeline(),markers,reliable:true};
  const split={at:t=>t<duration/2?[.4,.8,.2,.7]:[.8,.3,.9,.2]};
  return {grid,duration,split,time:0,loop:true,playing:true,speed:1};
}
// At 120 BPM a beat lasts half a second. Calculate the expected
// equal-power curve on either side of each wrap independently from the
// native decision. Very short final intervals have faster ramps.
function expected(sources,target,time,start,end,fade){
  const u=Math.max(0,Math.min(1,(time-start)/Math.min(end-start,fade*.5)));
  const p=u*u*(3-2*u);
  const w=Array(8).fill(0);
  for(let i=0;i<4;i++){
    const a=sources[i],b=target[i];
    assert(a!==2 && b!==2); // This fixture requests only A, B and rest.
    if(a===b){if(a!==3)w[4*a+i]=1;continue;}
    if(a!==3)w[4*a+i]=Math.cos(p*Math.PI/2);
    if(b!==3)w[4*b+i]=Math.sin(p*Math.PI/2);
  }
  return w;
}
const results=[];
for(const master of [0,1])for(const [duration,every,fade] of [[24.123,16,16],[3.001,2,.5],[22.511,3,1]]){
  const origin=every===2?0:.087;
  const leader=deck(duration,120,origin),follower=deck(13.03,133,.097);
  const decks=master?[follower,leader]:[leader,follower];
  const source=master?carbonSyntax(base).setMaster('dusk','dawn'):base;
  const plan=engine.compile(carbonSyntax(source).setConduct({every,fade}));
  assert(plan.ok,plan.message);
  const clock=createCarbonClock(engine.carbon,plan,decks);
  const reader=createConductorReader(engine.carbon,decks);
  let prior,weights,last=0,wraps=0,changed=0,maxSeamStep=0,curveError=0,history=0,tail=0;
  for(let j=0;j<180000;j++){
    const row=clock.next(),time=master?row.timeB:row.timeA,beat=leader.grid.beatAt(time);
    assert.equal(row.reason,'locked');
    const c=reader(plan,row.timeA,row.timeB,beat,row);
    const wrap=time<last;
    if(wrap || prior && prior.at!==c.at){
      assert.deepEqual(c.from,prior.sources);
      if(wrap)wraps++;
      if(c.sources.some((s,k)=>s!==prior.sources[k]))changed++;
    }else if(prior)assert.equal(c.evidence,prior.evidence);
    // Evaluate actual native gains on both sides of each seam.
    if(wrap || duration-time<.025){
      const s=engine.carbon.stemFrame([1,1,1,1,1,1,1,1],plan,beat,true,c).scene.weights;
      if(wrap){
        maxSeamStep=Math.max(maxSeamStep,...s.map((w,k)=>Math.abs(w-weights[k])));
        const left=expected(prior.from,prior.sources,last,origin+prior.at*.5,duration,fade);
        const right=expected(prior.sources,c.sources,time,0,duration,fade);
        for(let i=0;i<8;i++)curveError=Math.max(curveError,
          Math.abs(weights[i]-left[i]), Math.abs(s[i]-right[i]));
      }
      weights=s;
    }
    history=Math.max(history,row.stemBeats.length);
    tail=Math.max(tail,row.stemTail?.length??0);
    last=time;
    prior=c;
  }
  assert(wraps>=70 && changed>30 && history<=33 && tail<=17 && curveError<1e-8 && maxSeamStep<.30);
  results.push({master:'AB'[master],seconds:1800,duration,every,fade,wraps,changed,maxSeamStep,curveError,history,tail});
  console.log(results.at(-1));
}
writeFileSync(file('evidence/conductor-laps.json'),JSON.stringify(results,null,2)+'\n');
