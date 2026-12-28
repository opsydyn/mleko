import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const source=read('Handoff.mleko').toString().replace(/^\s*pace\(.*\)$/gm,'');
const reverse=source.replace('master: dawn','master: dusk')
  .replace('lock(dusk, to: dawn','lock(dawn, to: dusk')
  .replace('transition(dawn, to: dusk','transition(dusk, to: dawn');
const score=(text=source)=>{
  const plan=engine.compile(text);
  assert(plan.ok,plan.message);
  return plan;
};
const add=rules=>score(source.replace('    at(0beat',rules+'\n    at(0beat'));
const near=(value,target,epsilon=1e-8)=>assert(Math.abs(value-target)<epsilon, value+' expected '+target);
const rank=(plan,decks)=>core.handoff.rank(core,plan,decks);
const clock=(plan,decks,resume)=>createCarbonClock(core,plan,decks,resume);
const drop=(beat,confidence=1,kind='drop')=>({beat,kind,confidence});

// Each deck uses the production beat/time conversion, section overrides
// and tonal map. Inputs are expressed in source beats for independent grids.
function deck(plan,i,{
  bpm=120,changes=[],duration=50,at=0,events=[drop(i===plan.master?24:28)],
  keys=[[0,i?2:0]],reliable=true,...state
}={}){
  engine.setStructure({duration,events:[],grid:{bpm,origin:0,changes,confidence:1}});
  const grid={...engine.styleTimeline(plan),duration,reliable};
  grid.sections=events.map(e=>({...e,time:grid.secondsAt(e.beat)}));
  grid.markers=core.arrangement.markers(grid,duration,plan,i);
  grid.keys=core.harmonic.bind(grid,duration,keys.map(([beat,key,confidence=1])=>
    ({time:grid.secondsAt(beat),key,confidence})),plan,i);
  return {grid,time:grid.secondsAt(at),duration,speed:1,playing:true,loop:false,...state};
}
const pair=(plan,a,b)=>[deck(plan,0,a),deck(plan,1,b)];
const beats=(decks,row)=>[decks[0].grid.beatAt(row.timeA),decks[1].grid.beatAt(row.timeB)];

test('A later section can win on the strength of its full overlap, including a future key change',()=>{
  const plan=score();
  const a={events:[drop(17,.7),drop(30,.99)]};
  // Both arrivals on B are in D major. Its first approach is mostly in a
  // different mode outside the shift cap, so prefer the second approach.
  const b={events:[drop(17),drop(31)],keys:[[0,14],[15,2]]};
  const decks=pair(plan,a,b),offers=rank(plan,decks);
  assert.equal(offers.length,4);
  const best=offers[0];
  assert.deepEqual([best.leader,best.follower,best.start,best.interval],[30,31,14,-2]);
  near(best.fit,1);
  near(best.coverage,1);
  assert(offers.every((o,i)=>!i||o.score<=offers[i-1].score));
  assert(offers.filter(o=>o.follower===17).every(o=>o.fit<.25));
  const exact=score(source.replace('harmony: compatible','harmony: exact'));
  const strict=rank(exact,pair(exact,a,b));
  assert.equal(strict.length,2);
  assert(strict.every(o=>o.follower===31));
  assert.deepEqual(rank(plan,decks),offers);
  const row=clock(plan,decks).next();
  assert.equal(row.handoff.phase,'waiting');
  assert.deepEqual(row.handoff.options,offers);
  assert.deepEqual(row.handoff.pair,best);
  assert.deepEqual(row.phrase.next,best);
  assert.deepEqual(decks.map(d=>d.time),[0,0]);
  const earlier=rank(plan,pair(plan,{events:[drop(17),drop(30)]},{...b,keys:[[0,2]]}))[0];
  assert.deepEqual([earlier.leader,earlier.follower],[17,17]);
});

for(const [from,text] of [source,reverse].entries())test(
  'The clock hands over once from '+(from?'B to A':'A to B')+' without phase, tempo or tuning steps',()=>{
    const plan=score(text),to=1-from,interval=from?2:-2;
    const bpm=[112,134],decks=pair(plan,{bpm:bpm[0]},{bpm:bpm[1]});
    const c=clock(plan,decks);
    const stages=[];
    let prior,priorBeats,landing;
    for(let i=0;i<1700;i++){
      const row=c.next(),h=row.handoff,b=beats(decks,row);
      if(stages.at(-1)!==h.phase)stages.push(h.phase);
      const p=Math.min(1,Math.max(0,(b[from]-8)/16));
      const glide=p*p*(3-2*p);
      const shifts=[h.shiftA,h.shiftB],bass=[h.bassA,h.bassB];
      near(h.progress,p);
      near(h.mix,from?1-glide:glide);
      near(h.tempo,bpm[from]+(bpm[to]-bpm[from])*glide);
      near(h.tempo,row.rateA*bpm[0]);
      near(h.tempo,row.rateB*bpm[1]);
      near(b[to]-b[from],4);
      near(shifts[to]-shifts[from],interval);
      near(shifts[to],interval*(1-glide));
      near(bass[0]+bass[1],-18);
      if(p<.3)near(bass[from],0);
      if(p>.7)near(bass[to],0);
      if(prior){
        assert(Math.abs(h.tempo-prior.tempo)<.06);
        assert(Math.abs(h.shiftA-prior.shiftA)<.005);
        const step=b[from]-priorBeats[from];
        assert(step>0);
        near(step,(prior.tempo+h.tempo)/12000,1e-7);
      }
      assert.equal(h.leader,b[from]<24?from:to);
      assert.equal(row.harmony.leader,h.leader);
      if(h.phase==='landed'&&!landing)landing=row;
      prior=h;priorBeats=b;
    }
    assert.deepEqual(stages,['waiting','mixing','landed']);
    assert.equal(landing.phrase.next,null);
    assert.equal(landing.phrase.last.follower,28);
    assert(landing.handoff.elapsed<.025);
    near([landing.rateA,landing.rateB][to],1);
    near([landing.handoff.shiftA,landing.handoff.shiftB][to],0);
  });

