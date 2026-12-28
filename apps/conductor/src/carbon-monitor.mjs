import { createConductorReader } from './carbon-conductor.mjs';
import { createCarbonClock } from './carbon-clock.mjs';

// An audition borrows the decoded audio and the two Blood stretch workspaces.
// Exactly one queue can render at a time. Pausing retains the original clock,
// including its handoff state. Neither the draft nor its grids become current.
export function createScoreMonitor({transport,decks,busy,engine,prepareStems,notify}){
  const core=engine.carbon;
  let active=null,cache,version=0;
  const ready=()=>decks.every(Boolean)&&!busy.some(Boolean);
  const gridsFor=plan=>decks.map((d,i)=>d.scan.gridFor(plan.decks[i],plan));
  function sample(plan,grids,ta,tb,pa,pb,ra,rb,row,gestures,manual){
    const a=decks[0].scan.signals(grids[0],ta,pa,ra);
    const b=decks[1].scan.signals(grids[1],tb,pb,rb);
    const mix=manual??gestures?.values['mix.position']??-1;
    return {...core.frame({a,b,handoff:row?.handoff,mix},plan),a,b,bpmA:a.bpm,bpmB:b.bpm,gestures};
  }
  function probe(plan){
    if(!ready())return;
    const live=active?.player;
    if(live){
      const r=live.rowAt();
      const gestures=live.gesturesAt(r.timeA,r.timeB);
      const frame=active.frame(r.timeA,r.timeB,r.playA,r.playB,r.rateA,r.rateB,r,gestures);
      const stems=live.stemSignals(r.timeA,r.timeB,r.playA,r.playB,r,gestures);
      return {...frame,stems,handoff:r.handoff,harmony:live.performanceKeys(r.harmony),playing:r.playA||r.playB,leader:r.handoff?.leader??active.plan.master,
        timeA:r.timeA,timeB:r.timeB,stats:live.stats};
    }
    if(!plan?.ok)return;
    // The silent display also works while the console is stopped. Compute
    // the preview against the draft's tempo, section cues and assignments.
    if(cache?.plan!==plan || decks.some((d,i)=>cache.decks[i]!==d)){
      const grids=gridsFor(plan);
      const tracks=decks.map((d,i)=>({grid:grids[i],split:d.split,duration:d.buffer.duration}));
      cache={plan,decks:decks.slice(),grids,tracks,reader:createConductorReader(core,tracks)};
    }
    const {grids,tracks,reader}=cache;
    tracks.forEach((d,i)=>Object.assign(d,transport.state(i),{playing:true,split:decks[i].split}));
    const row=createCarbonClock(core,plan,tracks).next();
    const beat=tracks[plan.master].grid.beatAt(plan.master?row.timeB:row.timeA);
    const at=Math.max(0,beat);
    // Probe the draft's own grid. The live player's overrides and native
    // record cannot leak into this calculation, even with both decks paused.
    const gestures={beat:at,values:plan.gestures?.length?core.gestureFrame(plan,at):{}};
    const preview={cycleBeat:at%plan.cycle,playing:false,leader:plan.master,gestures};
    if(plan.gestures?.length)Object.assign(preview,
      sample(plan,grids,row.timeA,row.timeB,true,true,row.rateA,row.rateB,row,gestures));
    if(row.handoff?.relay){
      const relay=row.handoff.relay;
      const levels=[...tracks[0].split.at(row.timeA),...tracks[1].split.at(row.timeB)];
      const {gains,lights}=core.relayFrame(plan,levels,relay.schedule,relay.beat,gestures.values);
      return {...preview,handoff:row.handoff,stems:{levels,gains,lights,relay}};
    }
    const conductor=reader(plan,row.timeA,row.timeB,beat,row);
    const stems={conductor};
    if(plan.gestures?.length && plan.stems && tracks.every(d=>d.split)){
      stems.levels=[...tracks[0].split.at(row.timeA),...tracks[1].split.at(row.timeB)];
      Object.assign(stems,core.stemFrame(stems.levels,plan,beat,true,conductor,gestures.values));
    }
    return {...preview,stems};
  }
  function stop(restore=true){
    ++version;
    cache=undefined;
    const previous=active;
    active=null;
    if(!previous)return;
    previous.player?.pause();
    previous.player?.dispose?.();
    // A pending AudioContext.resume() or a fading voice may still have a
    // reference to this session, but neither needs the original PCM now.
    previous.splits.length=0;
    previous.player=null;
    // Restore precisely the previously running decks, including solo.
    const {running}=previous;
    if(restore && running.length)transport.play(running.length===2?null:running[0])
      .catch(()=>notify('Use Play to resume the original decks.'));
  }
  async function start(plan){
    if(!ready())throw Error('Load both decks and wait for analysis.');
    if(active)return update(plan);
    const id=++version;
    cache=undefined;
    let splits=decks.map(d=>d.split);
    if(plan.stems && !splits.every(Boolean)){
      const current=()=>id===version;
      splits=await Promise.all(decks.map((d,i)=>d.split??prepareStems(i,d,current)));
      if(!current())return;
      if(!splits.every(Boolean))throw Error('Stem separation is unavailable for this pair.');
    }
    const grids=gridsFor(plan);
    const running=[0,1].filter(i=>transport.state(i).playing);
    transport.pause();
    const session={plan,grids,running,splits,player:null};
    active=session;
    session.frame=(ta,tb,pa,pb,ra,rb,row,gestures)=>
      sample(session.plan,session.grids,ta,tb,pa,pb,ra,rb,row,gestures,session.mix);
    try{
      session.player=transport.audition(plan,grids,session.frame);
      splits.forEach((split,i)=>{
        if(split && !decks[i].split)session.player.setParts(i,split);
      });
      await session.player.play();
    }catch(error){
      if(id===version){stop();throw error;}
    }
  }
  function update(plan){
    if(!active?.player || plan===active.plan)return;
    if(plan.stems && !active.splits.every(Boolean))throw Error('Restart audition to prepare stems.');
    const grids=gridsFor(plan);
    active.plan=plan;
    active.grids=grids;
    active.player.configure(plan,grids);
  }
  function override(value){
    if(!active?.player || (active.mix??null)===value)return;
    active.mix=value;
    active.player.refresh();
  }
  return {start,stop,probe,update,override,
    get grids(){return active?.grids;},
    get splits(){return active?.splits;},
    get snapshot(){return active?.player?probe(active.plan):undefined;},
    get activePlan(){return active?.plan;}};
}
