// A session contains user choices, never a serialized Wasm heap, computed
// gains, trusted deck clocks, or an executable automation graph. Rebuild
// the selected transition against the newly checked score and recordings.
export function prepareCarbonRecall(engine,plan,prepared,state){
  const core=engine.carbon;
  if(state.rotation)plan=core.orient(plan,state.rotation.leader,state.rotation.bias);
  const tracks=prepared.map(({grid,buffer,split},i)=>{
    const {time,speed,tune,loop}=state.decks[i], duration=buffer.duration;
    if(!(duration>0 && time>=0 && time<=duration+1/48000 && grid?.beatAt) ||
        (plan.stems&&!split))throw Error('Session position or stems do not match deck '+'AB'[i]);
    const stretch=engine.stretchDeck(i,buffer);
    if(stretch.hop!==960)throw Error('Incompatible Carbon grain length');
    return {grid,split,stretch,duration,playing:false,time:Math.min(duration,time),speed,tune,loop};
  });
  const saved=state.handoff;
  let resume=state.phase==='strike'?{strike:true}:undefined;
  if(saved){
    const invalid=()=>{throw Error('Saved handoff does not match these recordings and score');};
    if(resume || !core.handoff.ready(plan) || tracks.some((t,i)=>!t.grid.reliable ||
        core.loopFor(plan.performance?.[i]?.loop,t)))invalid();
    const {from,to,duration}=plan.transition;
    const bias=plan.lock.offset>.5?plan.lock.offset-1:plan.lock.offset;
    const cues=[];
    cues[from]=saved.leader-duration;
    cues[to]=saved.follower+bias-duration;
    // Re-evaluate from the head of the crossfade. Ranking at the playhead
    // would omit a pair whose overlap is already underway.
    const candidates=core.handoff.rank(core,plan,tracks.map((d,i)=>({
      ...d,time:d.grid.secondsAt(cues[i])
    })));
    const pair=candidates.find(p=>p.leader===saved.leader&&p.follower===saved.follower);
    if(!pair)invalid();
    const now=tracks[from].grid.beatAt(tracks[from].time);
    if(!saved.landed && (now>pair.leader+.02 || saved.elapsed!==0))invalid();
    resume={phase:saved.landed?'landed':now>=pair.start?'mixing':'waiting',
      leader:saved.landed?to:from,options:[pair],pair,elapsed:saved.elapsed};
  }
  return {tracks,resume,...(state.rotation?{rotation:state.rotation}:{})};
}
