import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon, harmonic=core.harmonic;
const source=read('Harmony.mleko').toString().replace(/^\s*pace\(.*\)$/gm,'');
const score=(text=source)=>{
  const plan=engine.compile(text);
  assert(plan.ok,plan.message);
  return plan;
};
const add=rules=>score(source.replace('    at(0beat',rules+'\n    at(0beat'));
const reverse=source.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk');
const observation=(key,confidence=1)=>({key,confidence});

// Find legal destination tonics from their key signatures, then measure
// the shortest path to each. A tritone can go either way; prefer down.
function expected(lead,follow,mode,limit){
  const root=lead%12,same=(lead<12)===(follow<12);
  if(!same&&mode==='exact')return {status:'mode',shift:0};
  const destinations=same?[[root,'exact']]:[[root+(lead<12?-3:3),'relative']];
  if(same&&mode==='compatible')destinations.push([root-7,'fifth'],[root+7,'fifth']);
  const moves=destinations.map(([pitch,status])=>({shift:(pitch-follow+42)%12-6,status}));
  moves.sort((a,b)=>Math.abs(a.shift)-Math.abs(b.shift)||a.shift-b.shift);
  return Math.abs(moves[0].shift)<=limit?moves[0]:{status:'limit',shift:0};
}

test('Blood chooses the nearest legal key across all 8,064 key, mode and cap combinations',()=>{
  for(const mode of ['compatible','exact'])for(let limit=0;limit<=6;limit++){
    const rule=score(source.replace('mode: compatible','mode: '+mode).replace('3st',limit+'st')).harmony;
    for(let lead=0;lead<24;lead++)for(let follow=0;follow<24;follow++){
      const actual=harmonic.decide(rule,observation(lead),observation(follow));
      assert.deepEqual(actual,expected(lead,follow,mode,limit),[lead,follow,mode,limit].join('/'));
      const output=harmonic.transpose(follow,actual.shift);
      assert.equal(output<12,follow<12);
      assert.equal(output%12,(follow+12+actual.shift)%12);
    }
  }
});

test('Missing evidence and weak estimates on either side suppress tuning, even on compatible pairs',()=>{
  const rule=score().harmony;
  for(const flip of [false,true]){
    const decide=(value,policy=rule)=>harmonic.decide(policy,...(flip?[observation(0),value]:[value,observation(0)]));
    assert.deepEqual(decide(observation(-1,0),{...rule,confidence:0}),{status:'unknown',shift:0});
    assert.deepEqual(decide(observation(2,.54999)),{status:'weak',shift:0});
    assert.deepEqual(decide(observation(2,.55)),{status:'exact',shift:flip?-2:2});
    for(const malformed of [observation(-2),observation(24),observation(1.5),
      observation(NaN),observation(1,NaN),observation(1,1.01)])assert.throws(()=>decide(malformed),RangeError);
    for(const limit of [-1,2.1,7,Infinity])assert.throws(()=>decide(observation(2),{...rule,limit}),RangeError);
  }
});

// The production adaptive timeline converts source beats into seconds.
// Each row is [beat, key, confidence], with the first key active from start.
function deck(plan,index,rows,{bpm=120,origin=0,changes=[],duration=48,reliable=true,...state}={}){
  engine.setStructure({duration,events:[],grid:{bpm,origin,changes,confidence:1}});
  const grid={...engine.styleTimeline(plan),duration,reliable};
  const evidence=rows.map(([beat,key,confidence=1])=>({
    time:beat===0?0:grid.secondsAt(beat),key,confidence
  }));
  if(plan.harmony)grid.keys=harmonic.bind(grid,duration,evidence,plan,index);
  return {grid,time:0,duration,speed:1,playing:true,loop:false,...state};
}
const clock=(plan,...tracks)=>createCarbonClock(core,plan,tracks);
const seek=(track,beat)=>({...track,time:track.grid.secondsAt(beat)});
const shifts=row=>[row.harmony.shiftA,row.harmony.shiftB];

