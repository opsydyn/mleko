// An audition borrows the decoded audio and the two Blood stretch workspaces.
// Exactly one queue can render at a time. Pausing retains the original clock,
// including its handoff state. Neither the draft nor its grids become current.
export function createScoreMonitor({transport,decks,busy,engine,prepareStems,notify}){
  const core=engine.carbon;
  let active=null,cache,version=0;
  const ready=()=>decks.every(Boolean)&&!busy.some(Boolean);
  const gridsFor=plan=>decks.map((d,i)=>d.scan.gridFor(plan.decks[i],plan));
  function probe(plan){
    if(!ready())return;
    const live=active?.player;
    if(live){
      const r=live.rowAt();
      const frame=active.frame(r.timeA,r.timeB,r.playA,r.playB,r.rateA,r.rateB,r);
      const stems=live.stemSignals(r.timeA,r.timeB,r.playA,r.playB,r);
      return {...frame,stems,harmony:live.performanceKeys(r.harmony),playing:r.playA||r.playB,leader:r.handoff?.leader??active.plan.master,
        timeA:r.timeA,timeB:r.timeB,stats:live.stats};
    }
    if(!plan?.ok)return;
    // The silent display also works while the console is stopped. Compute
    // the preview against the draft's tempo, section cues and assignments.
    if(cache?.plan!==plan || decks.some((d,i)=>cache.decks[i]!==d)){
      const grids=gridsFor(plan);
      const tracks=decks.map((d,i)=>({grid:grids[i],split:d.split,duration:d.buffer.duration}));
      cache={plan,decks:decks.slice(),tracks,reader:createConductorReader(core,tracks)};
    }
    const {tracks,reader}=cache;
    tracks.forEach((d,i)=>Object.assign(d,transport.state(i),{playing:true,split:decks[i].split}));
    const row=createCarbonClock(core,plan,tracks).next();
    const beat=tracks[plan.master].grid.beatAt(plan.master?row.timeB:row.timeA);
    const conductor=reader(plan,row.timeA,row.timeB,beat,row);
    return {cycleBeat:Math.max(0,beat)%plan.cycle,stems:{conductor},playing:false,leader:plan.master};
  }
  function stop(){
    ++version;
    cache=undefined;
    const previous=active;
    active=null;
    if(!previous)return;
    previous.player?.pause();
    // Restore precisely the previously running decks, including solo.
    const {running}=previous;
    if(running.length)transport.play(running.length===2?null:running[0])
      .catch(()=>notify('Use Play to resume the original decks.'));
  }
  async function start(plan){
    if(!ready())throw Error('Load both decks and wait for analysis.');
    if(active)return update(plan);
    const id=++version;
    if(plan.stems && decks.some(d=>!d.split)){
      await Promise.all(decks.map((d,i)=>d.split?null:prepareStems(i,d)));
      if(id!==version)return;
      if(decks.some(d=>!d.split))throw Error('Stem separation is unavailable for this pair.');
    }
    const grids=gridsFor(plan);
    const running=[0,1].filter(i=>transport.state(i).playing);
    transport.pause();
    const session={plan,grids,running,player:null};
    active=session;
    session.frame=(ta,tb,pa,pb,ra,rb,row)=>{
      const a=decks[0].scan.signals(session.grids[0],ta,pa,ra);
      const b=decks[1].scan.signals(session.grids[1],tb,pb,rb);
      return {...core.frame({a,b,handoff:row?.handoff,mix:session.mix??-1},session.plan),a,b,bpmA:a.bpm,bpmB:b.bpm};
    };
    try{
      session.player=transport.audition(plan,grids,session.frame);
      await session.player.play();
    }catch(error){
      if(id===version){stop();throw error;}
    }
  }
  function update(plan){
    if(!active?.player || plan===active.plan)return;
    if(plan.stems && decks.some(d=>!d.split))throw Error('Restart audition to prepare stems.');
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
    get snapshot(){return active?.player?probe(active.plan):undefined;},
    get activePlan(){return active?.plan;}};
}
