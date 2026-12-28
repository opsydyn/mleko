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
  const fade=.008, tile=16, horizon=borrowed?2.6:1.40;
  const decks=borrowed?.decks??Array.from({length:2},()=>({
    grid:null,duration:0,stretch:null,playing:false,time:0,speed:1,tune:0,loop:false,ticket:0
  }));
  const slots=i=>i===null?[0,1]:[i];
  let run=null,timer=null,resume,volume=.72,plan=borrowed?.plan??engine.carbon.current;
  let misses=0, rendered=0;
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
    if(engine.carbon.handoff?.ready(plan)&&plan.transition.bass==='exchange'){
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
  function stemSignals(ta,tb,pa,pb,row){
    if(!plan.stems)return;
    const levels=[...(pa && decks[0].split?.at(ta)||[0,0,0,0]),
                  ...(pb && decks[1].split?.at(tb)||[0,0,0,0])];
    // Use the leader's actual source position. This keeps the arrangement
    // on the same grid as the visuals through seeks, loops and tempo drift.
    const beat=plan.counterpoint?.enabled ? decks[plan.master].grid?.beatAt(plan.master?tb:ta)??0 : 0;
    const conductor=pa&&pb?decide(plan,ta,tb,beat,row):undefined;
    return {levels,...engine.carbon.stemFrame(levels,plan,beat,!!(pa&&pb),conductor),
      ...(conductor?{conductor}:{})};
  }
  function scheduleParts(at,row,prime=false){
    if(!plan.stems)return;
    const {gains}=stemSignals(row.timeA,row.timeB,row.playA,row.playB,row);
    run.voices.forEach((v,i)=>v?.parts?.forEach(({bus},k)=>{
      bus.gain[prime?'setValueAtTime':'linearRampToValueAtTime'](gains[i*4+k],at);
    }));
  }
  function refreshParts(){
    if(!run)return;
    const now=current(), at=Math.max(run.start,now+.014);
    for(const v of run.voices)v?.parts?.forEach(({bus})=>{
      const value=bus.gain.value;
      output.hold(bus.gain,now);
      bus.gain.setValueAtTime(value,now);
    });
    scheduleParts(at,rowAt(at));
    for(let j=0;j<run.rows.length;j++){
      const t=run.start+(run.base+j)/fps;
      if(t>at+1e-8)scheduleParts(t,run.rows[j]);
    }
  }
  function automation(at,row,prime=false,refreshMix=false){
    if(!refreshMix)scheduleParts(at,row,prime);
    const f=evaluate(row.timeA,row.timeB,row.playA,row.playB,row.rateA,row.rateB,row);
    for(let i=0;i<2;i++){
      const v=run.voices[i];if(!v)continue;
      const time=i?row.timeB:row.timeA, rate=i?row.rateB:row.rateA;
      const play=i?row.playB:row.playA;
      const end=play?(decks[i].loop?1:Math.max(0,Math.min(1,(decks[i].duration-time)/(.014*rate)))):0;
      const method=prime?'setValueAtTime':'linearRampToValueAtTime';
      if(v.low&&!refreshMix)v.low.gain[method](row.handoff?(i?row.handoff.bassB:row.handoff.bassA):0,at);
      v.dry.gain[method]((i?f.gainB:f.gainA)*end,at);
      v.wet.gain[method]((i?f.wetB:f.wetA)*end,at);
      const delay=(i?f.delayB:f.delayA)*60/(i?f.bpmB:f.bpmA);
      if(!refreshMix)setTap(v,at,Math.max(0,Math.min(delay,8)));
    }
  }
  function refresh(){
    if(!run)return;
    const now=current(),at=Math.max(now,run.start);
    // Fader gestures replace queued automation, without losing any PCM.
    for(const v of run.voices)if(v){
      for(const param of [v.dry.gain,v.wet.gain])output.hold(param,now);
    }
    if(now<run.start)automation(at,run.rows[0],true,true);
    for(let j=0;j<run.rows.length;j++){
      const t=run.start+(run.base+j)/fps;
      if(t>at+1e-8)automation(t,run.rows[j],false,true);
    }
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
  function renderTile(i,rows){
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
      plan.stems?d.split.parts:undefined);
    return pcm.parts??[pcm];
  }
  function submit(i,streams,at,skip){
    const v=run.voices[i];
    if(!v||!streams)return;
    streams.forEach(([l,r,dl,dr],k)=>{
      const part=v.parts?.[k];
      schedule(v,l,r,at,skip,part?.bus??v.sum);
      if(v.compare)schedule(v,dl,dr,at,skip,part?.delta??v.difference);
    });
  }
  function schedule(v,l,r,at,skip,input){
    const chunk=context.createBuffer(2,l.length,sampleRate);
    chunk.copyToChannel(l,0);
    chunk.copyToChannel(r,1);
    const node=context.createBufferSource();
    node.buffer=chunk;
    const source=v.low??v.sum??node;
    if(input)node.connect(input);
    else if(v.low)node.connect(v.low);
    if(source===node||!v.connected){
      source.connect(v.dry);
      for(const tap of v.taps)source.connect(tap.delay);
      v.connected=true;
    }
    node.onended=()=>{
      v.sources.delete(node);node.disconnect();
      if(v.retired && !v.sources.size)disconnect(v);
    };
    v.sources.add(node);
    // Every tile is addressed from the original launch in integer output
    // frames. A late timer can skip an expired prefix, never move a beat.
    if(skip<chunk.duration)node.start(at+skip,skip);
    else {v.sources.delete(node);node.disconnect();}
  }
  function prepare(clock){
    const rows=Array.from({length:tile},()=>clock.next(1/fps));
    return {rows,a:renderTile(0,rows),b:renderTile(1,rows)};
  }
  function extend(block=prepare(run.clock)){
    const start=run.start+run.next/fps;
    const {rows,a,b}=block;
    for(let j=0;j<tile;j++){
      run.rows.push(rows[j]);
      automation(start+j/fps,rows[j],run.next===0 && j===0);
    }
    // Both deck projections are complete. Use one launch instant and
    // one recovery offset, even if the second render took longer.
    const skip=Math.max(0,current()-start);
    submit(0,a,start,skip);submit(1,b,start,skip);
    run.next+=tile;rendered+=tile;
    if(!active(rows.at(-1)))run.ended=true;
  }
  function disconnect(v){
    for(const p of v.parts??[]){p.bus.disconnect();p.delta?.disconnect();}
    v.low?.disconnect();v.difference?.disconnect();v.sum?.disconnect();
    for(const {gain,delay} of v.taps){gain.disconnect();delay.disconnect();}
    for(const node of [v.dry,v.wet,v.output])node.disconnect();
  }
  function retire(at){
    if(timer!==null)clearInterval(timer);
    timer=null;
    if(!run)return;
    for(const v of run.voices)if(v){
      v.retired=true;
      output.hold(v.output.gain,at);
      v.output.gain.linearRampToValueAtTime(0,at+fade);
      for(const node of v.sources)node.stop(at+fade);
      if(!v.sources.size)disconnect(v);
    }
    run=null;
  }
  function capture(at){
    const row=rowAt(at);
    resume=row.handoff;
    decks[0].time=row.timeA;decks[0].playing=row.playA;
    decks[1].time=row.timeB;decks[1].playing=row.playB;
  }
  function pump(){
    if(!run)return;
    const now=current();
    let index=Math.floor((now-run.start)*fps);
    if(!run.ended && index>=run.next){
      // After tab suspension recover in phase, without allocating a backlog
      // of expired audio. Both players resume at the last queued position.
      misses++;capture(now);retire(now);launch(now+lead());return;
    }
    let blocks=0;
    while(!run.ended && run.next<index+horizon*fps){
      extend();
      // Refill incrementally to leave room for input and drawing.
      if(plan.stems && run.next-index>38){
        if(!borrowed || ++blocks>=2)break;
      }
    }
    const trim=Math.min(index-2-run.base,run.rows.length-2);
    if(trim>0){run.rows.splice(0,trim);run.base+=trim;}
    const point=rowAt(now);
    const changed=point.playA!==decks[0].playing||point.playB!==decks[1].playing;
    if(changed){
      capture(now);
      if(!active(point))retire(now);
      onChange();
    }
  }
  function launch(start,idle=true){
    if(!decks.some(d=>d.playing))return;
    const clock=createCarbonClock(engine.carbon,plan,decks,resume);
    for(const d of decks)if(d.playing)d.stretch.reset();
    // Cold stem projection can outlast the normal lead on a busy host.
    // Prepare both decks before committing the first automation timestamp.
    // Live replacements still meet the outgoing graph at its fixed fade.
    const first=idle && plan.stems?prepare(clock):undefined;
    if(first)start=Math.max(start,current()+.070);
    const voices=decks.map(d=>d.playing?makeVoice(start,d):null);
    run={clock,voices,start,base:0,next:0,rows:[],ended:false};
    extend(first);pump();
    if(run && timer===null)timer=setInterval(pump,65);
  }
  function replace(edit){
    // Schedule old and replacement buses to cross at the same instant.
    const now=current(),at=now+lead(),idle=!run;
    if(run)capture(at);
    edit();
    const playing=decks.some(d=>d.playing);
    retire(playing?at:now);
    launch(at,idle);
    onChange();
  }
  function load(i,buffer,grid,split){
    if(!(buffer?.duration>0 && grid?.beatAt))throw TypeError('Missing recording or grid');
    const stretch=engine.stretchDeck(i,buffer);
    if(stretch.hop!==sampleRate*2/fps)throw Error('Incompatible Carbon grain length');
    const d=decks[i];
    const set=()=>{
      resume=undefined;
      d.ticket++;
      Object.assign(d,{grid,split,duration:buffer.duration,stretch,playing:false,loop:false,time:0,speed:1,tune:0});
    };
    if(run)replace(set);
    else {set();onChange();}
  }
  function setParts(i,split){
    const install=()=>{decks[i].split=split;};
    if(run && plan.stems)replace(install);
    else install();
  }
  function configure(next,grids){
    if(plan.stems && next.stems &&
        JSON.stringify({...plan,stems:undefined,counterpoint:undefined,conduct:undefined})===
        JSON.stringify({...next,stems:undefined,counterpoint:undefined,conduct:undefined})){
      // Only the stem gains need re-queuing for scene edits. Entering or
      // leaving Counterpoint also switches the deck fader's automation.
      const balance=!!plan.counterpoint?.enabled!==!!next.counterpoint?.enabled;
      plan=next;
      refreshParts();
      if(balance)refresh();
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
    if(context.state!=='running')await context.resume();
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
      resume=undefined;
      d.ticket++;
      d.time=Math.max(0,Math.min(d.duration,relative?d.time+time:time));
      if(d.time>=d.duration)d.playing=false;
    });
  }
  function restartPair(){
    replace(()=>{
      resume=undefined;
      for(const d of decks){d.ticket++;d.time=0;}
    });
  }
  function cueHandoff(pair){
    if(!pair||!engine.carbon.handoff?.ready(plan)||!decks.every(d=>d.grid?.reliable))return false;
    const m=decks[plan.master],f=decks[1-plan.master];
    const start=pair.leader-plan.transition.duration;
    const x=m.grid.secondsAt(start),y=f.grid.secondsAt(start+pair.shift);
    if(!(x>=-1e-7&&y>=-1e-7&&x<m.duration&&y<f.duration))return false;
    replace(()=>{
      m.time=Math.max(0,x);f.time=Math.max(0,y);
      resume={phase:'mixing',leader:plan.master,options:[pair]};
      m.ticket++;f.ticket++;
      if(m.playing||f.playing)m.playing=f.playing=true;
    });
    return true;
  }
  function cuePair(pair){
    if(!plan.phrase?.enabled || !plan.lock?.enabled || !decks.every(d=>d.grid?.reliable))return false;
    const m=decks[plan.master],f=decks[1-plan.master];
    const bias=plan.lock.offset>0.5?plan.lock.offset-1:plan.lock.offset;
    const start=Math.min(4,pair.leader-m.grid.beatAt(0),pair.follower+bias-f.grid.beatAt(0));
    if(!Number.isFinite(start)||start<0)return false;
    const a=m.grid.secondsAt(pair.leader-start),b=f.grid.secondsAt(pair.follower+bias-start);
    if(a>=m.duration||b>=f.duration)return false;
    replace(()=>{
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
    return createLockedTransport(context,frame,()=>{},engine,{decks:copies,output,plan:score});
  }
  return {play,pause,seek,nudge,audition,restartPair,cuePair,cueHandoff,load,setParts,stemSignals,configure,setLoop,setRate,setTune,performanceKeys,trimDeck,refresh,state,rowAt,preview,forecast,pump,enableMeters,levels,
    get stats(){return {misses,rendered,queued:run?.rows.length||0};},
    get volume(){return volume;},
    set volume(x){
      if(!Number.isFinite(x))return;
      volume=Math.min(1,Math.max(0,x));output.master.gain.setTargetAtTime(volume,current(),.008);
    }};
}
