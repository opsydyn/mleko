// A phrase correction can move the follower by whole beats, including
// between two decisions. Keep the actual source coordinates at each leader
// beat. The audio queue owns this short history, never the animation clock.
export function createConductorHistory(master,decks){
  let history=[],tail;
  return (row,wrapped=false)=>{
    if(!row.playA||!row.playB){history=[];tail=undefined;return;}
    const times=[row.timeA,row.timeB];
    const g=decks[master].grid;
    const beat=g.beatAt(times[master]);
    const whole=Math.floor(Math.max(0,beat)+1e-8);
    // Keep just enough flat source anchors to evaluate the last decision
    // at any live interval. Never link one lap's history to the next.
    if(wrapped){
      tail=history.slice(0,17);
      history=[];
    }
    if(whole>16)tail=undefined;
    if(history[0]?.beat!==whole){
      if(history[0]?.beat>whole)history=[];
      const follower=1-master, h=decks[follower].grid;
      const shift=row.shift;
      // In free time, interpolate the two transport rates back to the
      // boundary instead of assuming the decks are beat-locked.
      const ratio=master ? row.rateA/row.rateB : row.rateB/row.rateA;
      const origin=g.secondsAt(whole);
      times[follower]=Number.isFinite(shift) ? h.secondsAt(whole+shift)
        : times[follower]+(origin-times[master])*ratio;
      times[master]=origin;
      history=[{beat:whole,times},...history.slice(0,32)];
    }
    row.stemBeats=history;
    if(tail?.length)row.stemTail=tail;
  };
}

// File analysis has already produced envelopes at 100 Hz. Only sample the
// evidence at a decision boundary. Ranking and the complete routing policy
// belong to the native evaluator, including thresholds and explicit pins.
export function createConductorReader(core,decks){
  const memo=new WeakMap(), projections=new WeakMap();
  function observe(d,start,span,threshold){
    const {grid,split,duration}=d;
    const events=(threshold<.6 && grid.candidates) || grid.markers || grid.sections || [];
    let lo=0,hi=events.length;
    while(lo<hi){
      const i=(lo+hi)>>>1;
      if(events[i].time<=start+1e-7)lo=i+1;else hi=i;
    }
    const e=events[lo-1];
    const active=e && start<(e.end??duration) && start<duration;
    const levels=[0,0,0,0],peaks=[0,0,0,0];
    const trace=Array.from({length:4},()=>new Float32Array(48));
    // Scan the upcoming interval, including its first attack. Cap the
    // work for long windows. Don't wrap truncated windows past the file.
    const limit=grid.secondsAt(grid.beatAt(start)+span);
    const end=Math.min(duration,limit);
    const first=Math.max(0,start);
    const n=Math.min(192,Math.ceil((end-first)*100));
    if(n>0 && split){
      for(let k=0;k<n;k++){
        const time=first+(end-first)*k/n;
        const input=split.at(time);
        const slot=Math.min(47,Math.floor(48*(time-start)/(limit-start)));
        for(let j=0;j<4;j++){
          levels[j]+=input[j];
          peaks[j]=Math.max(peaks[j],input[j]);
          trace[j][slot]=Math.max(trace[j][slot],input[j]);
        }
      }
      for(let j=0;j<4;j++)levels[j]=Math.min(1,levels[j]/n);
    }
    return {section:active?e.kind:'flow',confidence:active?e.confidence??1:0,levels,peaks,trace};
  }
  function choose(plan,origin){
    const cached=memo.get(origin);
    if(cached?.plan===plan)return cached.choice;
    const {every,confidence}=plan.conduct;
    const evidence=decks.map((d,i)=>observe(d,origin.times[i],every,confidence));
    const choice={...core.conduct(plan,origin.beat,evidence),evidence};
    memo.set(origin,{plan,choice});
    return choice;
  }
  return (plan,ta,tb,beat,row)=>{
    if(!plan.conduct?.enabled || !plan.counterpoint?.enabled || !decks.every(d=>d.grid && d.split))return;
    const {every:span,fade}=plan.conduct,leader=decks[plan.master];
    const end=leader.loop && fade ? leader.grid.beatAt(leader.duration) : Infinity;
    function anchor(b){
      const n=span*Math.floor((Math.max(0,b)+1e-8)/span);
      // One 100 Hz automation step can cover 20 ms of source at 2x.
      // Never insert an unfinishable fade in that last step, including
      // a spurious decision caused by rounding at the exact loop end.
      return n>0 && end-n<fade && leader.duration-leader.grid.secondsAt(n)<=.020+1e-9 ? n-span : n;
    }
    const at=anchor(beat);
    const history=row?.stemBeats??[];
    function origin(b,anchors=history){
      const captured=anchors.find(h=>h.beat===b);
      if(captured)return captured;
      // A random seek has no earlier queue. Project the held shift onto
      // both grids so a query never consumes a future musical decision.
      const base=anchors.at(-1);
      const cached=base && projections.get(base);
      if(cached?.has(b))return cached.get(b);
      const times=base?.times??[ta,tb], anchor=base?.beat??beat;
      const result={beat:b,times:decks.map(({grid},i)=>grid.secondsAt(i===plan.master ? b :
        grid.beatAt(times[i])+b-anchor))};
      if(base){
        const map=cached??new Map();
        map.set(b,result);
        if(!cached)projections.set(base,map);
      }
      return result;
    }
    const choice=choose(plan,origin(at));
    const tail=at===0 && row?.stemTail;
    const prior=tail ? choose(plan,origin(anchor(tail[0].beat),tail))
      : at===0?choice:choose(plan,origin(at-span));
    // Start the incoming blend at the loop seam, including any pickup.
    // If a file ends mid-fade, fit that fade into the available beats so
    // the outgoing gains meet the next opening blend continuously.
    const start=tail ? leader.grid.beatAt(0) : at;
    let elapsed=beat-start;
    const available=end-start;
    if(available>0 && available<fade)elapsed*=fade/available;
    return {...choice,at,from:prior.sources,to:choice.sources,
      elapsed:Math.max(0,Math.min(span,elapsed))};
  };
}
