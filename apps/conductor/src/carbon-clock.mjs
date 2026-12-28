import { createConductorHistory } from './carbon-conductor.mjs';

// Source-time planner shared by the sound, mix automation and display. A row
// describes one instant on the output clock. The follower is solved against
// the inverse musical grid on every step. No accumulation of rounded BPMs.
export function createCarbonClock(core,plan,tracks,resume) {
  const loops=tracks.map((d,i)=>plan.performance&&core.loopFor(plan.performance[i].loop,d));
  const looping=loops.some(Boolean);
  // Manual repetition owns the two timelines until released. A phrase cut
  // or a one-way handoff would otherwise consume the loop's source region.
  if(!looping && !resume?.strike && core.handoff?.ready(plan) && tracks.every(d=>d.grid?.reliable) &&
     (tracks.every(d=>d.playing) || (resume?.phase==='landed' && tracks[plan.transition.to].playing)))
    return core.handoff.clock(core,plan,tracks,resume);
  const leader=plan.master, follower=1-leader;
  const [a,b]=tracks.map(d=>({...d}));
  const decks=[a,b], m=decks[leader], f=decks[follower];
  // A live Stems score can acquire Counterpoint without replacing its queue.
  const capture=plan.stems?createConductorHistory(leader,decks):null;
  const enabled=!!plan.lock?.enabled;
  const reliable=decks.every(d=>d.grid && d.grid.reliable!==false);
  const limit=x=>Math.min(2,Math.max(.5,x));
  // A freely playing follower promoted during a reload keeps its current
  // speed until the next launch. Applying the leader's pace curve here
  // would introduce a rate step at the end of the protected PCM queue.
  const unpaced=!!resume?.unpaced && !f.playing;
  const pace=t=>!unpaced && enabled && m.grid && m.grid.reliable!==false
    ? core.pace(m.grid.beatAt(t),plan) : 1;
  let leaderWrapped=false;
  function wrap(d,time){
    const loop=loops[d===a?0:1];
    if(!loop)return time;
    const beat=d.grid.beatAt(time);
    const at=core.loopBeat(beat,loop.at,loop.length);
    return beat===at?time:Math.max(0,d.grid.secondsAt(at));
  }
  if(looping)for(const d of decks)if(d.playing)d.time=wrap(d,d.time);
  // A deliberate pad strike establishes a new relative phase. Neither the
  // requested sample nor the other deck moves to acquire the closest beat.
  let shift=(looping||resume?.strike) && reliable && enabled && m.playing && f.playing
    ? f.grid.beatAt(f.time)-m.grid.beatAt(m.time):null;
  const phrasing=!looping && !resume?.strike && enabled && plan.phrase?.enabled && core.arrangement;
  let route=null,edit=0,index=0,review=Infinity;
  function phraseAt(clock,base){
    if(!route || clock>=review){
      route=phrasing.arrange(plan,decks,clock,base);
      edit=index=0;
      // Replan beyond the bounded native window. Give a completed pair
      // time to remain visible, even if no future markers are available.
      review=route.pairs.length?route.pairs.at(-1).leader+plan.phrase.length
        :clock+Math.max(4,plan.phrase.length);
    }
    let cut=null;
    while(edit<route.edits.length && route.edits[edit].at<=clock+1e-9)
      cut=route.edits[edit++];
    while(index<route.pairs.length && route.pairs[index].leader<=clock+1e-9)index++;
    const next=route.pairs[index],last=route.pairs[index-1];
    return {route,index,next,last,cut,pending:route.edits[edit],
      remaining:next?Math.max(0,next.leader-clock):null};
  }
  function advance(d,dt) {
    if(!d.playing)return false;
    const next=d.time+dt;
    d.time=wrap(d,next);
    if(d.time!==next)return true;
    if(d.time<d.duration)return false;
    if(d.loop)d.time%=d.duration;
    else {d.time=d.duration;d.playing=false;}
    return true;
  }
  function next(dt=.01){
    let reason=!enabled?'free':!reliable?'pulse':!a.playing||!b.playing?'armed':'locked';
    const base=pace(m.time);
    m.rate=limit(m.speed*base);
    f.rate=f.speed;
    let phrase;
    if(reason==='locked'){
      const clock=m.grid.beatAt(m.time);
      let target;
      if(shift===null){
        // Keep the requested musical neighbourhood on seek or re-entry.
        const aligned=core.align(clock,f.grid.beatAt(f.time),plan);
        target=[aligned,aligned+1,aligned-1].map(beat=>({beat,time:f.grid.secondsAt(beat)}))
          .find(p=>p.time>=-1e-9 && p.time<f.duration-1e-9);
      }else{
        const beat=clock+shift;
        target={beat,time:f.grid.secondsAt(beat)};
      }
      if(target && loops[follower]){
        const time=wrap(f,target.time);
        if(time!==target.time)target={time,beat:f.grid.beatAt(time)};
      }
      if(target&&phrasing){
        phrase=phraseAt(clock,target.beat-clock);
        if(phrase.cut){
          const beat=clock+phrase.cut.shift;
          const time=f.grid.secondsAt(beat);
          // A changing tempo can invalidate a preplanned correction.
          // Never apply a partial edit or take the playhead out of range.
          const speed=m.rate*m.grid.tempoAt(m.time)/f.grid.tempoAt(time);
          if(time>=0 && time<f.duration && speed>=.5 && speed<=2)
            target={beat,time};
          else {route=null;phrase=undefined;}
        }
      }
      if(!target)reason='short';
      else{
        const speed=m.rate*m.grid.tempoAt(m.time)/f.grid.tempoAt(target.time);
        if(speed<.5 || speed>2)reason='range';
        else{
          f.time=Math.max(0,target.time);
          f.rate=speed;
          shift=target.beat-clock;
        }
      }
    }
    if(reason!=='locked'){shift=null;route=null;phrase=undefined;}
    const row={timeA:a.time,timeB:b.time,rateA:a.rate,rateB:b.rate,
      playA:a.playing,playB:b.playing,reason,pace:base,shift,phrase};
    if(capture)capture(row,leaderWrapped);
    if(plan.harmony)row.harmony=core.harmonic.at(plan,decks,reason);
    // Integrate the score's pace curve near the centre of this output
    // interval. The other clock follows its beat phase even across a
    // marker where one of the measured tempos changes.
    const delta=dt*limit(m.speed*pace(m.time+.5*dt*m.rate));
    const crossed=advance(m,delta);
    leaderWrapped=crossed && (m.loop||!!loops[leader]);
    if(shift===null || (crossed&&!loops[leader])){
      advance(f,dt*f.rate);
      shift=null;
    }else{
      // Integrate the follower from the unwrapped leader. Preserve the
      // relative phase across independent (even half-beat) loop boundaries.
      const unwrapped=crossed?(leader?row.timeB:row.timeA)+delta:m.time;
      const target=f.grid.secondsAt(m.grid.beatAt(unwrapped)+shift);
      const t=wrap(f,target);
      if(crossed || t!==target)shift=f.grid.beatAt(t)-m.grid.beatAt(m.time);
      if(t>=f.duration){
        if(f.loop)f.time=t%f.duration;
        else {f.time=f.duration;f.playing=false;}
        shift=null;
      }else f.time=t;
    }
    if(shift===null)route=null;
    return row;
  }
  function interpolate(p,q,u){
    if(!q||u<=0)return p;
    if(u>=1)return q;
    if(p.reason!==q.reason)return p;
    // A loop can be shorter than a beat. Never borrow beat zero from
    // the next pass while the clock still reports the outgoing source.
    if(leader?q.timeB<p.timeB:q.timeA<p.timeA)return p;
    if(looping && (q.timeA<p.timeA || q.timeB<p.timeB))return p;
    const lerp=(x,y)=>Math.abs(y-x)>.025?x:x+(y-x)*u;
    const s={...p,timeA:lerp(p.timeA,q.timeA),timeB:lerp(p.timeB,q.timeB)};
    if(s.reason==='locked'){
      const x=leader?s.timeB:s.timeA;
      const y=f.grid.secondsAt(m.grid.beatAt(x)+s.shift);
      if(y>=0 && y<f.duration) {
        const ratio=m.grid.tempoAt(x)/f.grid.tempoAt(y);
        if(leader===0){s.timeB=y;s.rateB=s.rateA*ratio;}
        else {s.timeA=y;s.rateA=s.rateB*ratio;}
      }else return p; // Hold the last matched pair over a loop seam.
      if(p.phrase?.next)s.phrase={...p.phrase,remaining:Math.max(0,p.phrase.next.leader-m.grid.beatAt(x))};
    }
    // Interpolation can cross the decision boundary just before the
    // next 100 Hz sample. Use the same captured position as that sample,
    // including a follower correction on this beat.
    if(q.stemBeats && p.stemBeats!==q.stemBeats &&
       Math.floor(Math.max(0,m.grid.beatAt(leader?s.timeB:s.timeA))+1e-8)===q.stemBeats[0].beat)
      s.stemBeats=q.stemBeats;
    return s;
  }
  // State at the first unqueued PCM sample, after integration of the
  // final row (including tempo changes, loops and end-of-file).
  const cursor=i=>({time:decks[i].time,playing:decks[i].playing});
  return {next,interpolate,cursor,unpaced,manual:looping?'Loop':resume?.strike?'Hot cue':null};
}