test('The new lead keeps the overshoot when the same clock hop crosses both the cue and the old deck’s end',()=>{
  const plan=score();
  // Beat 24 arrives at 12.004 s. The old file ends two milliseconds
  // later, before the 12.010 s sample of the 100 Hz production clock.
  for(const loop of [false,true]){
    const bpm=119.96,decks=pair(plan,{bpm,duration:12.006,loop},{bpm});
    const c=clock(plan,decks);
    for(let i=0;i<1200;i++)c.next();
    const before=c.next(),after=c.next(),later=c.next();
    assert.equal(before.handoff.phase,'mixing');
    assert.equal(after.handoff.phase,'landed');
    assert.equal(after.handoff.leader,1);
    assert.equal(after.playB,true);
    assert.equal(after.playA,loop);
    near(after.timeB-before.timeB,.01);
    near(later.timeB-after.timeB,.01);
    near(after.handoff.elapsed,decks[1].grid.beatAt(after.timeB)-28);
    near(after.timeA,loop ? .004 : 12.006);
  }
});

test('Matched-key holding, a linear fader and blended bass remain independent of the tempo glide',()=>{
  const plan=score(source.replace('native_key','matched_key').replace('gradual','linear').replace('exchange','blend'));
  const c=clock(plan,pair(plan));
  for(const progress of [0,.25,.5,.75,1]){
    const row=c.next(progress===0?6:2);
    const h=row.handoff;
    near(h.progress,progress);
    near(h.mix,progress);
    near(h.shiftA,0);
    near(h.shiftB,-2);
    near(h.bassA,0);
    near(h.bassB,0);
  }
  const after=c.next();
  assert.equal(after.handoff.leader,1);
  near(after.handoff.shiftB,-2);
});

test('Visual tension follows the fader, resolve peaks on arrival and the timeline follows the new clock',()=>{
  const plan=score(),decks=pair(plan),c=clock(plan,decks);
  const frame=(row,mix=-1)=>{
    const [a,b]=beats(decks,row);
    return core.frame({a:{beat:a,playing:true},b:{beat:b,playing:true},handoff:row.handoff,mix},plan);
  };
  const start=c.next(8),middle=c.next(4),end=c.next(1.5);
  near(frame(start).mix,0);
  const halfway=frame(middle);
  near(halfway.mix,.5);
  near(halfway.pull,(plan.keys[0].pull+plan.transition.onTension.pull)/2);
  near(halfway.scatter,(plan.keys[0].scatter+plan.transition.onTension.scatter)/2);
  near(halfway.flash,0);
  near(frame(middle,.25).mix,.25);
  near(frame(middle,.25).autoMix,.5);
  const arrival=frame(end);
  near(arrival.cycleBeat,28%plan.cycle);
  near(arrival.gainA,0);
  near(arrival.gainB,plan.decks[1].trim);
  near(arrival.flash,plan.transition.onResolve.flash);
  near(arrival.merge,plan.transition.onResolve.merge);
  near(frame(c.next()).merge,0);
  // A preview must never permanently change the master on the wire.
  near(core.frame({a:{beat:3},b:{beat:6}},plan).cycleBeat,3);
  const plain=score(source.replace(/^\s*on transition\..*$/gm,''));
  const noCue=clock(plain,pair(plain));
  noCue.next(12);
  const neutral=core.frame({a:{beat:24},b:{beat:28},handoff:noCue.next().handoff},plain);
  near(neutral.flash,0);
  near(neutral.merge??0,0);
});

