import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createLockedTransport} from '../src/carbon-locked.mjs';
import {createScoreMonitor} from '../src/carbon-monitor.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const check=source=>{
  const plan=core.check(source);
  assert.ok(plan.ok,plan.message);
  return plan;
};
const source=read('Lock.mleko').toString().replace('enabled: true','enabled: false')
  .replace('    # Follow',`
    stem(dawn.vocals, gain: 0.6, motion: veil, depth: 0.85, mute: false, solo: false)
    gesture(dawn.vocals, 0beat, 0.3, hold)
    gesture(mix.position, 0beat, 0.25, hold)
    gesture(mix.volume, 0beat, 1, linear)
    gesture(mix.volume, 1beat, 0, hold)
    gesture(ring.morph, 0beat, 0.7, hold)
    # Follow`);
const plan=check(source),legacy=check(source.replace(/^ +gesture.*$/gm,''));
const grid=(rate,origin=0)=>({
  beatAt:time=>time*rate-origin,secondsAt:beat=>(origin+beat)/rate,tempoAt:()=>60*rate
});
const signals=(grid,time,playing)=>({beat:grid.beatAt(time),bpm:grid.tempoAt(time),
  playing,energy:.6,bass:.2,air:.3,hit:.5,section:'flow'});
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' expected '+y);

