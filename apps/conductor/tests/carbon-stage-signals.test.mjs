import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';
import {createStageSignals} from '../src/carbon-stage-signals.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const check=src=>{
  const plan=core.check(src);
  assert(plan.ok,plan.message);
  return plan;
};
const stage=read('Stage.mleko').toString(),relay=read('StageRelay.mleko').toString();
const demo=check(stage);
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' expected '+b);
const deck={playing:true,beat:1,bpm:120};
const stopped={...deck,playing:false};
function snapshot(plan,a=deck,b=deck,extra={}){
  return {...core.frame({a,b,handoff:extra.handoff},plan),a,b,...extra};
}

test('Stage reads independent deck analyses, section envelopes and native mix reactions',async()=>{
  const signals=createStageSignals(core);
  const plan=check(stage.replaceAll('dawn','left').replaceAll('dusk','right'));
  const decks=[];
  for(const [i,hz] of [70,8000].entries()){
    const samples=Float32Array.from({length:96000},(_,n)=>n<24000?0:.3*Math.sin(2*Math.PI*n*hz/48000));
    const scan=await engine.scanDeck(i,{length:samples.length,sampleRate:48000,numberOfChannels:1,getChannelData:()=>samples});
    const grid={...scan.gridFor(plan.decks[i],plan),performance:[{kind:i?'breakdown':'drop',time:.5,end:1.75}]};
    decks.push(scan.signals(grid,i ? .98 : .56,true));
  }
  const [a,b]=decks,frame=snapshot(plan,a,b),{values,params}=signals.read(plan,frame,10);
  assert.equal(Object.keys(values).length,37);
  assert.deepEqual(Object.keys(values).sort(),[...core.projectionSources(plan)].sort());
  for(const [name,d] of [['left',a],['right',b]]){
    assert(d.energy>0);
    for(const port of ['energy','bass','air','hit'])near(values[name+'.'+port],d[port]);
    for(const section of ['buildup','drop','breakdown'])
      near(values[name+'.'+section],d.section===section?d.sectionAmount:0);
  }
  assert(values['left.drop']>0&&values['left.drop']<1);
  assert.equal(values['right.breakdown'],1);
  assert.equal(values['left.sub'],0);
  near(values['mix.position'],frame.mix);
  for(const field of ['pull','scatter','flash'])near(values['mix.'+field],frame[field]);
  near(params['silk.fold'],a.bass*.92);
  near(params['ring.twist'],b.air*.86);
  near(params['ring.bend'],frame.pull*.78);
  near(params['ring.abstract'],frame.scatter*.85);
  near(params['backdrop.q13'],b.hit*.92);
  // A stopped source retains its sample position, but contributes no readings.
  const paused=signals.read(plan,snapshot(plan,{...a,playing:false},b),20);
  for(const key in paused.values)if(key.startsWith('left.'))assert.equal(paused.values[key],0,key);
  assert.equal(paused.params['silk.fold'],0);
  near(paused.params['ring.twist'],params['ring.twist']);
});

