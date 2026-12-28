// Read only the snapshot for the audible row. A look-ahead PCM render must
// never advance a key edge or consume a manual gesture before it is heard.
export function createStageSignals(core) {
  const stems=['vocals','drums','sub','harmony'], sections=['buildup','drop','breakdown'];
  const pulses=['gesture.fader','gesture.cue','gesture.loop','gesture.jog','key.change'];
  const ends=new Float64Array(pulses.length);
  const clamp=n=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):0;
  let prior=[-1,-1], active=false;
  function reset(){
    ends.fill(0);
    prior=[-1,-1];
    active=false;
  }
  function strike(kind,now){
    const index=pulses.indexOf('gesture.'+kind);
    if(index<0)throw RangeError('Unknown live gesture');
    // Wall time also runs when the AudioContext is suspended or paused.
    ends[index]=now+550;
    active=true;
  }
  function read(plan,frame,now){
    const values={},h=frame.handoff,k=frame.harmony;
    const weights=frame.stems?.relay?.weights??h?.relay?.weights;
    const playing=frame.a.playing||frame.b.playing;
    for(let i=0;i<2;i++){
      const deck=i?frame.b:frame.a,prefix=plan.decks[i].name+'.';
      for(const port of ['energy','bass','air','hit'])
        values[prefix+port]=deck.playing?clamp(deck[port]):0;
      for(const section of sections)
        values[prefix+section]=deck.playing&&deck.section===section?clamp(deck.sectionAmount):0;
      // Follow the stem bus after routing, mute, solo and sidechain, before
      // the deck fader. This still works when legacy motion is set to none.
      for(let j=0;j<4;j++){
        const n=i*4+j;
        values[prefix+stems[j]]=deck.playing?clamp(frame.stems?.levels[n]*frame.stems?.gains[n]):0;
      }
      const key=i?k?.outputB:k?.outputA;
      const known=key>=0 && (i?k.b:k.a)?.confidence>=(plan.harmony?.confidence??0);
      const next=known&&deck.playing?key:-1;
      if(prior[i]>=0 && next>=0 && next!==prior[i])ends[4]=now+900;
      prior[i]=next;
    }
    for(const port of ['position','pull','scatter','flash'])
      values['mix.'+port]=clamp(frame[port==='position'?'mix':port]);
    // Prefer the scored bridge envelope. In normal harmonic matching use
    // the largest pitch correction as a fraction of the score's limit.
    values['key.tension']=playing?clamp(h?.tension??(Math.max(
      frame.a.playing?Math.abs(k?.shiftA??0):0,frame.b.playing?Math.abs(k?.shiftB??0):0)/Math.max(1,plan.harmony?.limit??1))):0;
    values['handoff.progress']=clamp(h?.progress);
    for(let j=0;j<4;j++){
      const incoming=4*(1-plan.master)+j;
      values['handoff.'+(j===2?'bass':stems[j])]=clamp(weights?.[incoming]);
    }
    active=false;
    for(let j=0;j<pulses.length;j++){
      const x=clamp((ends[j]-now)/(j===4?900:550));
      // A zero-slope start and finish avoid a harsh visual cutoff.
      values[pulses[j]]=x*x*(3-2*x);
      if(x>0)active=true;
    }
    return {values,params:core.project(plan,values)};
  }
  return {strike,read,reset,get active(){return active;}};
}