test('Manual, none and auto markers resolve on source beats across tempo changes and a nonzero origin',()=>{
  const plan=add([
    'key(dusk, at: 9beat, value: auto)',
    'key(dawn, at: 5beat, value: G_minor)',
    'key(dusk, at: 0beat, value: F_major)',
    'key(dusk, at: 5beat, value: none)',
    'key(dusk, at: 6beat, value: auto)',
    'key(dusk, at: 7beat, value: Ab_minor)',
    'key(dusk, at: 40beat, value: B_minor)'
  ].join('\n'));
  const options={origin:.25,changes:[{time:2.25,bpm:60}],duration:15};
  const a=deck(plan,0,[[0,0]],options);
  const b=deck(plan,1,[[0,4],[3,2],[5.5,11,.8],[8,1,.6]],options);
  assert(Object.isFrozen(b.grid.keys)&&b.grid.keys.every(Object.isFrozen));
  assert.deepEqual(b.grid.keys.map(k=>[k.time,k.key,k.manual,k.confidence]),[
    [0,5,true,1],[3.25,-1,true,1],[4.25,11,false,.8],[5.25,20,true,1],[7.25,1,false,.6]
  ]);
  const at=time=>clock(plan,{...a,time},{...b,time}).next().harmony;
  assert.equal(at(0).b.key,5);
  assert.equal(at(3.249).b.key,5);
  const gap=at(3.25);
  assert.equal(gap.a.key,19);
  assert.equal(gap.b.key,-1);
  assert.equal(gap.status,'unknown');
  assert.equal(gap.outputB,-1);
  assert.equal(at(4.249).b.manual,true);
  assert.equal(at(4.25).b.key,11);
  assert.equal(at(5.25).b.key,20);
  assert.equal(at(7.25).b.manual,false);
  assert.equal(at(7.25).b.key,1);
});

test('Changes are quantized to the leader interval after seeks and a lead swap at different tempos',()=>{
  for(const text of [source,source.replace('change: 4beat','change: 8beat'),reverse]){
    const plan=score(text);
    const a=deck(plan,0,[[0,0]]),b=deck(plan,1,[[0,2],[6.25,11]],{bpm:90});
    // B starts one source beat ahead. Its change at 6.25 therefore
    // belongs to A's beat 5.25. With B in front its own grid governs.
    const boundary=plan.master?7:plan.harmony.change;
    for(const beat of [9,0,boundary-.001,boundary,5.75,1]){
      const row=clock(plan,seek(a,beat),seek(b,beat+1)).next();
      assert.equal(row.reason,'locked');
      assert.equal(row.harmony.leader,plan.master);
      assert(row.harmony.quantized);
      const after=beat>=boundary;
      assert.deepEqual(shifts(row),plan.master?[after?-1:2,0]:[0,after?1:-2]);
      assert.equal(row.harmony.outputA,row.harmony.outputB);
    }
  }
});

test('Confidence loss, silence and manual releases bypass the interval centre immediately',()=>{
  const plan=add('key(dusk, at: 3beat, value: D_major)\nkey(dusk, at: 4beat, value: auto)');
  const a=deck(plan,0,[[0,0]]);
  const b=deck(plan,1,[[0,2],[2.25,2,.54],[2.5,-1,0],[3.5,11,.4],[4.25,11,.8]]);
  const k=clock(plan,seek(a,2),seek(b,2));
  for(const [status,shift] of [['exact',-2],['weak',0],['unknown',0],['unknown',0],
    ['exact',-2],['exact',-2],['exact',-2],['exact',-2],['weak',0],['exact',1]]){
    const row=k.next(.125);
    assert.equal(row.harmony.status,status);
    assert.deepEqual(shifts(row),[0,shift]);
  }
});

test('Either deck looping reacquires the opening key and never carries the old shift over the seam',()=>{
  const plan=score();
  for(const index of [0,1]){
    const tracks=[0,1].map(i=>i===index
      ?deck(plan,i,[[0,2],[4,11]],{time:3.99,duration:4,loop:true})
      :deck(plan,i,[[0,0]],{time:3.99}));
    const k=clock(plan,...tracks);
    assert.deepEqual(shifts(k.next()),index?[0,1]:[0,-1]);
    assert.deepEqual(shifts(k.next()),index?[0,-2]:[0,2]);
  }
});

