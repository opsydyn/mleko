import {createCarbonPhones} from './carbon-phones.mjs';
import {createCarbonMeter} from './carbon-meter.mjs';
import {createCarbonOutput} from './carbon-transport.mjs';
import { createConductorReader } from './carbon-conductor.mjs';
import {createCarbonClock} from './carbon-clock.mjs';

// Web Audio always receives fixed-rate PCM. Blood stretches both recordings
// against the same planned instants. Audio and UI sample the same rolling
// table, independent of animation timing. The wet/dry graph spans all tiles.
export function createLockedTransport(context,evaluate,onChange,engine,borrowed){
  const output=borrowed?.output??createCarbonOutput(context), sampleRate=48000, fps=100;
  // Extra launch margin for the first pair of projected 8-channel tiles.
  const lead=()=>plan.stems?.length ? .110 : .045;
  // Editing a whole score can block a browser's UI thread for over a
  // second. Keep more rendered PCM in reserve while auditioning. Stem,
  // mix and timbre changes rewrite the scheduled gains immediately.
  const fade=.008, tile=16;
  let editing=false;
  const horizon=()=>borrowed||editing?2.6:1.40;
  const decks=borrowed?.decks??Array.from({length:2},()=>({
    grid:null,duration:0,stretch:null,playing:false,time:0,speed:1,tune:0,loop:false,ticket:0
  }));
  const slots=i=>i===null?[0,1]:[i];
  let run=null,timer=null,resume,volume=.72,plan=borrowed?.plan??engine.carbon.current;
  let authored=plan,rotation;
  let misses=0, rendered=0, launches=0;
  let phones=borrowed?.phones,meter;
  // The tape observes the protected programme independently of the hardware
  // routing matrix. Snapshot both playheads at the very same audio instant.
  function takeIO(){
    function snapshot(){
      const at=current(),h=run?rowAt(at).handoff:resume;
      const pair=h?.pair??h?.options?.[0];
      const handoff=pair?{leader:pair.leader,follower:pair.follower,
        landed:h.phase==='landed',elapsed:h.elapsed??0}:null;
      const phase=run?run.clock.manual==='Hot cue':resume?.strike;
      return {decks:[state(0,at),state(1,at)],volume,handoff,phase:phase?'strike':null,
        ...(rotation?{rotation:{...rotation}}:{})};
    }
    // All fallible decoding, validation and native setup precede this point.
    // Assign both deck records before anyone can observe a new grid.
    function install(next,prepared){
      retire(current());
      direction=undefined;
      authored=next;
      rotation=prepared.rotation&&{...prepared.rotation};
      plan=rotation?engine.carbon.orient(next,rotation.leader,rotation.bias):next;
      resume=prepared.resume;
      for(const [i,d] of decks.entries()){
        d.ticket++;
        Object.assign(d,prepared.tracks[i]);
      }
    }
    return {snapshot,install,master:output.master,ceiling:output.ceiling,
      playback:output.playback,monitorOutput:output.monitorOutput};
  }
  function enablePerformance(){
    if(!phones && !disposed && !borrowed){
      phones=createCarbonPhones(context,output);
      meter=createCarbonMeter(context,output.playback);
    }
    return {phones,meter};
  }
  const current=()=>context.currentTime;
  const active=row=>row.playA||row.playB;
  function rowAt(at=current()){
    if(!run){
      const [a,b]=decks;
      return {timeA:a.time,timeB:b.time,playA:false,playB:false,rateA:a.speed,rateB:b.speed,
        pace:1,shift:null,reason:!plan.lock?.enabled?'free':decks.every(d=>d.grid?.reliable)?'armed':'pulse'};
    }
    const step=Math.max(0,(at-run.start)*fps-run.base);
    const index=Math.min(run.rows.length-1,Math.floor(step));
    return run.clock.interpolate(run.rows[index],run.rows[index+1],step-index);
  }
  function preview(){
    if(!decks.every(d=>d.grid))return;
    // Launch an independent, silent clock. Never consume a live row.
    const restart=resume?.phase==='landed' && decks[plan.transition.to].time>=decks[plan.transition.to].duration;
    const tracks=decks.map((d,i)=>{
      const {time}=state(i);
      return {...d,playing:true,time:restart||time>=d.duration?0:time};
    });
    return createCarbonClock(engine.carbon,plan,tracks,restart?undefined:resume).next();
  }
  function forecast(){
    if(!plan.phrase?.enabled || !plan.lock?.enabled)return;
    return preview()?.phrase;
  }
  function state(i,at=current()){
    const row=rowAt(at),d=decks[i];
    return {time:i?row.timeB:row.timeA,playing:i?row.playB:row.playA,
      rate:i?row.rateB:row.rateA,loop:d.loop,speed:d.speed,tune:d.tune,duration:d.duration};
  }
  // Fork each voice after its dry and echo returns, before master volume
  // and limiting. During a seek both voices feed the same stereo tap.
  // Neither analyser routes audio back to the mix.
  function enableMeters(){
    if(decks[0].meter)return;
    decks.forEach((deck,i)=>{
      const split=context.createChannelSplitter(2);
      const channels=[0,1].map(channel=>{
        const analyser=context.createAnalyser();
        // Cover at least 50 ms between visual updates, including at 96 kHz.
        analyser.fftSize=Math.min(32768,2**Math.ceil(Math.log2(context.sampleRate*.05)));
        split.connect(analyser,channel);
        const samples=new Float32Array(analyser.fftSize);
        return ()=>{
          analyser.getFloatTimeDomainData(samples);
          let peak=0;
          for(let n=0;n<samples.length;n++)peak=Math.max(peak,Math.abs(samples[n]));
          return peak;
        };
      });
      deck.meter={split,channels};
      run?.voices[i]?.output.connect(split);
    });
  }
  function levels(i){
    const deck=decks[i];
    if(!deck.playing || !deck.meter)return [0,0];
    return deck.meter.channels.map(read=>read());
  }
  // Changing a DelayNode's delayTime on an audible signal bends the pitch.
  // Feed two fixed taps in parallel. Move only the silent one, then fade.
  const comparing=()=>!!(plan.timbre && plan.lock?.enabled && plan.harmony?.enabled);
  function makeVoice(start,d){
    const v=output.voice(start,fade);
    if(d.meter)v.output.connect(d.meter.split);
    if(engine.carbon.handoff?.ready(plan)&&!plan.relay&&plan.transition.bass==='exchange'){
      const low=context.createBiquadFilter();
      low.type='lowshelf';
      low.frequency.value=135;
      low.gain.value=0;
      v.low=low;
    }
    // Queue aligned correction and reference stems for immediate A/B.
    // They meet before bass exchange, ducking and the echo sends.
    const compare=comparing();
    if (compare || (plan.stems && d.split)) {
      v.sum=context.createGain();
      if (v.low) v.sum.connect(v.low);
      const correction=to=>{
        const delta=context.createGain();
        delta.gain.value=Number(plan.timbre.enabled);
        delta.connect(to);
        return delta;
      };
      if(plan.stems && d.split){
        v.parts=d.split.parts.map(()=>{
          const bus=context.createGain();
          bus.connect(v.sum);
          return {bus,delta:compare?correction(bus):null};
        });
      }else v.difference=correction(v.sum);
    }
    // Monitor the entire time-stretched deck before routing, solo, duck,
    // echo or master gain. Sum the existing PCM tiles without copying audio.
    if(phones){
      v.cue=context.createGain();
      v.cue.gain.value=0;
      phones.connect(decks.indexOf(d),v.cue);
      if(compare){
        v.cueDelta=context.createGain();
        v.cueDelta.gain.value=Number(plan.timbre.enabled);
        v.cueDelta.connect(v.cue);
      }
    }
    const region=plan.performance && engine.carbon.loopFor(plan.performance[decks.indexOf(d)].loop,d);
    if(region){
      const frame=beat=>Math.round(d.grid.secondsAt(beat)*sampleRate);
      v.beatLoop={start:frame(region.at),end:frame(region.at+region.length)};
    }
    v.compare=compare;
    const taps=[v.delay,context.createDelay(8)].map(delay=>{
      const gain=context.createGain();
      gain.gain.value=0;
      delay.disconnect();
      delay.connect(gain).connect(v.wet);
      return {gain,delay};
    });
    return {...v,taps,active:0,seconds:null,until:start,sources:new Set(),retired:false};
  }
  function setTap(v,at,seconds){
    if(v.seconds===null){
      const tap=v.taps[0];
      tap.delay.delayTime.setValueAtTime(seconds,at);
      tap.gain.gain.setValueAtTime(1,at);
    }else{
      if(at<v.until || Math.abs(seconds-v.seconds)<.002)return;
      const a=v.taps[v.active],b=v.taps[1-v.active];
      b.delay.delayTime.setValueAtTime(seconds,at);
      // Allow a rendering quantum for the silent tap to settle.
      a.gain.gain.setValueAtTime(1,at+.005);
      b.gain.gain.setValueAtTime(0,at+.005);
      a.gain.gain.linearRampToValueAtTime(0,at+.025);
      b.gain.gain.linearRampToValueAtTime(1,at+.025);
      v.until=at+.04;
      v.active=1-v.active;
    }
    v.seconds=seconds;
  }
  const decide=createConductorReader(engine.carbon,decks);
  // Sample the original score clock, including through a handoff, loop or
  // seek. Looking ahead at a queued row must never move a recording head.
  let gestureOverride,takeMap;
  const writeTime=(at,row,jump=false)=>takeMap?.point(at,gestureBeat(row.timeA,row.timeB),jump);
  function observeTake(map){
    takeMap=map;
    if(!map)return;
    const now=current();
    writeTime(now,rowAt(now));
    if(run)for(let i=0;i<run.rows.length;i++){
      const at=run.start+(run.base+i)/fps;
      if(at>now)writeRow(at,run.rows[i-1],run.rows[i]);
    }
  }
  function writeRow(at,prior,row){
    if(!takeMap)return;
    const name=plan.master?'timeB':'timeA';
    const delta=prior?row[name]-prior[name]:0;
    const jump=!prior||delta<0||delta>.025||prior.reason!==row.reason;
    writeTime(at,row,jump);
  }
  function gestureBeat(ta,tb){
    const local=decks[plan.master].grid?.beatAt(plan.master?tb:ta)??0;
    return Math.max(0,local+(rotation?.bias??0));
  }
  // MIDI timestamps are relative to performance.timeOrigin. Anchor them to
  // this run once, so samples delivered in one audio quantum stay distinct.
  function gesturePosition(stamp,onTime){
    let at=current();
    if(run){
      const now=performance.now(),offset=at-now/1000;
      if(run.timeOffset===undefined||Math.abs(offset-run.timeOffset)>.025)run.timeOffset=offset;
      at=run.timeOffset+(Number.isFinite(stamp)&&stamp>=0&&stamp<=now?stamp:now)/1000;
    }
    onTime?.(at);
    // A controller burst can straddle a deck change. Retain the old
    // mapping for delayed timestamps, without retaining its recording.
    if(run?.history && at<run.history.at(-1).at){
      const points=run.history;
      for(let j=points.length-2;j>=0;j--){
        const a=points[j],b=points[j+1];
        if(at>=a.at)return b.jump?a.beat:a.beat+(b.beat-a.beat)*(at-a.at)/(b.at-a.at);
      }
      return points[0].beat;
    }
    const step=run?(at-run.start)*fps-run.base:0;
    let row;
    if(step<0&&run.past.length){
      const offset=Math.max(0,run.past.length+step),i=Math.floor(offset);
      row=run.clock.interpolate(run.past[i],run.past[i+1]??run.rows[0],offset-i);
    }else row=rowAt(at);
    return gestureBeat(row.timeA,row.timeB);
  }
  function gesturesAt(ta,tb,beat=gestureBeat(ta,tb)){
    const values=plan.gestures?.length?engine.carbon.gestureFrame(plan,beat):{};
    return {beat,values:gestureOverride?gestureOverride(values):values};
  }
  function setGestureOverride(fn){
    gestureOverride=fn;
  }
  function scheduledGestures(ta,tb){
    return plan.gestures?.length || gestureOverride ? gesturesAt(ta,tb) : undefined;
  }
  // Live direction is downstream of the score clock and pitch projection.
  // Never rewrite the scheduled PCM or the future cue on an override.
  let direction;
  // A held relay belongs to the current pair of musical positions. A
  // deliberate jump invalidates it, but a performer's manual mix survives.
  function releaseHeld(){
    if(direction?.mode==='hold')direction=undefined;
  }
  const allSources=Object.freeze(Array(8).fill(1));
  const beatOf=row=>decks[plan.master].grid?.beatAt(plan.master?row.timeB:row.timeA)??0;
  function directMix(position){
    return direction?.mix??position;
  }
  function directTouch(value){
    if(!direction||!Number.isFinite(value))return;
    if(value===-1){direct('return');return;}
    if(value>=0&&value<=1)direction.mix=value;
  }
  function heard(row){
    const h=row.handoff;
    if(!direction||!h||!row.playA||!row.playB)return row;
    const held=direction.mode==='hold'?direction.handoff:null;
    const progress=held?.progress??(plan.master?1-direction.mix:direction.mix);
    // Keep the true phase, leader and remaining time. Do not sustain a
    // transient resolve flash while a performer holds a routing choice.
    const handoff={...h,direction:direction.mode,progress,mix:direction.mix,resolve:0,
      bassA:held?.bassA??0,bassB:held?.bassB??0,tension:held?.tension??0};
    if(h.relay)handoff.relay=held?.relay??{...h.relay,weights:allSources};
    return {...row,handoff};
  }
  function direct(mode){
    if(disposed||borrowed||!['hold','manual','return'].includes(mode))return false;
    const row=rowAt();
    if(mode==='return'){
      if(!direction)return false;
      direction=undefined;
    }else{
      if(!decks.every(d=>d.stretch)||direction?.mode===mode)return false;
      const paired=row.playA&&row.playB;
      if(mode==='hold'&&(!paired||direction))return false;
      const {timeA,timeB,playA,playB,rateA,rateB}=row;
      const frame=evaluate(timeA,timeB,playA,playB,rateA,rateB,heard(row),scheduledGestures(timeA,timeB));
      let mix=direction?.mix??frame.mix;
      if(!Number.isFinite(mix)||mix<0||mix>1)return false;
      const beat=beatOf(row);
      const conductor=paired&&mode==='hold'?decide(plan,timeA,timeB,beat,row):undefined;
      if(mode==='manual'){
        // A centred balance can still mean just one audible deck. Don't
        // open a silent partner merely by taking control of the fader.
        const weights=direction?.handoff?.relay?.weights??row.handoff?.relay?.weights;
        if(playA!==playB)mix=Number(playB);
        else if(weights){
          if(weights.slice(0,4).every(x=>!x))mix=1;
          else if(weights.slice(4).every(x=>!x))mix=0;
        }
      }
      direction={mode,mix,beat,conductor,handoff:mode==='hold'?row.handoff:undefined};
    }
    // A non-stem bridge may additionally carry a low-shelf bass exchange.
    if(run){
      const now=current(),at=Math.max(now+.014,run.start);
      // Releasing to the score can move a fader across its entire range.
      // Give both sends the same transition as the stems and the shelf,
      // even when a panel refresh follows in this same audio quantum.
      run.rampUntil=at;
      run.voices.forEach((v,i)=>{
        if(!v?.low)return;
        const param=v.low.gain;
        output.hold(param,now);
        const write=(r,t)=>{
          const h=heard(r).handoff;
          param.linearRampToValueAtTime(h?(i?h.bassB:h.bassA):0,t);
        };
        write(rowAt(at),at);
        for(let j=0;j<run.rows.length;j++){
          const t=run.start+(run.base+j)/fps;
          if(t>at+1e-8)write(run.rows[j],t);
        }
      });
      refreshGestures();
    }
    onChange();
    return true;
  }
  // The prediction reads a scheduled row whenever the music can change
  // before the next decision. Never consume a mutable audio-clock tick.
  function decision(){
    const at=current(),row=rowAt(at),h=row.handoff,both=row.playA&&row.playB;
    const mode=direction?.mode??'auto',ready=!disposed&&!borrowed&&decks.every(d=>d.stretch);
    const info={mode,canHold:ready&&both&&mode!=='manual',canManual:ready,
      target:null,role:null,beats:null};
    const side=['A','B','both','rest'];
    const status=label=>({...info,label});
    function cue(role,target,remaining){
      const master=decks[plan.master];
      const loop=plan.performance&&engine.carbon.loopFor(plan.performance[plan.master].loop,master);
      if(loop||master.loop){
        const end=loop?loop.at+loop.length:master.grid.beatAt(master.duration);
        const untilWrap=end-beatOf(row);
        if(untilWrap>=0&&untilWrap<=remaining+1e-8){
          role='Loop '+side[plan.master];target=null;remaining=untilWrap;
        }
      }
      const beats=Math.max(0,Math.ceil(remaining-1e-7));
      const action=target===null?role:target===3?role+' rests':role+' to '+side[target];
      const when=beats===0?' now':' in '+beats+(beats===1?' beat':' beats');
      return {...info,label:action+when,beats,target,role};
    }
    if(!ready)return status('Load both decks');
    if(mode==='hold')return status('Routing held');
    if(mode==='manual')return status('Manual crossfader');
    if(!active(row))return status('Play both to start');
    if(h?.phase==='landed')return status(side[h.leader]+' leads');
    if(!both)return status(side[Number(row.playB)]+' playing solo');
    if(h){
      const {duration,to,arrive}=plan.transition;
      if(!h.pair)return status('Finding a '+arrive);
      const elapsed=duration-h.remaining;
      let next;
      for(const lane of h.relay?.schedule??[]){
        if(lane.start+lane.fade<=elapsed||next&&lane.start>=next.start)continue;
        next=lane;
      }
      if(next)return cue(next.role[0].toUpperCase()+next.role.slice(1),to,next.start-elapsed);
      if(elapsed<0)return cue('Mix',to,-elapsed);
      return cue('Lead',to,h.remaining);
    }
    const beat=beatOf(row),roles=['Vocals','Drums','Bass','Harmony'];
    function change(from,to,delay){
      for(const i of [2,0,1,3])if(from[i]!==to[i])return cue(roles[i],to[i],delay);
      return cue('Review',null,delay);
    }
    if(plan.counterpoint?.enabled){
      if(plan.conduct?.enabled){
        const {every}=plan.conduct;
        const now=decide(plan,row.timeA,row.timeB,beat,row);
        if(!now)return status('Listening');
        const boundary=now.at+every,delay=boundary-beat;
        // A queue can contain a future loop seam or a phrase correction.
        // Never announce guessed sources outside its actual horizon.
        const due=decks[plan.master].grid.secondsAt(boundary);
        const time=r=>plan.master?r.timeB:r.timeA;
        const head=time(row);
        const first=Math.max(0,Math.floor((at-run.start)*fps-run.base)+1);
        for(let i=first;i<run.rows.length;i++){
          const candidate=run.rows[i];
          if(time(candidate)+1e-8<head)break;
          if(time(candidate)<due-1e-8)continue;
          if(!candidate.playA||!candidate.playB)break;
          const future=decide(plan,candidate.timeA,candidate.timeB,beatOf(candidate),candidate);
          if(future?.at===boundary)return change(now.sources,future.sources,delay);
          break;
        }
        return cue('Decision',null,delay);
      }
      const scenes=plan.counterpoint.scenes;
      if(scenes.length){
        const phase=(beat%plan.cycle+plan.cycle)%plan.cycle;
        const j=scenes.findIndex(s=>s.beat>phase+1e-8);
        const next=scenes[j<0?0:j],prior=scenes[j<=0?scenes.length-1:j-1];
        return change(prior.sources,next.sources,next.beat-phase+(j<0?plan.cycle:0));
      }
    }
    if(row.phrase?.next)return cue('Match',null,row.phrase.remaining);
    return status('Following score');
  }
  function stemSignals(ta,tb,pa,pb,row,gestures){
    if(!plan.stems)return;
    const values=(gestures??scheduledGestures(ta,tb))?.values;
    const levels=[...(pa && decks[0].split?.at(ta)||[0,0,0,0]),
                  ...(pb && decks[1].split?.at(tb)||[0,0,0,0])];
    if(direction?.mode==='manual'&&pa&&pb){
      const open=engine.carbon.stemFrame(levels,plan,0,false,undefined,values);
      const relay=row?.handoff?.relay;
      return {levels,...open,...(relay?{relay:{...relay,weights:allSources}}:{})};
    }
    const held=direction?.mode==='hold'&&pa&&pb?direction:null;
    const relay=held?.handoff?.relay??row?.handoff?.relay;
    if(relay){
      const {gains,lights,weights}=engine.carbon.relayFrame(plan,levels,relay.schedule,relay.beat,values);
      return {levels,gains,lights,relay:{...relay,weights}};
    }
    // Use the leader's actual source position. This keeps the arrangement
    // on the same grid as the visuals through seeks, loops and tempo drift.
    const beat=held?.beat??(plan.counterpoint?.enabled ? decks[plan.master].grid?.beatAt(plan.master?tb:ta)??0 : 0);
    const conductor=held?held.conductor:pa&&pb?decide(plan,ta,tb,beat,row):undefined;
    return {levels,...engine.carbon.stemFrame(levels,plan,beat,!!(pa&&pb),conductor,values),
      ...(conductor?{conductor}:{})};
  }
  function scheduleParts(at,row,prime=false,gestures){
    if(!plan.stems)return;
    const {gains}=stemSignals(row.timeA,row.timeB,row.playA,row.playB,row,gestures);
    run.voices.forEach((v,i)=>v?.parts?.forEach(({bus},k)=>{
      bus.gain[prime?'setValueAtTime':'linearRampToValueAtTime'](gains[i*4+k],at);
    }));
  }
  // Schedule audible turns in between the regular 100 Hz transport rows.
  // Search the master grid only within this interval. Never interpolate a
  // seek or loop seam. Visual-only edits never touch queued audio.
  const indexes=new WeakMap();
  function audioIndex(score){
    let index=indexes.get(score);
    if(!index){
      const mix=[],parts=[];
      for(const key of score.gestures??[]){
        if(key.target.startsWith('mix.'))mix.push(key);
        else if(/\.(vocals|drums|sub|harmony)$/.test(key.target))parts.push(key);
      }
      const steps=new Set();
      for(const rows of [mix,parts]){
        rows.sort((a,b)=>a.beat-b.beat);
        const previous=new Map();
        for(const p of rows){
          const prior=previous.get(p.target);
          if(!prior||prior.curve==='hold'||prior.curve==='release'||p.curve==='release')steps.add(p);
          previous.set(p.target,p);
        }
      }
      index={mix,parts,steps};
      indexes.set(score,index);
    }
    return index;
  }
  function sameLane(a,b){
    return a===b||a.length===b.length&&a.every((p,i)=>{
      const q=b[i];
      return p.target===q.target&&p.beat===q.beat&&p.value===q.value&&p.curve===q.curve;
    });
  }
  function turns(t0,a,t1,b,bus){
    if(!a||!plan.gestures?.length)return;
    const index=audioIndex(plan),rows=index[bus];
    if(!rows.length)return;
    const grid=decks[plan.master].grid;
    const start=plan.master?a.timeB:a.timeA,end=plan.master?b.timeB:b.timeA;
    if(!grid||end<=start||end-start>.025)return;
    const bias=rotation?.bias??0;
    const from=grid.beatAt(start)+bias,to=grid.beatAt(end)+bias;
    let lo=0,hi=rows.length;
    while(lo<hi){
      const i=(lo+hi)>>>1;
      if(rows[i].beat<=from)lo=i+1;else hi=i;
    }
    if(lo>=rows.length||rows[lo].beat>to)return;
    if(run.clock.interpolate(a,b,.5)===a)return;
    function write(u,beat){
      const row=run.clock.interpolate(a,b,u),at=t0+u*(t1-t0);
      const gestures=gesturesAt(row.timeA,row.timeB,beat);
      if(bus==='mix')automation(at,row,false,true,gestures);
      else scheduleParts(at,row,false,gestures);
    }
    let prior=0;
    for(let i=lo;i<rows.length&&rows[i].beat<=to;){
      const beat=rows[i].beat;
      let edge=false;
      do{
        if(index.steps.has(rows[i]))edge=true;
        i++;
      }while(i<rows.length&&rows[i].beat===beat);
      const u=beat===to?1:(grid.secondsAt(beat-bias)-start)/(end-start);
      if(!(u>0&&u<=1))continue;
      // Preserve the left-hand state until one output sample before a
      // hold jump, release or entry. Keep adjacent movements in order.
      const before=u-1/((context.sampleRate||sampleRate)*(t1-t0));
      if(edge&&before>prior)write(before);
      if(u<1)write(u,beat);
      prior=u;
    }
  }
  function refreshParts(){
    if(!run)return;
    const now=current(), at=Math.max(run.start,now+.014);
    for(const v of run.voices)v?.parts?.forEach(({bus})=>{
      const value=bus.gain.value;
      output.hold(bus.gain,now);
      bus.gain.setValueAtTime(value,now);
    });
    let prior=rowAt(at),last=at;
    scheduleParts(at,prior);
    for(let j=0;j<run.rows.length;j++){
      const t=run.start+(run.base+j)/fps;
      if(t<=at+1e-8)continue;
      turns(last,prior,t,run.rows[j],'parts');
      scheduleParts(t,run.rows[j]);
      prior=run.rows[j];last=t;
    }
  }
  function automation(at,row,prime=false,refreshMix=false,gestures=scheduledGestures(row.timeA,row.timeB)){
    row=heard(row);
    if(!refreshMix)scheduleParts(at,row,prime,gestures);
    const f=evaluate(row.timeA,row.timeB,row.playA,row.playB,row.rateA,row.rateB,row,gestures);
    // Apply trim to both sends after the PFL tap. No score can raise the
    // user's master, unmute it, or change the private monitoring matrix.
    const trim=Math.max(0,Math.min(1,gestures?.values['mix.volume']??1));
    for(let i=0;i<2;i++){
      const v=run.voices[i];if(!v)continue;
      const time=i?row.timeB:row.timeA, rate=i?row.rateB:row.rateA;
      const play=i?row.playB:row.playA;
      const end=play?(decks[i].loop||v.beatLoop?1:Math.max(0,Math.min(1,(decks[i].duration-time)/(.014*rate)))):0;
      const method=prime?'setValueAtTime':'linearRampToValueAtTime';
      if(v.low&&!refreshMix)v.low.gain[method](row.handoff?(i?row.handoff.bassB:row.handoff.bassA):0,at);
      v.dry.gain[method]((i?f.gainB:f.gainA)*end*trim,at);
      v.wet.gain[method]((i?f.wetB:f.wetA)*end*trim,at);
      const delay=(i?f.delayB:f.delayA)*60/(i?f.bpmB:f.bpmA);
      if(!refreshMix)setTap(v,at,Math.max(0,Math.min(delay,8)));
    }
  }
  function refresh(){
    if(!run)return;
    const now=current(),at=Math.max(now,run.start,run.rampUntil??0);
    // Fader gestures replace queued automation, without losing any PCM.
    for(const v of run.voices)if(v){
      for(const param of [v.dry.gain,v.wet.gain])output.hold(param,now);
    }
    let prior=rowAt(at),last=at;
    if(at>now)automation(at,prior,at===run.start,true);
    for(let j=0;j<run.rows.length;j++){
      const t=run.start+(run.base+j)/fps;
      if(t<=at+1e-8)continue;
      turns(last,prior,t,run.rows[j],'mix');
      automation(t,run.rows[j],false,true);
      prior=run.rows[j];last=t;
    }
  }
  function refreshGestures(target){
    if(target==null || target==='mix.position' || target==='mix.volume')refresh();
    if(plan.stems && (target==null || /\.(vocals|drums|sub|harmony)$/.test(target)))refreshParts();
  }
  // One offset for the whole stem projection. The scored shift is still
  // computed by Blood. Bound the sum to its six-semitone resampling bank.
  function tuning(i,keys){
    const base=(i?keys?.shiftB:keys?.shiftA)??0;
    return Math.max(-6,Math.min(6,base+decks[i].tune));
  }
  function performanceKeys(keys){
    if(!keys || (!decks[0].tune && !decks[1].tune))return keys;
    const shiftA=tuning(0,keys),shiftB=tuning(1,keys);
    const label=(key,n)=>key<0?key:12*Math.floor(key/12)+(key+12+Math.round(n))%12;
    return {...keys,shiftA,shiftB,manualTune:true,outputA:label(keys.a.key,shiftA),outputB:label(keys.b.key,shiftB)};
  }
  function renderTile(i,rows,region){
    const d=decks[i],compare=comparing();
    // A stem score opened over an old recording needs one initial split.
    // Never leak the unsplit mix through a solo or mute while it is pending.
    if(!(i?rows[0].playB:rows[0].playA) || (plan.stems&&!d.split))return;
    const positions=[],shifts=[];
    for(let j=0;j<rows.length;j+=2){
      const row=rows[j];
      positions.push(i?row.timeB:row.timeA);
      shifts.push(tuning(i,row.harmony));
    }
    const pcm=d.stretch.render(positions,!!plan.phrase?.enabled && !!plan.lock?.enabled,
      shifts.some(n=>n!==0)?shifts:undefined,!!rows[0].handoff || !!d.tune,compare?plan.timbre:undefined,compare,
      plan.stems?d.split.parts:undefined,true,region);
    return pcm.parts??[pcm];
  }
  // A Web Audio source is one-shot. Its sample storage is safe to recycle
  // only after ended, never just because a stop has been requested.
  const spare=[], retired=new Set(), tileBytes=tile*sampleRate/fps*2*4;
  const maxSpare=32; // Two complete stereo stem tiles, including corrections.
  let created=0,reused=0,activeSources=0,peakSources=0,retimed=0,disposed=false;
  let minLead=Infinity,lateStarts=0,peakRender=0,peakQueue=0,reaper=null;
  function stage(v,streams){
    if(!v||!streams)return [];
    const nodes=[];
    streams.forEach(([l,r,dl,dr],k)=>{
      const part=v.parts?.[k];
      nodes.push(attach(v,l,r,part?.bus??v.sum,v.cue));
      if(v.compare)nodes.push(attach(v,dl,dr,part?.delta??v.difference,v.cueDelta));
    });
    return nodes;
  }
  function attach(v,l,r,input,cue){
    let chunk=spare.pop();
    if(chunk)reused++;
    else {chunk=context.createBuffer(2,l.length,sampleRate);created++;}
    chunk.copyToChannel(l,0);
    chunk.copyToChannel(r,1);
    const node=context.createBufferSource();
    node.buffer=chunk;
    const source=v.low??v.sum??node;
    if(cue)node.connect(cue);
    if(input)node.connect(input);
    else if(v.low)node.connect(v.low);
    if(source===node||!v.connected){
      source.connect(v.dry);
      for(const tap of v.taps)source.connect(tap.delay);
      v.connected=true;
    }
    node.onended=()=>{
      if(!release(v,node))return;
      if(run && !disposed && spare.length<maxSpare)spare.push(chunk);
      if(v.retired && !v.sources.size)disconnect(v);
    };
    v.sources.add(node);
    activeSources++;
    peakSources=Math.max(peakSources,activeSources);
    return node;
  }
  function release(v,node){
    if(!v.sources.delete(node))return false;
    node.onended=null;
    node.disconnect();
    activeSources--;
    return true;
  }
  function prepare(clock,voices){
    const began=current();
    const rows=Array.from({length:tile},()=>clock.next(1/fps));
    const a=stage(voices[0],renderTile(0,rows,voices[0]?.beatLoop));
    const b=stage(voices[1],renderTile(1,rows,voices[1]?.beatLoop));
    peakRender=Math.max(peakRender,current()-began);
    return {rows,a,b};
  }
  function extend(block){
    const start=run.start+run.next/fps;
    const {rows,a,b}=block;
    for(let j=0;j<tile;j++){
      const at=start+j/fps,prior=run.rows.at(-1);
      turns(at-1/fps,prior,at,rows[j],'mix');
      turns(at-1/fps,prior,at,rows[j],'parts');
      writeRow(at,prior,rows[j]);
      run.rows.push(rows[j]);
      automation(at,rows[j],run.next===0 && j===0);
    }
    // One output timestamp for every stem, correction and deck. Never
    // trim a prefix on a single voice to compensate for a delayed callback.
    for(const stream of [a,b])for(const node of stream){
      const margin=start-current();
      if(margin<=0)lateStarts++;
      minLead=Math.min(minLead,margin);
      node.start(start,0);
    }
    run.next+=tile;rendered+=tile;
    if(!active(rows.at(-1)))run.ended=true;
  }
  function disconnect(v){
    retired.delete(v);
    for(const node of v.sources)release(v,node);
    for(const p of v.parts??[]){p.bus.disconnect();p.delta?.disconnect();}
    v.cue?.disconnect();v.cueDelta?.disconnect();
    v.low?.disconnect();v.difference?.disconnect();v.sum?.disconnect();
    for(const {gain,delay} of v.taps){gain.disconnect();delay.disconnect();}
    for(const node of [v.dry,v.wet,v.output])node.disconnect();
  }
  // Some engines coalesce or delay ended events for nodes stopped before
  // their start. Reclaim those graphs by audio time, never reuse their PCM.
  function sweep(){
    reaper=null;
    for(const v of retired)if(current()>=v.untilRetired || context.state!=='running')disconnect(v);
    if(retired.size)reaper=setTimeout(sweep,180);
  }
  function retireVoice(v,at){
    if(!v)return;
    v.retired=true;
    v.untilRetired=at+fade+.080;
    retired.add(v);
    for(const bus of [v.output,v.cue])if(bus){
      output.hold(bus.gain,at);
      bus.gain.linearRampToValueAtTime(0,at+fade);
    }
    for(const node of v.sources)node.stop(at+fade);
    if(!v.sources.size)disconnect(v);
    if(retired.size && reaper===null)reaper=setTimeout(sweep,240);
  }
  function retire(at,replacing=false){
    if(timer!==null)clearInterval(timer);
    timer=null;
    if(!replacing)spare.length=0;
    if(!run)return;
    // Cancel projected future anchors at exactly the same boundary as PCM.
    // On replacement the next launch owns the new boundary sample.
    if(takeMap){
      const last=at-(replacing?1/context.sampleRate:0);
      writeTime(last,rowAt(last));
    }
    for(const v of run.voices)retireVoice(v,at);
    run=null;
  }
  function capture(at){
    const row=rowAt(at);
    resume=row.handoff;
    decks[0].time=row.timeA;decks[0].playing=row.playA;
    decks[1].time=row.timeB;decks[1].playing=row.playB;
    return row;
  }
  function recover(now){
    // Restart from the last scheduled musical position. No expired tile
    // is submitted, even when a render itself crossed the queue boundary.
    misses++;
    capture(now);
    retire(now,true);
    launch(now+lead());
  }
  // A long source replacement may block the browser while it lays out
  // the syntax layer. Top up on entry and before bulk input. Keep each
  // synchronous burst bounded. Extra audio drains on closing the editor.
  function editReserve(open){
    editing=open;
    if(open && run && !disposed)refill(horizon(),true);
  }
  function refill(target,burst=false){
    const began=current();
    const due=()=>run.start+run.next/fps;
    if(!run.ended && due()-began<.012)return false;
    let blocks=0;
    while(!run.ended && due()-current()<target){
      const block=prepare(run.clock,run.voices);
      if(due()-current()<.012){
        for(const [i,nodes] of [block.a,block.b].entries())
          for(const node of nodes)release(run.voices[i],node);
        return false;
      }
      extend(block);
      blocks++;
      // Catch up after jitter, then yield to gestures and file analysis.
      // Both the iteration count and available audio reserve bound work.
      if(blocks>=4 || (due()-current()>.48 &&
         (burst ? current()-began>.080 : blocks>=2 || current()-began>.009)))break;
    }
    return true;
  }
  function pump(){
    if(!run || disposed)return;
    if(!refill(horizon()))return recover(current());
    const now=current(),index=Math.floor((now-run.start)*fps);
    const trim=Math.min(index-2-run.base,run.rows.length-2);
    if(trim>0){
      // A stalled main thread can deliver a burst of timestamped messages
      // well after its audio was consumed. Retain two seconds of clock rows
      // outside the PCM queue for timestamp lookup only.
      const retired=run.rows.splice(0,trim);
      if(gestureOverride){
        run.past=run.past.concat(retired).slice(-2*fps);
      }
      run.base+=trim;
    }
    peakQueue=Math.max(peakQueue,run.rows.length);
    const point=rowAt(now);
    const changed=point.playA!==decks[0].playing||point.playB!==decks[1].playing;
    if(changed){
      if(direction?.mode==='hold'&&(!point.playA||!point.playB)){
        direction=undefined;
        if(active(point))refreshGestures();
      }
      capture(now);
      if(!active(point))retire(now);
      onChange();
    }
  }
  function launch(start,prior){
    if(direction?.mode==='hold'&&!decks.every(d=>d.playing))direction=undefined;
    if(!decks.some(d=>d.playing)){
      const now=current();
      retire(now);
      if(takeMap)writeTime(now,rowAt(now),true);
      return;
    }
    // The old graph continues playing throughout construction and the
    // first projection. Do not decide when to fade it until both are ready.
    const voices=decks.map(d=>d.playing?makeVoice(start,d):null);
    let clock,first;
    function project(){
      clock=createCarbonClock(engine.carbon,plan,decks,resume);
      for(const d of decks)if(d.playing)d.stretch.reset();
      first=prepare(clock,voices);
    }
    function reanchor(){
      // Re-read only freely running positions. Preserve explicit seeks,
      // cues, paused decks and source replacements from the user's edit.
      start=current()+lead();
      const now=rowAt(start);
      if(decks[0].playing && prior.playA && decks[0].time===prior.timeA)decks[0].time=now.timeA;
      if(decks[1].playing && prior.playB && decks[1].time===prior.timeB)decks[1].time=now.timeB;
      if(resume && resume===prior.handoff)resume=now.handoff;
      prior=now;
      retimed++;
    }
    try{
      if(prior && start-current()<.04)reanchor();
      project();
      if(prior && start-current()<.035){
        // A slow first pitch kernel can also outlast its reservation.
        // Retry the position once only. The graph stays bounded under load.
        for(const [i,nodes] of [first.a,first.b].entries())
          for(const node of nodes)release(voices[i],node);
        reanchor();
        project();
      }
      start=Math.max(start,current()+(!prior && plan.stems ? .070 : .035));
      for(const v of voices)if(v)for(const bus of [v.output,v.cue])if(bus){
        const gain=bus.gain;
        gain.cancelScheduledValues(0);
        gain.setValueAtTime(0,start);
        gain.linearRampToValueAtTime(1,start+fade);
      }
    }catch(error){
      for(const voice of voices)if(voice)disconnect(voice);
      throw error;
    }
    if(run && !run.ended && run.start+run.next/fps<start+fade)misses++;
    // A rapid PLAY after a rotation must preserve MIDI that physically
    // arrived before the incoming deck's first audible sample.
    let history;
    if(run && rotation && gestureOverride){
      const {timeA,timeB}=rowAt(start);
      history=historyUntil(start,gestureBeat(timeA,timeB));
    }
    retire(start,true);
    launches++;
    run={clock,voices,start,base:0,next:0,rows:[],past:[],history,ended:false};
    extend(first);
    // Give the first callback enough runway for UI layout, compilation
    // or a long frame. Keep the first start time and the regular work cap.
    // Only the timer can trigger recovery, so a slow launch cannot recurse.
    refill(.48);
    timer=setInterval(pump,35);
  }
  function replace(edit){
    const at=current()+lead();
    const prior=run?capture(at):undefined;
    edit();
    launch(at,prior);
    onChange();
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    retire(current());
    resume=undefined;
    for(const d of decks){
      d.ticket++;
      d.playing=false;
      d.grid=d.split=d.stretch=null;
      d.meter?.split.disconnect();
      d.meter=undefined;
    }
    if(!borrowed){
      if(reaper!==null)clearTimeout(reaper);
      reaper=null;
      for(const v of retired)disconnect(v);
      meter?.dispose();phones?.dispose();
      output.master.disconnect();
      output.safety.disconnect();
    }
  }
  function load(i,buffer,grid,split){
    if(!(buffer?.duration>0 && grid?.beatAt))throw TypeError('Missing recording or grid');
    const stretch=engine.stretchDeck(i,buffer);
    if(stretch.hop!==sampleRate*2/fps)throw Error('Incompatible Carbon grain length');
    const d=decks[i];
    const set=()=>{
      direction=undefined;resume=undefined;
      // Outside a linked take, replacing the source that owns the
      // timeline starts a new pair on the authored score clock.
      if(rotation?.leader===i){rotation=undefined;plan=authored;}
      d.ticket++;
      Object.assign(d,{grid,split,duration:buffer.duration,stretch,playing:false,loop:false,time:0,speed:1,tune:0});
    };
    if(run)replace(set);
    else {set();onChange();}
  }
  function canReplaceIdle(i,at=current()){
    if(disposed || borrowed || (i!==0 && i!==1) || !decks[1-i].stretch ||
       phones?.state.pfl[i] || decks[i].pending===decks[i].ticket)return false;
    if(!run)return !decks[i].playing;
    // During a scheduled pause the old graph is still audible. A later
    // play/cue on the target must win over a pending import.
    if(at<run.start+fade || run.start+run.next/fps<=at)return false;
    const row=rowAt(at),h=row.handoff;
    if(!active(row))return false; // Let the scheduler retire its final tile.
    if(!h)return !(i?row.playB:row.playA);
    if(direction)return false;
    if(h.phase!=='landed' || h.leader===i)return false;
    // The old clock can still advance behind a completed transition.
    // Check actual routing, including manual fader / gesture overrides.
    if(h.relay)return h.relay.weights.slice(4*i,4*i+4).every(x=>x===0);
    const f=evaluate(row.timeA,row.timeB,row.playA,row.playB,row.rateA,row.rateB,row,
      scheduledGestures(row.timeA,row.timeB));
    return i?f.gainB===0 && f.wetB===0:f.gainA===0 && f.wetA===0;
  }
  // MIDI timestamps can arrive out of order across a rotation. Store
  // only bounded scalar anchors, so no old grid, tile or split survives.
  function historyUntil(at,beat){
    const points=run.history?.filter(p=>p.at<=at)??[],last=points.at(-1)?.at??-Infinity;
    const rows=run.past.concat(run.rows);
    for(let j=0;j<rows.length;j++){
      const t=run.start+(run.base-run.past.length+j)/fps;
      if(t<=last || t>=at)continue;
      const row=rows[j],b=gestureBeat(row.timeA,row.timeB);
      const prior=rows[j-1],key=plan.master?'timeB':'timeA';
      const dt=prior?row[key]-prior[key]:0;
      points.push({at:t,beat:b,jump:dt<0 || dt>.025 || prior?.reason!==row.reason});
    }
    if(last<at)points.push({at,beat});
    return points.slice(-2*fps-2);
  }
  function replaceIdle(i,buffer,grid,split){
    if(!canReplaceIdle(i))return false;
    if(!(Number.isFinite(buffer?.duration) && buffer.duration>0 &&
      [grid?.beatAt,grid?.secondsAt,grid?.tempoAt].every(fn=>typeof fn==='function')) ||
      (plan.stems && !(split?.parts?.length===4 && typeof split.at==='function')))
      throw TypeError('Missing recording, grid or aligned stems');
    const stretch=engine.stretchDeck(i,buffer);
    if(stretch.hop!==sampleRate*2/fps)throw Error('Incompatible Carbon grain length');
    const leader=1-i,live=decks[leader];
    const replacement={grid,split,stretch,duration:buffer.duration,playing:false,loop:false,time:0,speed:1,tune:0};
    const at=current();
    if(!canReplaceIdle(i,at))return false;
    const row=rowAt(at),time=leader?row.timeB:row.timeA,playing=leader?row.playB:row.playA;
    const local=live.grid.beatAt(time),beat=gestureBeat(row.timeA,row.timeB),bias=beat-local;
    if(!Number.isFinite(bias) || Math.abs(bias)>1e6)return false;
    const next=engine.carbon.orient(authored,leader,bias);
    const tune=row.handoff?tuning(leader,row.harmony):live.tune;
    let rows,clock;
    if(run){
      // The survivor has already rendered beyond 'at'. Continue from
      // its exact integrated cursor, never from a rounded display row.
      // Neither its overlap history nor a single PCM node is restarted.
      const tracks=decks.map((d,k)=>k===i?replacement:{...d,tune,...run.clock.cursor(k)});
      const unpaced=run.clock.unpaced || (!row.handoff && plan.master!==leader);
      clock=createCarbonClock(engine.carbon,next,tracks,{unpaced});
      const reason=!next.lock?.enabled?'free':tracks.every(d=>d.grid.reliable!==false)?'armed':'pulse';
      rows=run.rows.map(r=>{
        const kept=leader?{timeA:0,playA:false,rateA:1,timeB:r.timeB,playB:r.playB,rateB:r.rateB}
          :{timeB:0,playB:false,rateB:1,timeA:r.timeA,playA:r.playA,rateA:r.rateA};
        const solo={...kept,reason,pace:unpaced?1:r.pace,shift:null};
        if(next.harmony){
          tracks[leader].time=leader?r.timeB:r.timeA;
          tracks[leader].playing=leader?r.playB:r.playA;
          solo.harmony=engine.carbon.harmonic.at(next,tracks,reason);
        }
        return solo;
      });
      run.history=historyUntil(at,beat);
    }
    // The owner installs its UI record and journals the change before
    // publishing it. Do not call onChange in the middle of that commit.
    plan=next;rotation={leader,bias};resume=undefined;
    Object.assign(live,{time,playing,tune});
    decks[i].ticket++;
    Object.assign(decks[i],replacement);
    if(run){
      retireVoice(run.voices[i],at);
      run.voices[i]=null;
      run.past=[];run.rows=rows;run.clock=clock;
    }
    // Replace only the projected suffix of the recording clock. The
    // boundary beat is continuous, including within a 100 Hz interval.
    if(takeMap){
      takeMap.point(at,beat);
      if(run)for(let j=0;j<rows.length;j++){
        const t=run.start+(run.base+j)/fps;
        if(t>at)writeRow(t,rows[j-1],rows[j]);
      }
    }
    return {at,leader,beat};
  }
  function setParts(i,split){
    const install=()=>{decks[i].split=split;};
    if(run && plan.stems)replace(install);
    else install();
  }
  // Changes that leave the musical clock, pitch projection, delay times
  // and graph topology alone can use the existing scheduled PCM. These
  // fingerprints are per immutable plan and go away with the draft.
  const fingerprints=new WeakMap();
  function fingerprint(score){
    let value=fingerprints.get(score);
    if(!value){
      const {decks,keys,routes,reactions,title,stems,counterpoint,conduct,relay,performance,projections,controls,gestures,...clock}=score;
      // Only reschedule affected gains. A visual-only edit leaves all
      // scheduled audio intact, including a handoff already in progress.
      value={
        keys:audioIndex(score),
        audio:JSON.stringify([clock,!!stems,[0,1].map(i=>{
          const loop=performance?.[i].loop;
          return loop?.enabled?loop:null;
        }),decks.map(d=>[d.tempo,d.origin]),
          routes.filter(r=>r.kind==='echo').map(r=>[r.target,r.delay])]),
        relay:JSON.stringify(relay),
        parts:JSON.stringify([stems,counterpoint,conduct]),
        mix:JSON.stringify([keys,routes,reactions,decks,counterpoint?.enabled,title])
      };
      fingerprints.set(score,value);
    }
    return value;
  }
  function configure(next,grids,strike){
    // Committing recorded gestures or editing the score must not undo the
    // live pairing. An explicit change of authored master starts a new one.
    if(next.master!==authored.master)rotation=undefined;
    authored=next;
    if(rotation)next=engine.carbon.orient(next,rotation.leader,rotation.bias);
    // A pad outside a live loop releases the loop and starts at the new
    // position in a single graph replacement, including both launch fades.
    if(strike){
      replace(()=>{
        plan=next;
        grids.forEach((g,i)=>{if(g)decks[i].grid=g;});
        strike();
      });
      return;
    }
    const old=fingerprint(plan),updated=fingerprint(next);
    if(direction?.mode==='hold'&&(old.audio!==updated.audio||old.relay!==updated.relay||old.parts!==updated.parts)){
      direction=undefined;
      refreshGestures();
    }
    const replan=old.audio===updated.audio && old.relay!==updated.relay;
    if(replan && plan.relay && next.relay && run?.clock.replan){
      plan=next;
      run.clock.replan(plan,run.rows);
      refreshParts();
      refresh();
      onChange();
      return;
    }
    if(replan){
      // Editing only a lane must not lose a matched pair once its start
      // has passed. Re-evaluate that overlap on the same source clocks.
      replace(()=>{
        plan=next;
        if(resume)resume={...resume,relay:undefined};
      });
      return;
    }
    if(old.audio===updated.audio){
      plan=next;
      if(plan.stems&&(old.parts!==updated.parts||!sameLane(old.keys.parts,updated.keys.parts)))refreshParts();
      if(old.mix!==updated.mix||!sameLane(old.keys.mix,updated.keys.mix))refresh();
      onChange();
      return;
    }
    const timbreOnly = next.timbre && plan.timbre &&
      JSON.stringify({...plan,timbre:undefined})===JSON.stringify({...next,timbre:undefined});
    if(timbreOnly && ['formants','bass','transients'].every(k=>next.timbre[k]===plan.timbre[k])){
      // Ramping only the correction leaves the live clock, filter state,
      // delayed audio and queued PCM intact, even during a glide.
      plan=next;
      const at=current();
      for(const v of run?.voices??[])if(v?.compare){
        const targets=v.parts?v.parts.map(p=>p.delta):[v.difference];
        if(v.cueDelta)targets.push(v.cueDelta);
        for(const {gain} of targets){
          const value=gain.value;
          output.hold(gain,at);
          // Anchor the first ramp explicitly for Chromium.
          gain.setValueAtTime(value,at);
          gain.linearRampToValueAtTime(Number(plan.timbre.enabled),at+.018);
        }
      }
      onChange();
      return;
    }
    replace(()=>{
      plan=next;
      if(!timbreOnly)resume=undefined;
      grids.forEach((g,i)=>{if(g)decks[i].grid=g;});
    });
  }
  async function play(i=null){
    const pending=slots(i).filter(k=>decks[k].stretch&&!state(k).playing)
      .map(k=>[k,++decks[k].ticket]);
    if(!pending.length)return false;
    if(context.state!=='running'){
      for(const [k,ticket] of pending)decks[k].pending=ticket;
      try {await context.resume();}
      finally {
        for(const [k,ticket] of pending)if(decks[k].pending===ticket)delete decks[k].pending;
      }
    }
    const ready=pending.filter(([k,version])=>decks[k].ticket===version);
    if(!ready.length)return false;
    replace(()=>{
      if(i===null&&resume?.phase==='landed'&&!decks.some(d=>d.playing)&&
          decks[plan.transition.to].time>=decks[plan.transition.to].duration){
        resume=undefined;
        decks.forEach(d=>{d.time=0;});
      }
      for(const [k] of ready){
        const d=decks[k];
        if(d.time>=d.duration && resume?.phase!=='landed'){d.time=0;resume=undefined;}
        d.playing=true;
      }
    });
    return true;
  }
  function pause(i=null){
    const selected=slots(i);
    for(const k of selected)decks[k].ticket++;
    if(!selected.some(k=>decks[k].playing))return;
    const now=current();
    releaseHeld();
    if(!decks.some((d,k)=>d.playing&&!selected.includes(k))){
      capture(now);retire(now);
      selected.forEach(k=>{decks[k].playing=false;});
      onChange();
    }else replace(()=>{resume=undefined;for(const k of selected)decks[k].playing=false;});
  }
  // A playing nudge must be relative to the scheduled replacement point,
  // otherwise the render lookahead can reverse the smallest nudges.
  function nudge(i,seconds){ seek(i,seconds,true); }
  function seek(i,time,relative=false){
    const d=decks[i];
    if(!d.stretch||!Number.isFinite(time))return;
    replace(()=>{
      if(!relative)releaseHeld();
      resume=undefined;
      d.ticket++;
      d.time=Math.max(0,Math.min(d.duration,relative?d.time+time:time));
      if(d.time>=d.duration)d.playing=false;
    });
  }
  // One launch for a hot cue, including a previously stopped deck. A newer
  // transport command or recording supersedes an asynchronous audio resume.
  async function fire(i,time,releaseLoop){
    const d=decks[i];
    if(!d?.stretch||!(time>=0&&time<d.duration)||disposed)return false;
    const ticket=++d.ticket;
    if(context.state!=='running'){
      d.pending=ticket;
      try {await context.resume();}
      finally {if(d.pending===ticket)delete d.pending;}
    }
    if(ticket!==d.ticket||disposed)return false;
    const strike=()=>{
      releaseHeld();
      resume={strike:true};
      d.time=time;
      d.playing=true;
    };
    if(releaseLoop)releaseLoop(strike);
    else replace(strike);
    return true;
  }
  function restartPair(){
    replace(()=>{
      releaseHeld();
      resume=undefined;
      for(const d of decks){d.ticket++;d.time=0;}
    });
  }
  function looping(){
    return plan.performance?.some((p,i)=>engine.carbon.loopFor(p.loop,decks[i]));
  }
  function cueHandoff(pair){
    if(looping())return false;
    if(!pair||!engine.carbon.handoff?.ready(plan)||!decks.every(d=>d.grid?.reliable))return false;
    const m=decks[plan.master],f=decks[1-plan.master];
    const start=pair.leader-plan.transition.duration;
    const x=m.grid.secondsAt(start),y=f.grid.secondsAt(start+pair.shift);
    if(!(x>=-1e-7&&y>=-1e-7&&x<m.duration&&y<f.duration))return false;
    replace(()=>{
      releaseHeld();
      m.time=Math.max(0,x);f.time=Math.max(0,y);
      resume={phase:'mixing',leader:plan.master,options:[pair]};
      m.ticket++;f.ticket++;
      if(m.playing||f.playing)m.playing=f.playing=true;
    });
    return true;
  }
  function cuePair(pair){
    if(looping())return false;
    if(!plan.phrase?.enabled || !plan.lock?.enabled || !decks.every(d=>d.grid?.reliable))return false;
    const m=decks[plan.master],f=decks[1-plan.master];
    const bias=plan.lock.offset>0.5?plan.lock.offset-1:plan.lock.offset;
    const start=Math.min(4,pair.leader-m.grid.beatAt(0),pair.follower+bias-f.grid.beatAt(0));
    if(!Number.isFinite(start)||start<0)return false;
    const a=m.grid.secondsAt(pair.leader-start),b=f.grid.secondsAt(pair.follower+bias-start);
    if(a>=m.duration||b>=f.duration)return false;
    replace(()=>{
      releaseHeld();
      resume=undefined;
      m.time=Math.max(0,a);f.time=Math.max(0,b);
      m.ticket++;f.ticket++;
    });
    return true;
  }
  function setLoop(i,value){
    if(decks[i].stretch)replace(()=>{decks[i].loop=!!value;});
  }
  function trimDeck(i){
    const row=rowAt();
    if(row.handoff||resume)return (row.handoff??resume).leader??plan.master;
    return row.reason==='locked' || (row.reason==='armed' && !row.playA && !row.playB) ? plan.master : i;
  }
  function setTune(i,semitones){
    if(!Number.isFinite(semitones)||!decks[i]?.stretch)return;
    const tune=Math.min(6,Math.max(-6,Math.round(semitones*1000)/1000));
    if(decks[i].tune!==tune)replace(()=>{decks[i].tune=tune;});
  }
  function setRate(i,speed){
    if(!Number.isFinite(speed))return;
    const k=trimDeck(i);
    replace(()=>{decks[k].speed=Math.min(1.5,Math.max(.7,speed));});
  }
  function audition(score,grids,frame){
    if(run || borrowed)throw Error('Pause the live queue before audition.');
    const copies=decks.map((d,i)=>({...d,grid:grids[i],meter:undefined,playing:false,ticket:0}));
    return createLockedTransport(context,frame,()=>{},engine,{decks:copies,output,phones,plan:score});
  }
  return {gesturesAt,gesturePosition,observeTake,setGestureOverride,refreshGestures,takeIO,enablePerformance,play,pause,dispose,fire,seek,nudge,editReserve,audition,restartPair,cuePair,cueHandoff,load,setParts,stemSignals,configure,setLoop,setRate,setTune,performanceKeys,trimDeck,refresh,state,rowAt:at=>heard(rowAt(at)),preview,forecast,pump,enableMeters,levels,
    direct,directMix,directTouch,decision,
    canReplaceIdle,replaceIdle,
    get runtimePlan(){return plan;},
    get manualClock(){return run?run.clock.manual:(looping()?'Loop':null);},
    get stats(){
      return {misses,rendered,launches,queued:run?.rows.length||0,peakQueue,
        leadMs:run?Math.max(0,(run.start+run.next/fps-current())*1000):0,
        minLeadMs:Number.isFinite(minLead)?minLead*1000:null,peakRenderMs:peakRender*1000,
        lateStarts,retimed,createdBuffers:created,reusedBuffers:reused,activeSources,peakSources,
        pooledBuffers:spare.length,audioBytes:(activeSources+spare.length)*tileBytes,
        pendingRetirements:retired.size,tileBytes:decks.reduce((sum,d)=>sum+(d.stretch?.tileBytes??0),0)};
    },
    get monitorOutput(){return output.monitorOutput;},
    get volume(){return volume;},
    set volume(x){
      if(!Number.isFinite(x))return;
      volume=Math.min(1,Math.max(0,x));output.master.gain.setTargetAtTime(volume,current(),.008);
    }};
}