test('Stem sources use post-routing levels, including duck, mute and solo, independently of motion',()=>{
  const signals=createStageSignals(core);
  const plan=check(stage.replace('counterpoint(enabled: true)','counterpoint(enabled: false)')
    .replace('dawn.drums, gain: 1, motion: sparks','dawn.drums, gain: 0.5, motion: none')
    .replace(/(stem\(dawn\.bass, .*mute: )false/,'$1true')
    .replace(/(stem\(dusk\.harmony, .*solo: )false/,'$1true'));
  const levels=[.8,.6,.4,.2,.1,.3,.5,.7];
  const stems={levels,...core.stemFrame(levels,plan)};
  const a={...deck,bass:.85},b={...deck,bass:.29};
  const {values,params}=signals.read(plan,snapshot(plan,a,b,{stems}),0);
  near(values['dawn.bass'],.85);
  near(values['dawn.sub'],0);
  near(values['dawn.vocals'],.8);
  near(values['dawn.drums'],.3);
  near(stems.lights[1],0);
  near(params['ring.ripple'],.3);
  near(values['dusk.harmony'],.7*(1-.8*.35));
  near(params['silk.width'],values['dusk.harmony']);
  for(const role of ['vocals','drums','sub'])assert.equal(values['dusk.'+role],0);
  const dry=signals.read(plan,snapshot(plan,a,stopped,{stems}),5);
  assert.equal(dry.params['silk.width'],0);
  const plain=check(read('Cue.mleko').toString());
  assert.deepEqual(signals.read(plain,snapshot(plain),10).params,{});
});

test('A Conductor decision changes incoming stem signals at the same beat as the gains',()=>{
  const levels=Array(8).fill(.9),signals=createStageSignals(core);
  const evidence=section=>({confidence:1,section,levels:levels.slice(0,4),peaks:levels.slice(0,4)});
  const choice=core.conduct(demo,4,[evidence('drop'),evidence('flow')]);
  assert.equal(choice.sources[1],0);
  const read=elapsed=>{
    const decision={from:[1,1,1,1],to:choice.sources,elapsed};
    const stems={levels,...core.stemFrame(levels,demo,4+elapsed,true,decision)};
    return signals.read(demo,snapshot(demo,deck,deck,{stems}),elapsed*500);
  };
  near(read(0).params['ring.ripple'],0);
  const mid=read(demo.conduct.fade/2).values;
  near(mid['dawn.drums']**2+mid['dusk.drums']**2,.9**2);
  near(read(demo.conduct.fade).params['ring.ripple'],.9);
});

test('Only confident changes in the heard key retrigger the harmonic envelope',()=>{
  const signals=createStageSignals(core);
  const plan=check(stage.replace('by: gesture.cue','by: key.change'));
  const sample=(now,keyA,keyB,confidence=1)=>{
    const tracks=[keyA,keyB].map(key=>({playing:true,time:0,grid:{keys:[{time:0,key,confidence}]}}));
    const harmony=core.harmonic.at(plan,tracks,'free');
    return signals.read(plan,snapshot(plan,deck,deck,{harmony}),now);
  };
  const first=sample(10,0,2);
  near(first.values['key.tension'],2/3);
  near(first.params['ring.morph'],.95*2/3);
  near(first.params['ring.scatter'],0);
  near(sample(20,0,1).values['key.change'],0); // both followers resolve to C
  near(sample(50,2,1).values['key.change'],1);
  near(sample(500,2,1).params['ring.scatter'],.5);
  near(sample(950,2,1).values['key.change'],0);
  assert.equal(signals.active,false);
  near(sample(960,4,6,.2).values['key.change'],0);
  near(sample(970,6,8).values['key.change'],0);
  near(sample(980,8,10).values['key.change'],1);
  signals.reset();
  near(sample(990,2,1).values['key.change'],0);
});

test('Manual pitch trims from stopped decks never open the active deck’s visual morph',()=>{
  const signals=createStageSignals(core);
  const harmony={shiftA:3,shiftB:-1,outputA:3,outputB:0,a:{confidence:1},b:{confidence:1}};
  for(const [a,b,expected] of [[stopped,deck,1/3],[deck,stopped,1],[stopped,stopped,0]]){
    const frame=snapshot(demo,a,b,{harmony});
    near(signals.read(demo,frame,0).values['key.tension'],expected);
  }
});

test('Independent gesture pulses decay while paused, retrigger and reset without leaking into previews',()=>{
  const live=createStageSignals(core),preview=createStageSignals(core);
  const frame=snapshot(demo,stopped,stopped),get=now=>live.read(demo,frame,now);
  for(const gesture of ['cue','fader','loop','jog']){
    live.reset();
    live.strike(gesture,100);
    assert.equal(live.active,true);
    const start=get(100);
    assert.equal(start.values['gesture.'+gesture],1);
    assert.equal(start.params['ring.scatter'],Number(gesture==='cue'));
    assert.equal(preview.read(demo,frame,100).values['gesture.'+gesture],0);
    near(get(375).values['gesture.'+gesture],.5);
    live.strike(gesture,380);
    assert.equal(get(380).values['gesture.'+gesture],1);
    assert.equal(get(930).values['gesture.'+gesture],0);
    assert.equal(live.active,false);
  }
  live.strike('cue',1000);
  live.strike('loop',1275);
  const both=get(1275);
  near(both.values['gesture.cue'],.5);
  near(both.values['gesture.loop'],1);
  live.reset();
  assert.equal(live.active,false);
  assert.equal(get(1280).params['ring.scatter'],0);
  assert.throws(()=>live.strike('unknown',1300),RangeError);
});

// Build two independently timed clips with a single reachable drop pair.
// Advance the actual handoff clock through ownership transfer in both directions.
for(const from of [0,1])test('Stage Relay follows incoming stem weights through landing from deck '+('AB'[from]),()=>{
  const plan=check(from?relay.replace('master: dawn','master: dusk')
    .replace('lock(dusk, to: dawn','lock(dawn, to: dusk')
    .replace('transition(dawn, to: dusk','transition(dusk, to: dawn'):relay);
  const signals=createStageSignals(core);
  const tracks=[0,1].map(i=>{
    const duration=60,bpm=i?118:125;
    engine.setStructure({duration,events:[],grid:{bpm,origin:0,changes:[],confidence:1}});
    const grid={...engine.styleTimeline(plan),duration,reliable:true};
    const marker=i===from?24:27;
    grid.sections=[{kind:'drop',confidence:1,time:grid.secondsAt(marker)}];
    grid.markers=core.arrangement.markers(grid,duration,plan,i);
    grid.keys=core.harmonic.bind(grid,duration,[{time:0,key:i*2,confidence:1}],plan,i);
    const split={at:()=>[.5,.6,.7,.8]};
    return {duration,split,grid,time:0,playing:true,speed:1,loop:false};
  });
  const clock=createCarbonClock(core,plan,tracks);
  const seen=new Set(),roles=['vocals','drums','bass','harmony'];
  const touched=new Set();
  for(let tick=0;tick<1800;tick++){
    const {handoff,harmony}=clock.next();
    const {schedule,beat,weights}=handoff.relay;
    seen.add(handoff.phase);
    const levels=tracks.flatMap(t=>t.split.at());
    const routed=core.relayFrame(plan,levels,schedule,beat);
    const stems={levels,gains:routed.gains,relay:{weights:routed.weights}};
    const frame=snapshot(plan,deck,deck,{handoff,harmony,stems});
    const {values,params}=signals.read(plan,frame,tick*10);
    // During pause/preview only the clock has weights.
    const preview=signals.read(plan,{...frame,stems:undefined},tick*10);
    assert.deepEqual(preview.params,params);
    near(values['key.tension'],handoff.tension);
    near(params['ring.bend'],.85*handoff.tension);
    near(params['ring.abstract'],.7*handoff.progress);
    for(const [j,role] of roles.entries()){
      const expected=weights[(1-from)*4+j];
      near(values['handoff.'+role],expected);
      if(expected>0&&expected<1)touched.add(role);
    }
    near(params['silk.width'],.96*values['handoff.vocals']);
    near(params['silk.fold'],.89*values['handoff.drums']);
    near(params['ring.twist'],.84*values['handoff.harmony']);
    near(params['ring.morph'],values['handoff.bass']);
    if(handoff.phase==='landed'){
      assert.equal(handoff.leader,1-from);
      for(const role of roles)near(values['handoff.'+role],1);
      break;
    }
  }
  assert.deepEqual([...seen],['waiting','mixing','landed']);
  assert.deepEqual(touched,new Set(roles));
  const resumed=signals.read(demo,snapshot(demo),20000);
  for(const role of [...roles,'progress'])near(resumed.values['handoff.'+role],0);
});
