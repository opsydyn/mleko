// Test-only observers on the page delivered to the user. Inspect the real
// scheduling API, without substituting a test clock or modifying the player.
() => {
  const t=mleko.transport, {master,conduct}=mleko.plan;
  const grids=[mleko.deck(0).grid,mleko.deck(1).grid], duration=[0,1].map(i=>t.state(i).duration);
  const r={rows:0,starts:0,ended:0,trims:0,late:0,gaps:0,maxQueued:0,maxActive:0,
    unlocked:0,phase:0,tempo:0,wraps:[0,0],switches:0,continuityErrors:0,
    minLeadMs:Infinity,maxSeamStep:0,maxStep:0,visualChecks:0,stale:0,
    decisions:[],history:[],issues:[]};
  const issue=message=>{if(r.issues.length<10)r.issues.push(message);};
  const same=(a,b)=>a.every((x,i)=>x===b[i]);
  const round=n=>Math.round(n*1000)/1000;
  let ctx, epoch, first, lastTimes, lastWeights, previous;
  function inspect(time){
    const row=t.rowAt(time+1e-8), f=mleko.snapshot(row), s=f.stems, c=s.conductor;
    const times=[row.timeA,row.timeB], beats=times.map((x,i)=>grids[i].beatAt(x));
    if(row.reason!=='locked'||!row.playA||!row.playB)r.unlocked++;
    r.phase=Math.max(r.phase,Math.abs(beats[1-master]-beats[master]-row.shift));
    r.tempo=Math.max(r.tempo,Math.abs(f.a.bpm-f.b.bpm));
    if(!c||![...times,...s.gains,...s.lights,...s.scene.weights].every(Number.isFinite)){
      issue('Invalid live frame at '+r.rows);
      return;
    }
    const seam=times.map((x,i)=>lastTimes && lastTimes[i]>duration[i]-.04 && x<1);
    for(let i=0;i<2;i++){
      if(seam[i])r.wraps[i]++;
      if(times[i]<0||times[i]>=duration[i])issue('Position outside recording '+i);
    }
    const weights=s.scene.weights;
    if(lastWeights){
      const step=Math.max(...weights.map((x,i)=>Math.abs(x-lastWeights[i])));
      r.maxStep=Math.max(step,r.maxStep);
      if(seam[master])r.maxSeamStep=Math.max(step,r.maxSeamStep);
    }
    const prev=r.decisions.at(-1);
    if(!prev||seam[master]||prev.at!==c.at){
      if(prev){
        if(!seam[master] && c.at!==prev.at+conduct.every)issue('Skipped decision '+c.at);
        if(!same(c.from,prev.sources))r.continuityErrors++;
        if(!same(c.sources,prev.sources))r.switches++;
      }
      r.decisions.push({sec:round(time-epoch),at:c.at,loop:r.wraps[master],section:c.section,
        focus:c.focus,confidence:round(c.confidence),sources:c.sources,from:c.from,
        detected:c.evidence.map(e=>e.section),times:times.map(round)});
    }else if(!same(c.sources,prev.sources)||c.focus!==prev.focus||c.section!==prev.section){
      issue('Decision changed away from an anchor at '+r.rows);
    }
    lastTimes=times;
    lastWeights=weights;
    r.rows++;
  }
  const proto=AudioBufferSourceNode.prototype, start=proto.start;
  let lowest=Infinity;
  proto.start=function(when,offset=0,...rest){
    if(!ctx){ctx=this.context;epoch=when;first=performance.now();}
    const n=r.starts++, index=n%16;
    if(index===0){
      if(previous!==undefined && Math.abs(when-previous-.16)>1e-7)r.gaps++;
      previous=when;
    }else if(when!==previous)r.gaps++;
    if(this.buffer.duration!==.16 || this.buffer.sampleRate!==48000 || this.buffer.numberOfChannels!==2)
      issue('Unexpected channel layout or duration');
    this.addEventListener('ended',()=>r.ended++,{once:true});
    r.maxActive=Math.max(r.maxActive,r.starts-r.ended);
    const lead=(when-ctx.currentTime)*1000;
    if(offset>0)r.trims++;
    if(lead<=0)r.late++;
    r.minLeadMs=Math.min(r.minLeadMs,lead);
    lowest=Math.min(lowest,lead);
    const result=start.call(this,when,offset,...rest);
    if(index===15){
      for(let k=0;k<16;k++)inspect(when+k/100);
      const sec=Math.floor(when-epoch);
      if(!r.history.length || r.history.at(-1).sec!==sec){
        r.history.push({sec,lead:round(lowest),active:r.starts-r.ended});
      }
      r.history.at(-1).lead=Math.min(r.history.at(-1).lead,round(lowest));
      lowest=Infinity;
    }
    return result;
  };
  window.runningTime=()=>ctx?ctx.currentTime-epoch:-1;
  window.checkpoint=()=>({seconds:round(runningTime()),starts:r.starts,wraps:r.wraps,phase:r.phase,
    visual:r.visualChecks,stale:r.stale,errors:r.issues,late:r.late,trims:r.trims,
    gaps:r.gaps,badFrom:r.continuityErrors,seam:r.maxSeamStep,misses:t.stats.misses});
  const display=setInterval(()=>{
    if(runningTime()<=0)return;
    r.maxQueued=Math.max(r.maxQueued,t.stats.queued);
    const row=t.rowAt(), c=mleko.snapshot(row).stems.conductor;
    // Exclude the display frame racing an anchor. Check the labels after
    // the fade, while there is still at least a quarter beat to the next.
    if(!c || c.elapsed<conduct.fade+.1 || c.elapsed>conduct.every-.25)return;
    r.visualChecks++;
    const cards=Array.from(document.querySelectorAll('#partChoices button'),b=>Number(b.dataset.pick));
    if(cards.length!==4||!same(cards,c.sources)||
      document.querySelector('#conductState').textContent.toLowerCase()!==c.section||
      !document.querySelector(c.focus?'#readB':'#readA').classList.contains('focus'))r.stale++;
  },60);
  window.finish=async()=>{
    clearInterval(display);
    r.seconds=runningTime();
    r.wall=(performance.now()-first)/1000;
    r.contextRate=ctx.sampleRate;
    r.stats=t.stats;
    t.pause();
    for(let i=0;i<50 && r.ended<r.starts;i++)await new Promise(resolve=>setTimeout(resolve,40));
    r.postPauseQueued=t.stats.queued;
    proto.start=start;
    return r;
  };
}