test('Uncertain evidence keeps original pitch and an explicit unpitched cue protects the entire overlap',()=>{
  for(const keys of [[],[[0,-1]],[[0,2,.54]],[[0,-1],[27,2]]]){
    const plan=score(),decks=pair(plan,{}, {keys});
    const [offer]=rank(plan,decks);
    assert(offer.coverage<.25);
    near(offer.interval,0);
    const c=clock(plan,decks);
    c.next(8);
    const h=c.next().handoff;
    near(h.shiftA,0);
    near(h.shiftB,0);
  }
  for(const at of [10,18,30]){
    const plan=add('key(dusk, at: '+at+'beat, value: none)\nkey(dusk, at: '+(at+1)+'beat, value: auto)');
    const [offer]=rank(plan,pair(plan));
    assert(offer.coverage>.9);
    assert.equal(offer.interval,at===18?0:-2);
  }
});

test('Section cues replace detections of the same type and the chosen arrival filters other sections',()=>{
  for(const kind of ['drop','breakdown','buildup']){
    const plan=score(source.replace('arrive: drop','arrive: '+kind).replace('    at(0beat',
      '    cue(dawn.'+kind+', at: 27beat)\n    cue(dusk.'+kind+', at: 33beat)\n    at(0beat'));
    const events=[drop(17,1,kind),drop(24,1,kind==='drop'?'buildup':'drop')];
    const offers=rank(plan,pair(plan,{events},{events}));
    assert.equal(offers.length,1);
    assert.equal(offers[0].manual,true);
    assert.deepEqual([offers[0].kind,offers[0].leader,offers[0].follower],[kind,27,33]);
  }
});

test('Out-of-range, low-confidence, missing and excluded arrivals cannot initiate a fade',()=>{
  const plan=score();
  for(const [a,b] of [
    [{events:[]},{}],[{events:[drop(15)]},{}],[{events:[drop(33)]},{}],
    [{},{events:[drop(30,.61)]}],[{},{events:[drop(61)]}],[{},{events:[drop(10)]}],
    [{bpm:60},{bpm:160}]
  ])assert.deepEqual(rank(plan,pair(plan,a,b)),[]);
  for(const rule of [plan,score(source.replace('pair(drop, weight: 1)','pair(drop, weight: 0)'))]){
    const tracks=rule===plan?pair(rule,{events:[]}):pair(rule);
    const c=clock(rule,tracks);
    for(let j=0;j<80;j++){
      const h=c.next(.25).handoff;
      assert.equal(h.phase,'searching');
      assert.equal(h.leader,0);
      assert.equal(h.pair,undefined);
      near(h.mix,0);
      near(h.shiftB,0);
    }
  }
});

test('The lookahead is refreshed as later cues enter range and resume preserves an active transfer',()=>{
  const plan=score(),decks=pair(plan,{events:[drop(42)]},{events:[drop(46)]});
  const c=clock(plan,decks);
  assert.equal(c.next(5.5).handoff.phase,'searching');
  assert.equal(c.next(11).handoff.phase,'waiting');
  const now=c.next(),h=now.handoff;
  assert.equal(h.phase,'mixing');
  const resume=clock(plan,decks.map((d,i)=>({...d,time:i?now.timeB:now.timeA})),h).next();
  assert.deepEqual(resume.handoff.pair,h.pair);
  near(resume.handoff.progress,h.progress);
  near(resume.handoff.shiftB,h.shiftB);
  near(resume.timeA,now.timeA);
  near(resume.timeB,now.timeB);
});

test('Bypassing any required lock, pausing one deck or losing its grid preserves the legacy transport',()=>{
  for(const start of ['lock(','phrase(','harmony(','transition(']){
    const at=source.indexOf(start);
    const plan=score(source.slice(0,at)+source.slice(at).replace('enabled: true','enabled: false'));
    assert(!core.handoff.ready(plan));
    const row=clock(plan,pair(plan)).next();
    assert.equal(row.handoff,undefined);
    assert.equal(row.reason,start==='lock('?'free':'locked');
  }
  const plan=score();
  for(const [options,state] of [[{playing:false},'armed'],[{reliable:false},'pulse']]){
    const row=clock(plan,pair(plan,{},options)).next();
    assert.equal(row.reason,state);
    assert.equal(row.handoff,undefined);
  }
});

test('A fade as long as the lookahead still starts when the boundary falls between 10 ms steps',()=>{
  const plan=score(source.replace('anticipate: 32beat','anticipate: 16beat'));
  const tracks=pair(plan,{bpm:127.35},{bpm:116.2}),performance=clock(plan,tracks);
  let row=performance.next(),firstMix;
  assert.equal(row.handoff.phase,'searching');
  for(let j=0;j<1600;j++){
    row=performance.next();
    if(!firstMix&&row.handoff.phase==='mixing')firstMix=row;
  }
  assert(firstMix);
  assert(firstMix.handoff.progress<.002);
  assert.equal(row.handoff.phase,'landed');
  assert.equal(row.handoff.leader,1);
});

test('Exact-key matching passes over mode conflicts without forcing the incoming deck',()=>{
  const plan=score(source.replace('harmony: compatible','harmony: exact'));
  const h=clock(plan,pair(plan,{}, {keys:[[0,14]]})).next().handoff;
  assert.equal(h.phase,'searching');
  assert.equal(h.mix,0);
  assert.equal(h.shiftB,0);
});