// Stub only the Web Audio node boundary and PCM. Run the actual source clock,
// compiled plan, mix, arrangement and scheduler with a deterministic clock.
const link=()=>({links:[],connect(node){this.links.push(node);return node;},disconnect(){this.links.length=0;}});
const param=()=>({
  value:0,events:[],
  setValueAtTime(value,at){this.events.push({value,at});},
  linearRampToValueAtTime(value,at){this.events.push({value,at});},
  setTargetAtTime(value,at){this.events.push({value,at});},
  cancelScheduledValues(at){this.events=this.events.filter(e=>e.at<at);},
  cancelAndHoldAtTime(at){this.cancelScheduledValues(at);}
});
function fixture(t,score=plan,grids=[grid(2),grid(3)]){
  const sources=[],calls=[];
  const context={
    currentTime:1,state:'running',destination:{},createWaveShaper:link,
    createGain:()=>({...link(),gain:param()}),createDelay:()=>({...link(),delayTime:param()}),
    createDynamicsCompressor:()=>({...link(),threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createBuffer:()=>({copyToChannel(){}}),
    createBufferSource:()=>({...link(),start(when){this.when=when;sources.push(this);},stop(){}})
  };
  const host={carbon:{...core,current:score},stretchDeck:()=>({
    hop:960,reset(){},render(){return {parts:Array(4).fill([[],[]])};}
  })};
  const decks=grids.map(g=>({buffer:{duration:30},split:{parts:Array(4).fill(null),at:()=>[.5,.4,.3,.2]},
    scan:{signals,gridFor:()=>g}}));
  const frame=(ta,tb,pa,pb,ra,rb,row,gestures)=>{
    calls.push({row,gestures});
    return {gainA:.9,gainB:.8,wetA:.3,wetB:.1,delayA:.5,delayB:.5,bpmA:120,bpmB:180};
  };
  const transport=createLockedTransport(context,frame,()=>{},host);
  t.after(()=>{context.state='closed';transport.dispose();});
  decks.forEach((d,i)=>transport.load(i,d.buffer,grids[i],d.split));
  return {transport,context,sources,calls,grids,decks};
}
function buses(sources){
  const vocal=sources[0].links[0],sum=vocal.links[0],dry=sum.links[0];
  const wet=sum.links[1].links[0].links[0];
  return {voice:vocal.gain,main:dry.gain,echo:wet.gain};
}

test('At 100 Hz Blood gestures change queued stem, dry and echo gains without moving the master',async t=>{
  const {transport,context,sources,calls,grids}=fixture(t);
  transport.volume=.36;
  await transport.play();
  const {main,echo,voice}=buses(sources);
  assert(calls.length>20);
  for(const [i,c] of calls.entries()){
    const beat=i*.02,trim=Math.max(0,1-beat);
    near(c.gestures.beat,beat);
    near(c.gestures.values['mix.position'],.25);
    near(main.events[i].value,.9*trim);
    near(echo.events[i].value,.3*trim);
    near(voice.events[i].value,.3);
    near(main.events[i].at,sources[0].when+i*.01);
  }
  context.currentTime=sources[0].when+.08;
  const before=transport.stats;
  const volume=check(source.replace('1beat, 0, hold','1beat, 1, hold'));
  transport.configure(volume,grids);
  near(main.events.at(-1).value,.9);
  near(echo.events.at(-1).value,.3);
  const eventCount=calls.length;
  const visual=check(source.replace('0.7, hold','0.2, hold').replace('1beat, 0, hold','1beat, 1, hold'));
  transport.configure(visual,grids);
  assert.equal(calls.length,eventCount);
  transport.configure(legacy,grids);
  near(voice.events.at(-1).value,.6);
  assert.equal(calls.at(-1).gestures,undefined);
  assert.equal(transport.volume,.36);
  assert.deepEqual(transport.stats,before);
});

test('Live controls change only the requested bus and releasing them restores the underlying score',async t=>{
  const {transport,sources,context,calls}=fixture(t);
  await transport.play();
  const {main,voice}=buses(sources);
  const prior=calls.length;
  context.currentTime=sources[0].when+.03;
  const before=transport.stats;
  transport.setGestureOverride(values=>({...values,'dawn.vocals':.5,'mix.volume':.25}));
  transport.refreshGestures('dawn.vocals');
  near(voice.events.at(-1).value,.5);
  assert.equal(calls.length,prior);
  transport.refreshGestures('mix.volume');
  near(main.events.at(-1).value,.9*.25);
  transport.setGestureOverride(null);
  transport.refreshGestures();
  near(voice.events.at(-1).value,.3);
  near(main.events.at(-1).value,.9*calls.at(-1).gestures.values['mix.volume']);
  assert.deepEqual(transport.stats,before);
});

test('Master B and pre-roll determine absolute beats, independent of solo deck and cycle',async t=>{
  const swapped=check(source.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk'));
  const {transport,calls}=fixture(t,swapped,[grid(2),grid(3,1)]);
  assert.equal(transport.gesturesAt(20,0).beat,0);
  assert.equal(transport.gesturesAt(1,8).beat,23);
  transport.seek(1,8);
  await transport.play(0);
  assert(calls.length>1);
  assert(calls.every(c=>c.gestures.beat===23&&c.gestures.values['mix.volume']===0));
  calls.length=0;
  transport.seek(1,.5);
  assert(calls.length>1);
  assert(calls.every(c=>c.gestures.beat===.5&&c.gestures.values['mix.volume']===.5));
});

test('Draft audition and silent probing share automation, isolated from live overrides and rehearsal mix touches',async t=>{
  const {transport,decks}=fixture(t,legacy);
  transport.seek(0,.25);
  transport.setGestureOverride(()=>({'mix.position':.9,'mix.volume':1,'dawn.vocals':0}));
  const monitor=createScoreMonitor({transport,decks,busy:[false,false],engine,notify:assert.fail});
  const silent=monitor.probe(plan);
  near(silent.gestures.beat,.5);
  near(silent.gestures.values['mix.volume'],.5);
  near(silent.gestures.values['ring.morph'],.7);
  near(silent.mix,.25);
  near(silent.stems.gains[0],.3);
  try{
    await monitor.start(plan);
    const frame=monitor.snapshot;
    assert.deepEqual(frame.gestures,silent.gestures);
    near(frame.mix,.25);
    near(frame.stems.gains[0],.3);
    monitor.override(0);
    near(monitor.snapshot.mix,0);
    monitor.override(null);
    near(monitor.snapshot.mix,.25);
    monitor.update(check(source.replace('0.25, hold','0.65, hold')));
    near(monitor.snapshot.mix,.65);
    assert.equal(monitor.snapshot.stats.launches,1);
  }finally{monitor.stop(false);}
  near(transport.gesturesAt(.25,0).values['mix.position'],.9);
  assert.equal(transport.state(0).playing,false);
});

test('Absolute-time gestures affect native handoff submixes without retiming the relay',t=>{
  const relay=check(read('StemRelay.mleko').toString().replace('    lock(',`
    gesture(dawn.vocals, 0beat, 0.25, linear)
    gesture(dawn.vocals, 8beat, 0.75, hold)
    lock(`));
  assert.equal(relay.gestures.length,2);
  const {transport}=fixture(t,relay);
  const schedule=core.relayPlan(relay,new Float64Array((relay.transition.duration*8+1)*8));
  const row={handoff:{relay:{schedule,beat:0}}};
  const stems=transport.stemSignals(2,2,true,true,row);
  const expected=core.relayFrame(relay,stems.levels,schedule,0,{'dawn.vocals':.5});
  near(stems.gains[0],expected.gains[0]);
  assert(stems.gains[0]>0 && stems.gains[0]<core.relayFrame(relay,stems.levels,schedule,0).gains[0]);
  assert.deepEqual(stems.relay.weights,expected.weights);
});

test('Rapid turns on a stem and both mix sends survive between clock rows and when gains are refreshed',async t=>{
  const score=check(source.replace('    # Follow',`
    gesture(mix.volume, 0.006beat, 0.12345678901234566, linear)
    gesture(mix.volume, 0.008beat, 1, linear)
    gesture(dawn.vocals, 0.006beat, 0.3125, linear)
    gesture(dawn.vocals, 0.008beat, 0.5, linear)
    gesture(mix.volume, 0.324beat, 0.4, linear)
    # Follow`));
  const {transport,sources,context}=fixture(t,score);
  await transport.play();
  const {main,echo,voice}=buses(sources),start=sources[0].when;
  const at=(lane,t)=>lane.events.find(e=>Math.abs(e.at-(start+t))<1e-10)?.value;
  near(at(voice,.003),.3125);
  near(at(main,.003),.9*.12345678901234566);
  near(at(echo,.003),.3*.12345678901234566);
  near(at(main,.004),.9);
  near(at(voice,.004),.5);
  near(at(main,.162),.36); // first interval of the second tile
  context.currentTime=start+.001;
  transport.refreshGestures('mix.volume');
  near(at(main,.003),.9*.12345678901234566);
  near(at(main,.004),.9);
  const stamp=performance.now();
  context.currentTime=start+.065;
  const a=transport.gesturePosition(stamp-.25);
  const b=transport.gesturePosition(stamp);
  near(b-a,.0005);
});

test('A held step and a release retain their prior state to one sample before the edge',async t=>{
  const score=check(source.replace('1, linear)\n    gesture(mix.volume, 1beat, 0, hold)',`1, hold)
    gesture(mix.volume, 0.008beat, 0, hold)
    gesture(mix.volume, 0.02beat, 1, release)`));
  const {transport,sources}=fixture(t,score);
  await transport.play();
  const {main}=buses(sources),start=sources[0].when;
  const gain=t=>main.events.find(e=>Math.abs(e.at-(start+t))<1e-10)?.value;
  near(gain(.004-1/48000),.9);
  near(gain(.004),0);
  near(gain(.01-1/48000),0);
  near(gain(.01),.9);
});
