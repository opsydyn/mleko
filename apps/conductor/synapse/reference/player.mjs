// Cue only the selected excerpts. Both sources start on one audio clock.
// Irregular phrase lengths need the same pre-roll and tail on both decks.
export function cueRange(row){
  const pair=[row.mix,row.ref];
  if(row.mix.boundary===undefined)return {duration:Math.min(...pair.map(p=>p.duration)),lead:0};
  const lead=Math.min(...pair.map(p=>p.boundary-p.at));
  return {lead,duration:lead+Math.min(...pair.map(p=>p.at+p.duration-p.boundary))};
}
export function player(){
  let context,active=[],generation=0;
  function stop(){
    generation++;
    for(const {source,gain} of active){
      gain.gain.setTargetAtTime(0,context.currentTime,.004);
      source.stop(context.currentTime+.03);
    }
    active=[];
  }
  function switchTo(side,matched){
    if(!active.length)return;
    const target=Math.min(...active.map(a=>a.level));
    // Never boost. Keep common sample headroom even in original mode.
    const trim=.75/Math.max(1,...active.map(a=>a.peak));
    active.forEach(({gain,level},i)=>{
      const factor=matched&&target> -70?10**((target-level)/20):1;
      gain.gain.setTargetAtTime(i===side?trim*factor:0,context.currentTime,.007);
    });
  }
  async function start(songs,row,side,matched){
    stop();
    const ticket=generation;
    context??=new AudioContext();
    await context.resume();
    if(ticket!==generation)return;
    const pair=[row.mix,row.ref];
    const {lead,duration}=cueRange(row);
    const next=songs.map(({rate,left,right},i)=>{
      // For a transition, centre the same amount of lead-in on both sides.
      const start=pair[i].boundary===undefined?pair[i].at:pair[i].boundary-lead;
      const at=Math.max(0,Math.round(rate*start)),n=Math.min(left.length-at,Math.round(rate*duration));
      const buffer=context.createBuffer(2,n,rate);
      for(const [c,data] of [left,right].entries()){
        const dst=buffer.getChannelData(c);
        dst.set(data.subarray(at,at+n));
        const fade=Math.min(n>>1,Math.round(rate*.005));
        for(let j=0;j<fade;j++){dst[j]*=j/fade;dst[n-1-j]*=j/fade}
      }
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=buffer;source.loop=true;source.loopEnd=duration;
      gain.gain.value=0;
      source.connect(gain).connect(context.destination);
      return {source,gain,level:pair[i].level,peak:pair[i].peak};
    });
    active=next;
    const at=context.currentTime+.025;
    for(const a of active)a.source.start(at);
    switchTo(side,matched);
  }
  return {start,switchTo,stop};
}
