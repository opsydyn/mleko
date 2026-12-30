import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createLockedTransport} from '../src/carbon-locked.mjs';
import {prepareCarbonRecall} from '../src/carbon-recall.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]}),core=engine.carbon;
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' expected '+y);
const text=name=>read(name+'.mleko').toString();
const flat=name=>text(name).replace(/^\s*pace\(.*\)$/gm,'');
const link=()=>({connect(to){return to;},disconnect(){}});
const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},
  setTargetAtTime(){},cancelScheduledValues(){},cancelAndHoldAtTime(){}});
const split={parts:Array(4).fill(null),at:()=>[.5,.4,.3,.2]};

// Only Web Audio is virtual for the PCM comparison. The clock, score,
// controls, transient decisions and overlap/add use the real Blood module.
function fixture(t,source,pcm=false){
  const plan=core.check(source);
  assert(plan.ok,plan.message);
  const started=[],frames=[],decks=[];
  const context={
    currentTime:1,sampleRate:48000,state:'running',destination:{},
    createWaveShaper:link,createChannelMerger:link,createChannelSplitter:link,
    createAnalyser:()=>({...link(),getFloatTimeDomainData(){}}),
    createBiquadFilter:()=>({...link(),frequency:{},gain:param()}),
    createGain:()=>({...link(),gain:param()}),createDelay:()=>({...link(),delayTime:param()}),
    createDynamicsCompressor:()=>({...link(),threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createBuffer:()=>({copyToChannel(data,i){if(pcm)this[i]=data.slice();}}),
    createBufferSource:()=>({...link(),start(at){this.at=at;started.push(this);},stop(at){this.stopAt=at;}})
  };
  const host={carbon:{...core,current:plan},stretchDeck:pcm?engine.stretchDeck:()=>({
    hop:960,reset(){},render(){return {parts:Array(plan.stems?4:1).fill([[],[],[],[]])};}
  })};
  const mix={position:-1};
  const signal=(i,time,playing)=>({beat:decks[i]?.grid.beatAt(time)??0,bpm:120,playing,section:'flow'});
  const evaluate=(ta,tb,pa,pb,ra,rb,row,gestures)=>{
    const f=core.frame({a:signal(0,ta,pa),b:signal(1,tb,pb),handoff:row.handoff,mix:transport.directMix(mix.position)},transport.runtimePlan);
    frames.push({row,gestures,...f});
    return {...f,bpmA:120,bpmB:120};
  };
  const transport=createLockedTransport(context,evaluate,()=>{},host);
  t.after(()=>{context.state='closed';transport.dispose();});
  function create(i,drops=[],duration=60,bpm=120,key=0){
    engine.setStructure({duration,events:[],grid:{bpm,origin:0,changes:[],confidence:1}});
    const grid={...engine.styleTimeline(plan),duration,reliable:true};
    grid.sections=drops.map(beat=>({beat,kind:'drop',time:grid.secondsAt(beat),confidence:1}));
    if(plan.phrase)grid.markers=core.arrangement.markers(grid,duration,plan,i);
    if(plan.harmony)grid.keys=core.harmonic.bind(grid,duration,[{time:0,key,confidence:1}],plan,i);
    const buffer={duration,sampleRate:48000,length:48000*duration,numberOfChannels:1};
    if(pcm){
      const samples=Float32Array.from({length:buffer.length},(_,k)=>.12*Math.sin(k*.03+k*k*1e-7));
      buffer.getChannelData=()=>samples;
    }
    return {grid,buffer,split};
  }
  function load(i,...args){
    const d=decks[i]=create(i,...args);
    transport.load(i,d.buffer,d.grid,d.split);
  }
  function replace(i,...args){
    const d=create(i,...args),result=transport.replaceIdle(i,d.buffer,d.grid,d.split);
    if(result)decks[i]=d;
    return result;
  }
  function advance(seconds){
    const until=context.currentTime+seconds;
    while(context.currentTime<until){
      context.currentTime=Math.min(until,context.currentTime+.09);
      transport.pump();
    }
  }
  return {transport,context,started,frames,plan,create,load,replace,advance,mix,decks,host};
}

test('A running survivor emits identical PCM and timestamps to uninterrupted playback in both directions',async t=>{
  for(const leader of [0,1]){
    const a=fixture(t,text('Lock'),true),b=fixture(t,text('Lock'),true);
    for(const f of [a,b]){
      f.load(0,[],6);f.load(1,[],6);
      await f.transport.play(leader);
      f.advance(.323);
    }
    const before=b.transport.state(leader);
    for(let n=0;n<3;n++){
      const prior=b.transport.state(leader);
      assert.equal(b.replace(1-leader,[],6).leader,leader);
      assert.deepEqual(b.transport.state(leader),prior);
      for(const f of [a,b])f.advance(.843);
    }
    assert(before.time>0);
    assert.equal(b.transport.stats.launches,1);
    assert.equal(b.transport.stats.misses,0);
    assert.equal(b.started.length,a.started.length);
    assert(b.started.length>15);
    for(const [j,node] of b.started.entries()){
      assert.equal(node.stopAt,undefined);
      assert.equal(node.at,a.started[j].at);
      for(let k=0;k<2;k++)assert.deepEqual(node.buffer[k],a.started[j].buffer[k]);
    }
    await b.transport.play(1-leader);
    b.advance(.15);
    assert.equal(b.transport.rowAt().reason,'locked');
    b.mix.position=.5;
    b.transport.refresh();
    assert(b.frames.at(-1).gainA>0 && b.frames.at(-1).gainB>0);
  }
});

test('Queued play, suspended cue, active PFL, manual fade and an invalid attachment fail closed',async t=>{
  const f=fixture(t,flat('Lock')),{transport:q,context}=f;
  assert.equal(q.canReplaceIdle(1),false);
  f.load(0);
  assert(q.canReplaceIdle(1));
  assert(f.replace(1));
  const {phones}=q.enablePerformance();
  phones.configure({pfl:[true,false]});
  assert.equal(f.replace(0),false);
  phones.configure({pfl:[false,false]});
  for(const start of [()=>q.play(0),()=>q.fire(0,2)]){
    let wake;
    context.state='suspended';
    context.resume=()=>new Promise(resolve=>{wake=resolve;});
    const pending=start();
    assert.equal(f.replace(0),false);
    q.pause(0);
    context.state='running';wake();
    assert.equal(await pending,false);
  }
  await q.play();
  assert.equal(f.replace(1),false);
  f.advance(.3);
  f.mix.position=1;
  assert.equal(f.replace(0),false);
  q.pause(0);
  assert.equal(f.replace(0),false);
  f.advance(.2);
  assert(q.canReplaceIdle(0));
  const before=q.takeIO().snapshot();
  assert.throws(()=>q.replaceIdle(0,{duration:NaN},{}),/Missing/);
  assert.deepEqual(q.takeIO().snapshot(),before);
  q.pause();
  assert(f.replace(0));
  assert.equal(q.state(0).playing,false);
  assert.equal(q.state(1).playing,false);
  q.dispose();
  assert.equal(q.canReplaceIdle(1),false);
});

for(const resolve of ['native_key','matched_key'])test('Landed '+resolve+' preserves pitch and PCM across the queue boundary',async t=>{
  const source=text('Handoff').replace('duration: 16beat','duration: 4beat')
    .replace('anticipate: 32beat','anticipate: 8beat').replace('resolve: native_key','resolve: '+resolve);
  const a=fixture(t,source,true),b=fixture(t,source,true);
  for(const f of [a,b]){
    f.load(0,[5],9);
    f.load(1,[6],9,126,2);
    await f.transport.play();
    f.advance(3.21);
    assert.equal(f.transport.rowAt().handoff.phase,'landed');
  }
  const shift=b.transport.rowAt().harmony.shiftB;
  assert.equal(!!shift,resolve==='matched_key');
  const prior=b.transport.stats.rendered;
  assert(b.replace(0,[],9));
  assert.equal(b.transport.state(1).tune,shift);
  for(const f of [a,b])f.advance(2);
  assert(b.transport.stats.rendered>prior+100);
  const reference=a.started.filter((node,j)=>j%2);
  const survivor=b.started.filter(node=>!node.stopAt);
  assert.equal(survivor.length,reference.length);
  for(const [j,node] of survivor.entries()){
    assert.equal(node.at,reference[j].at);
    for(let i=0;i<2;i++)assert.equal(Buffer.compare(Buffer.from(node.buffer[i].buffer),
      Buffer.from(reference[j].buffer[i].buffer)),0,'PCM mismatch in tile '+j+', channel '+i);
  }
});

test('Promoting a solo follower preserves mix phase, delayed MIDI and sub-row gesture turns',async t=>{
  const f=fixture(t,flat('Lock').replace('    # Follow',`
    gesture(mix.volume, 0beat, 1, hold)
    gesture(mix.volume, 2.013beat, 0.3, hold)
    # Follow`));
  const {transport:q,context}=f;
  f.load(0);f.load(1);
  q.seek(0,1);
  q.setGestureOverride(v=>v);
  t.mock.method(performance,'now',()=>context.currentTime*1000);
  await q.play(1);
  f.advance(.333);
  const stamp=performance.now()-100;
  near(q.gesturePosition(stamp),2);
  const render=()=>{
    const {timeA,timeB}=q.rowAt();
    return core.frame({a:{beat:2*timeA,playing:false},b:{beat:2*timeB,playing:true}},q.runtimePlan);
  };
  const before=render(),swap=f.replace(0);
  near(swap.beat,2);
  near(render().cycleBeat,before.cycleBeat);
  near(render().gainB,before.gainB);
  f.frames.length=0;
  q.refreshGestures();
  const turn=f.frames.find(event=>event.gestures.beat===2.013);
  assert(turn);
  near(turn.gestures.values['mix.volume'],.3);
  near(turn.row.timeB-q.state(1).time,.0065);
  f.advance(.4);
  near(q.gesturePosition(stamp),2);
  near(q.gesturePosition(),2.8);
  near(render().cycleBeat,before.cycleBeat+.8);
  await q.play(0);
  f.advance(.1);
  near(q.gesturePosition(stamp),2);
  q.pause();
  f.load(1);
  assert.equal(q.runtimePlan,f.plan);
  assert.equal(q.takeIO().snapshot().rotation,undefined);
});

for(const name of ['Handoff','StemRelay'])test(name+' transfers A → B → C, preserves gestures and re-arms C → D',async t=>{
  const source=flat(name).replace('    # Follow',`
    gesture(mix.volume, 0beat, 1, linear)
    gesture(mix.volume, 48beat, 0.4, hold)
    # Follow`);
  const f=fixture(t,source),{transport:q,started,context,frames,plan}=f;
  f.load(0,[20]);f.load(1,[24,48]);
  await q.play();
  const anchors=[];
  const position=()=>q.gesturesAt(q.state(0).time,q.state(1).time).beat;
  q.observeTake({point(at,beat,jump){while(anchors.at(-1)?.at>=at)anchors.pop();anchors.push({at,beat,jump});}});
  f.advance(5);
  assert.equal(q.rowAt().handoff.phase,'mixing');
  assert.equal(f.replace(0,[24,48]),false);
  f.advance(5.383);
  assert.equal(q.rowAt().handoff.phase,'landed');
  assert.equal(q.canReplaceIdle(1),false);
  if(name==='Handoff'){
    f.mix.position=.45;
    assert.equal(q.canReplaceIdle(0),false);
    f.mix.position=-1;
  }
  const survivor=q.state(1),before=position(),prior=anchors.filter(p=>p.at<context.currentTime);
  const count=started.length,swap=f.replace(0,[24,48]);
  assert.equal(swap.leader,1);
  assert.equal(started.length,count);
  assert.equal(q.stats.launches,1);
  assert.deepEqual(q.state(1),survivor);
  assert.equal(q.state(0).time,0);
  assert.equal(q.state(0).playing,false);
  assert.equal(q.runtimePlan.master,1);
  assert.equal(q.runtimePlan.lock.follower,0);
  assert.equal(q.runtimePlan.transition.from,1);
  assert.equal(plan.master,0);
  near(position(),before);
  near(swap.beat,before);
  assert.deepEqual(anchors.filter(p=>p.at<swap.at),prior);
  near(anchors.find(p=>p.at===swap.at).beat,before);
  near(q.takeIO().snapshot().rotation.bias,-4);
  f.advance(1.55);
  near(position(),before+3.1);
  near(frames.at(-1).gainB,.92);
  near(frames.at(-1).gestures.beat,frames.at(-1).row.timeB*2-4);
  q.configure(core.check(source),f.decks.map(d=>d.grid));
  assert.equal(q.runtimePlan.master,1);
  assert.equal(q.stats.launches,1);
  await q.play(0);
  f.advance(.3);
  const h=q.rowAt().handoff;
  assert.equal(h.leader,1);
  assert.equal(h.pair.leader,48);
  assert.equal(h.pair.follower,24);
  if(plan.relay)assert.deepEqual(h.relay.weights,[0,0,0,0,1,1,1,1]);
  f.advance(5);
  const state=q.takeIO().snapshot();
  assert.equal(q.rowAt().handoff.phase,'mixing');
  const prepared=prepareCarbonRecall(f.host,plan,f.decks,state);
  assert.equal(prepared.resume.leader,1);
  q.takeIO().install(plan,prepared);
  assert.equal(q.runtimePlan.master,1);
  assert.deepEqual(q.takeIO().snapshot().rotation,state.rotation);
  await q.play();
  f.advance(6);
  assert.equal(q.rowAt().handoff.phase,'landed');
  assert.equal(q.rowAt().handoff.leader,0);
  const priorBeat=position(),launches=q.stats.launches;
  assert.equal(f.replace(1,[24,48]).leader,0);
  assert.equal(q.stats.launches,launches);
  near(position(),priorBeat);
  assert.equal(q.runtimePlan.master,0);
  assert.equal(q.runtimePlan.transition.to,1);
  await q.play(1);
  f.advance(.2);
  assert.equal(q.rowAt().handoff.leader,0);
  assert.equal(q.rowAt().handoff.pair.leader,48);
  assert.equal(q.stats.misses,0);
});

function readParts(q){
  const row=q.rowAt();
  return q.stemSignals(row.timeA,row.timeB,row.playA,row.playB,row);
}

test('Perform holds routed stems, opens the fader and returns to the current scene without rebuilding audio',async t=>{
  const f=fixture(t,flat('Counterpoint')),{transport:q,frames}=f;
  assert.equal(q.decision().canManual,false);
  assert.equal(q.direct('manual'),false);
  assert.equal(q.direct('hold'),false);
  assert.equal(q.direct('unrecognised'),false);
  f.load(0);f.load(1);
  assert.equal(q.decision().canHold,false);
  assert.equal(q.decision().canManual,true);
  await q.play();
  f.advance(.5);
  assert.equal(q.decision().label,'Bass to B in 4 beats');
  const initial=readParts(q),time=q.state(0).time,stats=q.stats;
  assert.equal(q.direct('hold'),true);
  assert.equal(q.decision().mode,'hold');
  assert.equal(q.direct('hold'),false);
  f.advance(2.4);
  assert(q.state(0).time>time+2);
  assert.deepEqual(readParts(q).gains,initial.gains);
  assert(q.direct('manual'));
  assert.equal(q.decision().mode,'manual');
  assert(!q.direct('hold'));
  const all=readParts(q).gains;
  assert(all.every((g,i)=>g>=initial.gains[i])&&all.some((g,i)=>g>initial.gains[i]));
  q.directTouch(.9);q.refresh();
  assert.equal(frames.at(-1).mix,.9);
  assert(frames.at(-1).gainA<frames.at(-1).gainB);
  q.directTouch(0);q.refresh();
  assert.equal(frames.at(-1).gainB,0);
  assert(q.direct('return'));
  assert.equal(q.decision().mode,'auto');
  assert.notDeepEqual(readParts(q).gains,initial.gains);
  assert.equal(q.stats.launches,stats.launches);
  assert.equal(q.stats.misses,0);
  assert(!q.direct('return'));
  assert(q.direct('hold'));
  q.pause(0);
  assert.equal(q.decision().mode,'auto');
  assert.equal(q.decision().canHold,false);
  assert(q.direct('manual'));
  assert.equal(q.directMix(-1),1);
  q.directTouch(-1);
  assert.equal(q.decision().mode,'auto');
});

test('Performed jumps clear held routing but retain a deliberate manual balance',async t=>{
  const f=fixture(t,flat('Counterpoint')),{transport:q}=f;
  f.load(0);f.load(1);
  await q.play();
  f.advance(.5);
  const initial=readParts(q);
  assert(q.direct('hold'));
  q.seek(0,2.7);
  assert.equal(q.decision().mode,'auto');
  assert.notDeepEqual(readParts(q).gains,initial.gains);
  assert(q.direct('hold'));
  assert(await q.fire(1,1));
  assert.equal(q.decision().mode,'auto');
  assert(q.direct('hold'));
  q.restartPair();
  assert.equal(q.decision().mode,'auto');
  assert(q.direct('manual'));
  q.directTouch(.37);
  q.seek(0,3);
  assert.equal(q.directMix(-1),.37);
});

test('Take Over and Return ramp the dry and wet sends past the nearest clock tick',async t=>{
  const f=fixture(t,flat('Counterpoint')),{transport:q,context}=f;
  const create=context.createGain,params=[];
  context.createGain=()=>{
    const node=create(),p=node.gain;
    params.push(p);
    p.cancelAndHoldAtTime=()=>{p.first=null;};
    p.linearRampToValueAtTime=(_,at)=>{p.first??=at;};
    return node;
  };
  f.load(0);f.load(1);
  await q.play();
  for(const mode of ['manual','return']){
    f.advance(.489);
    assert(q.direct(mode));
    q.refresh();
    for(const p of params.slice(0,2))near(p.first,context.currentTime+.014);
    q.directTouch(.1);
  }
});

test('A master loop announces its wrap instead of an unreachable decision or scene',async t=>{
  const source=flat('Live').replace('beatloop(dawn, at: 0beat, length: 4beat, enabled: false)',
    'beatloop(dawn, at: 0beat, length: 1beat, enabled: true)');
  for(const score of [source,flat('Counterpoint')]){
    const f=fixture(t,score),{transport:q}=f;
    f.load(0,[],score===source?60:.5);f.load(1);
    if(score!==source)q.setLoop(0,true);
    await q.play();
    for(let i=0;i<4;i++){
      f.advance(i?.5:.3);
      assert.equal(q.decision().label,'Loop A in 1 beat');
      assert.equal(q.decision().target,null);
    }
  }
});

test('Perform projects the actual queued adaptive stem choice, including the selected side of a drop',async t=>{
  const source=flat('Live').replace('arrange(flow, priority: 0, vocals: auto, drums: auto, bass: auto, harmony: auto)',
    'arrange(flow, priority: 0, vocals: auto, drums: auto, bass: dawn, harmony: auto)');
  const f=fixture(t,source),{transport:q}=f;
  f.load(0,[]);f.load(1,[2]);
  await q.play();
  f.advance(.6);
  assert.equal(q.decision().label,'Bass to B in 2 beats');
  const initial=readParts(q).conductor;
  assert.equal(initial.sources[2],0);
  assert(q.direct('hold'));
  f.advance(1);
  assert.equal(readParts(q).conductor.sources[2],0);
  assert(q.direct('return'));
  assert.equal(readParts(q).conductor.sources[2],1);
  assert.equal(q.stats.launches,1);
});

for(const name of ['Handoff','StemRelay'])test('Perform '+name+' projects a real countdown, holds across landing and protects the audible deck',async t=>{
  const f=fixture(t,flat(name)),{transport:q,frames}=f;
  f.load(0,[20]);f.load(1,[24,48]);
  await q.play();
  f.advance(.3);
  const state=q.decision(),h=q.rowAt().handoff;
  assert.equal(state.target,1);
  assert.equal(state.beats,Math.ceil(h.remaining-16+(h.relay?Math.min(...h.relay.schedule.map(l=>l.start)):0)));
  f.advance(4.5);
  const prior=q.rowAt().handoff;
  assert.equal(prior.phase,'mixing');
  const weights=readParts(q)?.relay.weights;
  assert(q.direct('hold'));
  f.advance(5.8);
  const arrival=q.rowAt().handoff;
  assert.equal(arrival.direction,'hold');
  assert.equal(arrival.phase,'landed');
  assert.equal(arrival.progress,prior.progress);
  assert.equal(arrival.resolve,0);
  assert.deepEqual(readParts(q)?.relay.weights,weights);
  assert.equal(arrival.bassA,prior.bassA);
  assert.equal(q.canReplaceIdle(0),false);
  if(!weights)near(frames.at(-1).mix,prior.mix);
  assert(q.direct('manual'));
  assert.equal(q.rowAt().handoff.direction,'manual');
  q.directTouch(.35);q.refresh();
  near(frames.at(-1).mix,.35);
  if(weights)assert.deepEqual(readParts(q).relay.weights,Array(8).fill(1));
  assert(q.direct('return'));
  assert.equal(q.canReplaceIdle(0),true);
  assert.equal(q.rowAt().handoff.progress,1);
  assert.equal(q.decision().label,'B leads');
  assert.equal(q.stats.launches,1);
  assert.equal(q.stats.misses,0);
  assert(f.replace(0,[24,48]));
  await q.play(0);
  f.advance(.3);
  assert.equal(q.decision().target,0);
});