test('A phrase splice selects the new source key in the same clock row',()=>{
  const plan=add('cue(dawn.drop, at: 24beat)\ncue(dusk.drop, at: 32beat)');
  const a=deck(plan,0,[[0,0]]),b=deck(plan,1,[[0,2],[12,11]]);
  const k=clock(plan,a,b);
  let cuts=0;
  for(let i=0;i<=48;i++){
    const row=k.next(.25);
    if(row.phrase.cut){
      assert.equal(row.phrase.cut.by,8);
      assert(row.timeA<6 && row.timeB>6);
      cuts++;
    }
    assert.deepEqual(shifts(row),[0,cuts?1:-2]);
  }
  assert.equal(cuts,1);
});

test('No trustworthy pulse leaves pitch matching live on source time with independent playback rates',()=>{
  const plan=score();
  const a=deck(plan,0,[[0,0]],{speed:.95});
  const b=deck(plan,1,[[0,2],[3,11]],{bpm:90,reliable:false,speed:1.1});
  for(const beat of [2.999,3]){
    const row=clock(plan,a,seek(b,beat)).next();
    assert.equal(row.reason,'pulse');
    assert.equal(row.harmony.quantized,false);
    assert.deepEqual([row.rateA,row.rateB],[.95,1.1]);
    assert.deepEqual(shifts(row),[0,beat<3?-2:1]);
  }
  const missing=clock(plan,{...a,grid:null},b).next();
  assert.equal(missing.harmony.status,'unknown');
  assert.deepEqual(shifts(missing),[0,0]);
});

test('Solo, natural end, disabled policies and scores without harmony leave both sources unshifted',()=>{
  for(const text of [source,source.replace('enabled: true','enabled: false'),
    source.replace('4beat, enabled: true','4beat, enabled: false'),read('Lock.mleko').toString()]){
    const plan=score(text);
    const a=deck(plan,0,[[0,0]]),b=deck(plan,1,[[0,2]],{duration:1,time:.99});
    if(!plan.harmony){
      assert.equal(clock(plan,a,b).next().harmony,undefined);
      continue;
    }
    if(text===source){
      for(const solo of [clock(plan,{...a,playing:false},b),clock(plan,a,{...b,playing:false})]){
        const row=solo.next();
        assert.equal(row.harmony.status,'solo');
        assert.deepEqual(shifts(row),[0,0]);
      }
      const k=clock(plan,{...a,time:.99},b);
      assert.deepEqual(shifts(k.next()),[0,-2]);
      assert.equal(k.next().harmony.status,'solo');
      assert.deepEqual(shifts(k.next()),[0,0]);
    }else{
      const row=clock(plan,a,b).next();
      assert.equal(row.harmony.status,'off');
      assert.deepEqual(shifts(row),[0,0]);
    }
  }
});

test('Quantization never jumps across a brief override, silence or weak segment in either direction',()=>{
  const base=source.replace('change: 4beat','change: 8beat');
  for(const start of [2,5])for(const barrier of ['none','F_major','weak','silence']){
    // The centre of the interval at beat four is on the opposite side of
    // the interruption. It must neither anticipate B nor bring back D.
    const manual=barrier==='none'||barrier==='F_major';
    const plan=score(manual?base.replace('    at(0beat',
      '    key(dusk, at: '+start+'beat, value: '+barrier+')\n'+
      '    key(dusk, at: '+(start+1)+'beat, value: auto)\n    at(0beat'):base);
    const rows=[[0,2]];
    if(!manual)rows.push(barrier==='weak'?[start,2,.2]:[start,-1,0]);
    rows.push([start+(manual ? .5 : 1),11]);
    const a=deck(plan,0,[[0,0]]),b=deck(plan,1,rows);
    const at=beat=>clock(plan,seek(a,beat),seek(b,beat)).next();
    assert.deepEqual(shifts(at(start-.25)),[0,-2]);
    assert.deepEqual(shifts(at(start+1)),[0,1]);
  }
});
