// Local performance heuristics. These compare automation and measurements
// already available in Session. Scores are preferences, not confidence levels.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2],a[3]-b[3],a[4]-b[4]);
const labels=['bass','midrange','treble','crest','width'];

// Compare controls in units of roughly one audible sweep. A frequency
// movement with no EQ gain, or threshold movement at 1:1, contributes zero.
// Spread EQ gain over adjacent log bands to keep slow sweeps continuous.
function position(state,peak,side){
  const band=clamp(Math.log10(state.hz/100),0,2);
  const gain=state.gain/4;
  const reduction=Math.max(0,peak-state.threshold)*(1-1/state.ratio);
  return [gain*Math.max(0,1-band),gain*(1-Math.abs(band-1)),gain*Math.max(0,band-1),
    -clamp(reduction/8,0,2),side===0?0:(state.spread-100)/25];
}

function context({mix,ref,start,end,role},rate,policy){
  const wet=(policy?.automation?.[role]??policy?.automation?.cue??100)/100;
  const ticks=(mix?.ticks??[]).map(t=>Math.round(((mix.at??start/rate)+t)*rate));
  const enabled=wet>0&&!(mix?.level<=-70);
  const peak=mix?.peak>0?20*Math.log10(mix.peak):-6;
  const gap=(a,b,scale)=>Number.isFinite(a)&&Number.isFinite(b)?clamp((b-a)/scale,-1,1):0;
  const target=mix?.level>-70&&ref?.level>-70?
    [0,1,2].map(i=>gap(mix.bands?.[i],ref.bands?.[i],8)).concat(
      gap(mix.crest,ref.crest,5),gap(mix.side,ref.side,12)):null;
  const beat=ticks.length>1?(ticks.at(-1)-ticks[0])/(rate*(ticks.length-1)):.5;
  return {start,end,rate,ticks,beat,wet,enabled,peak,target,side:mix?.side};
}

// Stream each source once. Collapse simultaneous callbacks to their final
// audible state. Weight reference evidence by elapsed frames, never by how
// often a particular controller emits redundant values.
function assess(cursor,ctx){
  const {start,end,ticks,enabled,peak,side,rate,target,wet}=ctx;
  const {state,events}=cursor;
  function apply(frame){
    while(cursor.i<events.length&&events[cursor.i].frame<=frame){
      const event=events[cursor.i++];
      state[event.key]=event.value;
    }
  }
  apply(start-1);
  const initial=position(state,peak,side);
  let current=initial,at=start,travel=0,reach=0,impact=0;
  // Evaluate joins at a common input level. The audio itself can change
  // between passages without any change to compressor or width settings.
  let entry=position(state,-6);
  let tick=0,previous=-Infinity,starts=0,sync=0;
  const support=[0,0,0,0,0];
  function hold(until){
    const weight=(until-at)/(end-start);
    impact+=weight*distance(initial,current);
    if(target)for(let j=0;j<5;j++){
      // A control that points into the measured gap helps, with diminishing
      // returns for large shifts. This is a proxy, not a re-rendered match.
      const direction=clamp(current[j]*wet,-1,1);
      support[j]+=weight*target[j]*direction;
    }
    at=until;
  }
  while(cursor.i<events.length&&events[cursor.i].frame<end){
    const frame=events[cursor.i].frame;
    hold(frame);apply(frame);
    const next=position(state,peak,side);
    if(frame===start)entry=position(state,-6);
    const d=distance(current,next);
    if(d>0){
      travel+=d;
      reach=Math.max(reach,distance(initial,next));
      if(ticks.length&&frame-previous>rate*.15){
        while(tick+1<ticks.length&&Math.abs(ticks[tick+1]-frame)<=Math.abs(ticks[tick]-frame))tick++;
        sync+=clamp(1-Math.abs(frame-ticks[tick])/(rate*.09));starts++;
      }
      previous=frame;
    }
    current=next;
  }
  hold(end);
  const motion=clamp((reach+impact)*wet);
  const pulse=starts?sync/starts:0;
  const excess=clamp((travel-2*reach-(end-start)/rate*.6)/2);
  const alignment=clamp(support.reduce((a,b)=>a+b,0),-1,1);
  const coverage=clamp((cursor.recordedFrames-start)/(end-start));
  const merit=enabled?motion*(20+8*pulse)+22*alignment-35*excess:0;
  const score=Math.round(clamp(50+merit*coverage-25*(1-coverage),0,100));
  const reasons=[];
  if(coverage<1)reasons.push(coverage?'Partially held tail':'Held tail');
  if(!enabled)reasons.push(wet?'Quiet passage':'Section bypassed');
  else if(coverage){
    if(motion>.1)reasons.push(pulse>.6?'Beat-aligned gesture':'Expressive movement');
    if(excess>.1)reasons.push('Frequent reversals');
    if(Math.abs(alignment)>.04){
      const metric=labels[support.indexOf(alignment>0?Math.max(...support):Math.min(...support))];
      reasons.push((alignment>0?'Toward reference ':'Away from reference ')+metric);
    }
  }
  return {source:cursor.source,score,reason:reasons.join(' · ')||'Steady controls',entry,exit:position(state,-6)};
}

// Dynamic programming lets a short, marginal local win give way to a
// continuous performance, while retaining every local score for inspection.
export function suggest(sources,passages,policy){
  if(!passages.length)return [];
  const rate=sources[0]?.take.rate;
  const cursors=sources.map(({id,take,end=take.frames,recordedFrames=end})=>({
    source:id,end:Math.min(end,take.frames),recordedFrames,events:take.events,state:{...take.base},i:0
  }));
  const rows=[];
  let prior=[];
  for(const [i,p] of passages.entries()){
    const ctx=context(p,rate,policy);
    const row=[];
    for(const c of cursors){
      if(c.end<p.end)continue;
      const next=assess(c,ctx);
      let best=prior.length?-Infinity:0;
      next.fade=0;
      for(const prev of prior){
        const change=prev.source!==c.source;
        const gap=change?clamp(distance(prev.exit,next.entry)):0;
        const value=prev.total-(change?3+8*gap:0);
        if(value>best||(value===best&&!change)){
          best=value;next.prev=prev;
          // Longer ramps for larger changes, limited to a quarter beat.
          next.fade=change?Math.min(250,Math.floor(1000*(p.end-p.start)/rate),
            Math.round(ctx.beat*1000*(.0625+.1875*gap))):0;
        }
      }
      next.total=best+next.score;
      row.push(next);
    }
    if(!row.length)throw Error('No selected take covers all of passage '+(i+1)+'. Add a longer performance.');
    prior=row;rows.push(row);
  }
  let winner=prior.reduce((a,b)=>a.total>=b.total?a:b);
  const plan=[];
  for(let i=rows.length-1;i>=0;i--){
    const {source,reason,fade}=winner;
    const scores=rows[i].map(({source,score,reason})=>({source,score,reason}));
    const continuity=scores.some(s=>s.score>winner.score);
    plan[i]={source,reason:continuity?'Smoother join · '+reason:reason,fade,scores};
    winner=winner.prev;
  }
  return plan;
}
