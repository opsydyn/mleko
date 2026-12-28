// The .mleko score owns only musical positions. Device routing, monitor
// volume and meter history belong to this window and never cross the editor.
function installCueSurface(){
  const {phones,meter}=transport.enablePerformance();
  const core=engine.carbon, empty=Object.freeze([null,null,null,null]);
  const clock=i=>({grid:decks[i]?.grid,duration:transport.state(i).duration});
  // The animation clock sleeps on pause. Finish decaying the 3 s meter
  // window without leaving a second rendering loop running in the player.
  let wasPlaying=false,tail=0;
  function transportChanged(){
    const playing=transport.state(0).playing||transport.state(1).playing;
    if(playing)clearTimeout(tail);
    if(!playing && wasPlaying){
      let ticks=33;
      const settle=()=>{
        if(disposed || wasPlaying)return;
        hardware?.syncMeter();
        if(--ticks)tail=setTimeout(settle,110);
      };
      tail=setTimeout(settle,110);
    }
    wasPlaying=playing;
    for(const id of ['phraseLock','handoffLock']){
      const button=$(id);
      button.dataset.held=transport.manualClock||'';
    }
  }
  function checkRegion(i){
    const rule=plan.performance?.[i].loop;
    if(rule?.enabled && decks[i] && !core.loopFor(rule,clock(i))){
      notify(letters[i]+' · Loop bypassed · '+(decks[i].grid.reliable?'Region outside recording':'Set the tempo in Edit score'));
    }
  }
  function channel(i){
    const d=decks[i],st=transport.state(i),config=plan.performance?.[i];
    const ready=!!d&&!busy[i],grid=ready&&!!d.grid.reliable;
    const beat=grid?Math.max(0,d.grid.beatAt(st.time)):0;
    const pads=config?.pads??empty,rule=config?.loop;
    const loop=!!core.loopFor(rule,clock(i));
    const active=grid?pads.findIndex(t=>t!==null&&beat>=t-1e-7&&beat<t+.25):-1;
    return {ready,grid,beat,pads,active,length:rule?.length??4,loop};
  }
  function read(){
    return {decks:[channel(0),channel(1)],phones:phones.state,meter:meter.read()};
  }
  function write(text,strike){
    const draft=core.check(text);
    if(!draft.ok)throw Error(draft.message);
    apply(text,draft,true,strike);
  }
  function perform(action,i,value){
    if(disposed)return;
    if(action==='reset')return meter.reset();
    if(['mode','blend','level'].includes(action)){
      const next=phones.configure({[action]:value});
      if(action==='mode')notify({
        main:'Stereo main on outputs 1–2',
        cue:'Phones replace main · Select PFL on a playing deck',
        split:'Left · phones   /   Right · mono main',
        four:'Main on 1–2 · Phones on 3–4'
      }[next.mode]);
      return;
    }
    if(i!==0 && i!==1)throw RangeError('Choose deck A or B');
    const state=channel(i);
    if(!state.ready)throw Error('Wait for the deck to finish loading');
    if(action==='pfl'){
      const pfl=phones.state.pfl;
      pfl[i]=!pfl[i];
      phones.configure({pfl});
      if(pfl[i] && phones.state.mode==='main')notify('PFL selected · Choose CUE, SPLIT or 4 CH to listen');
      return;
    }
    if(!state.grid)throw Error('Set a reliable tempo in Edit score to use the beat grid');
    const {grid,duration}=clock(i),syntax=carbonSyntax(source);
    const rule=plan.performance?.[i].loop;
    if(action==='pad'||action==='clear'){
      const slot=value;
      if(!Number.isInteger(slot)||slot<0||slot>3)throw RangeError('Select a hot cue');
      if(action==='clear')return write(syntax.setPad(i,slot,null));
      const at=state.pads[slot]??core.captureBeat(state.beat,1);
      const time=grid.secondsAt(at);
      if(at<0 || !(time>=-1e-8 && time<duration-1e-8))
        throw Error('Cue outside this recording · Clear the pad to record a new cue');
      if(state.pads[slot]===null){
        write(syntax.setPad(i,slot,at));
        notify(letters[i]+' · Pad '+(slot+1)+' stored at '+at+'beat');
        return;
      }
      const release=state.loop && (at<rule.at || at>=rule.at+rule.length)
        ? strike=>write(carbonSyntax(source).setBeatLoop(i,{enabled:false}),strike):null;
      return transport.fire(i,Math.max(0,time),release).then(played=>{
        if(played)stageControls?.strike('cue');
        return played;
      });
    }
    if(action!=='length' && action!=='loop')throw Error('Unknown performance control');
    if(action==='loop' && state.loop)return write(syntax.setBeatLoop(i,{enabled:false}));
    const length=action==='length'?value:state.length;
    if(![.5,1,2,4,8,16].includes(length))throw RangeError('Unsupported beat loop length');
    const enabled=action==='loop'||state.loop;
    const at=action==='loop'?core.captureBeat(state.beat,length):rule?.at??0;
    if(enabled && (at<0 || !core.loopFor({enabled,at,length},{grid,duration})))
      throw Error('Loop does not fit · Shorten it or move earlier in the track');
    write(syntax.setBeatLoop(i,{at,length,enabled}));
    if(enabled && action==='loop')notify(letters[i]+' · Loop from '+at+'beat · Phrase jumps and handoff paused');
  }
  function act(action,i=0,value){
    try{
      const result=perform(action,i,value);
      if(action==='loop')stageControls?.strike('loop');
      refresh();
      return result?.catch(error=>notify(error.message));
    }catch(error){notify(error.message);}
  }
  return Object.freeze({read,act,transportChanged,checkRegion});
}

function paintCues(c,w,h,i,d,duration){
  const config=plan.performance?.[i];
  if(!config || !d.grid.reliable)return;
  const x=at=>d.grid.secondsAt(at)*w/duration;
  const loop=engine.carbon.loopFor(config.loop,{grid:d.grid,duration});
  if(loop){
    const left=x(loop.at),width=x(loop.at+loop.length)-left;
    c.fillStyle='#89edd229';c.fillRect(left,0,width,h);
    c.fillStyle='#89edd2';c.fillRect(left,0,width,3);
  }
  for(const at of config.pads)if(at!==null){
    const px=x(at);
    if(px<0||px>=w)continue;
    c.fillStyle='#fff3e4';c.fillRect(px,h*.58,2,h*.42);
    c.fillRect(px,h-7,9,7);
  }
}
