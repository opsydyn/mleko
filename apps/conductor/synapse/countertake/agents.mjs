import {parameters} from '../precision/curves.mjs';

const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v));
const groupKeys=[['hz','gain'],['threshold','ratio'],['spread']];
const span={gain:8,threshold:42,ratio:3,spread:50};
const gap=(key,a,b)=>key==='hz'?Math.abs(Math.log(a/b))/Math.log(400):clamp(Math.abs(a-b)/span[key]);
const names={hz:'Frequency',gain:'Bell gain',threshold:'Threshold',ratio:'Ratio',spread:'Stereo width'};

function context({start,end,role,mix,ref},rate,policy){
  const wet=(policy?.automation?.[role]??policy?.automation?.cue??100)/100;
  const ticks=(mix?.ticks??[]).map(t=>Math.round(((mix.at??start/rate)+t)*rate));
  const beat=ticks.length>1?(ticks.at(-1)-ticks[0])/rate/(ticks.length-1):.5;
  const peak=mix?.peak>0?20*Math.log10(mix.peak):-6;
  const evidence=mix?.level>-70&&ref?.level>-70;
  const target=(a,b,n)=>evidence&&Number.isFinite(a)&&Number.isFinite(b)?clamp((b-a)/n,-1,1):0;
  const bands=[0,1,2].map(i=>target(mix?.bands?.[i],ref?.bands?.[i],8));
  return {start,end,rate,wet,ticks,beat,peak,bands,enabled:wet>0&&!(mix?.level<=-70),
    mono:mix?.side===0,crest:target(mix?.crest,ref?.crest,5),width:target(mix?.side,ref?.side,12)};
}

// Visit each event once to index a passage. Preserve the latched settings
// before its first move and keep just the last value per control per frame.
function extract(cursor,ctx){
  const {state,events,source,recorded}=cursor;
  const {start,end}=ctx;
  while(cursor.i<events.length&&events[cursor.i].frame<start){
    const {key,value}=events[cursor.i++];state[key]=value;
  }
  const lanes={};
  for(const key of parameters)lanes[key]={before:state[key],moves:[]};
  while(cursor.i<events.length&&events[cursor.i].frame<end){
    const e=events[cursor.i++],moves=lanes[e.key].moves;
    if(e.frame===moves.at(-1)?.frame)moves.pop();
    moves.push(e);state[e.key]=e.value;
  }
  for(const key of parameters){
    const lane=lanes[key],first=lane.moves[0];
    lane.entry=first?.frame===start?first.value:lane.before;
    lane.exit=state[key];
  }
  return {source,lanes,coverage:clamp((recorded-start)/(end-start))};
}

// Effective motion is evaluated jointly. A bell sweeping at 0 dB, a
// threshold change at unity ratio and spreading mono all have zero effect.
// Compare the estimated direction of change with measured reference gaps.
function assess({start,end,ticks,rate,wet,enabled,mono,peak,bands,crest,width},keys,a,b){
  const [key,partner]=keys;
  const x=a.lanes[key],y=b?.lanes[partner];
  const coverage=Math.min(a.coverage,b?.coverage??1);
  const live=enabled&&!(key==='spread'&&mono);
  if(!live||!coverage)return {score:Math.round(25+25*coverage),
    reason:!coverage?'Held tail':!wet?'Section bypassed':!enabled?'Quiet passage':'Mono passage'};
  let u=x.before,v=y?.before,i=0,j=0,at=start;
  let depth=0,colour=0,alignment=0;
  function evaluate(){
    if(key==='hz'){
      colour=Math.log10(u/100);
      depth=wet*v/4;
      const band=clamp(colour,0,2);
      alignment=depth*(band<=1?bands[0]*(1-band)+bands[1]*band:bands[1]*(2-band)+bands[2]*(band-1));
    }else if(key==='threshold'){
      // The rack mixes the compressed signal back in linear amplitude.
      const db=-Math.max(0,peak-u)*(1-1/v);
      depth=(wet===1?db:20*Math.log10(1+wet*(10**(db/20)-1)))/8;
      // Small crest differences call for small reductions. A compressor
      // exceeding the measured gap loses credit as it overshoots.
      alignment=crest?(Math.abs(crest)-Math.abs(crest-depth*8/5)):0;
    }else{
      depth=wet*(u-100)/25;
      alignment=depth*width;
    }
  }
  evaluate();
  const initial=depth,origin=colour;
  const distance=(d,f)=>Math.abs(d-depth)+Math.abs(colour-f)*Math.min(Math.abs(d),Math.abs(depth));
  let reach=0,impact=0,travel=0,sweep=0,fit=0,excess=0;
  let tick=0,previous=-Infinity,starts=0,sync=0;
  while(at<end){
    const frame=Math.min(x.moves[i]?.frame??end,y?.moves[j]?.frame??end);
    // Weight holds by their real duration, independent of event density.
    const weight=(frame-at)/(end-start);
    fit+=weight*clamp(alignment,-1,1);
    impact+=weight*distance(initial,origin);
    if(key==='threshold')excess+=weight*clamp(-depth-1);
    if(frame===end)break;
    const d=depth,f=colour;
    if(x.moves[i]?.frame===frame)u=x.moves[i++].value;
    if(y?.moves[j]?.frame===frame)v=y.moves[j++].value;
    evaluate();
    const change=distance(d,f);
    if(change>0){
      travel+=change;
      // Gain can start at zero. Count audible sweeps during the gesture
      // even when the initial bell was flat.
      sweep+=Math.abs(colour-f)*Math.min(Math.abs(d),Math.abs(depth));
      reach=Math.max(reach,distance(initial,origin));
      if(ticks.length&&frame-previous>rate*.15){
        while(tick+1<ticks.length&&Math.abs(ticks[tick+1]-frame)<=Math.abs(ticks[tick]-frame))tick++;
        sync+=clamp(1-Math.abs(ticks[tick]-frame)/(rate*.09));starts++;
      }
      previous=frame;
    }
    at=frame;
  }
  const pulse=starts?sync/starts:0;
  const motion=1-Math.exp(-1.7*(reach+impact+.5*clamp(sweep)));
  const jitter=clamp((travel-2*reach-.6*(end-start)/rate)/2);
  const merit=(26+10*pulse)*motion+18*fit-38*jitter-28*excess;
  const score=Math.round(clamp(50+coverage*merit-25*(1-coverage),0,100));
  const reason=coverage<1?'Partly held':excess>.1?'Heavy compression':jitter>.1?'Frequent reversals':
    motion>.08?(pulse>.6?'On beat':'Expressive'):Math.abs(fit)>.04?'Sustained':'Steady';
  return {score,reason:reason+(Math.abs(fit)>.04?(fit>0?' · toward reference':' · away from reference'):'')};
}

// Compare every compatible pairing, then find a path through the song.
// A small tie-break keeps equivalent partner settings on the same take.
// Transition costs separate by control so the two passes below require
// cubic time in the take count instead of enumerating every pair of pairs.
function search(rows,keys){
  const [first,second]=keys;
  let prior;
  for(const row of rows){
    const {takes,ctx}=row;
    const n=takes.length,m=second?n:1;
    const grid=[];
    const cost=(prev,next,key)=>prev.source===next.source?0:
      2+8*gap(key,prev.lanes[key].exit,next.lanes[key].entry);
    for(let i=0;i<n;i++){
      const a=takes[i],best=[];
      if(prior)for(const p of prior){
        const total=p.total-cost(p.a,a,first);
        if(!best[p.j]||total>best[p.j].total)best[p.j]={total,p};
      }
      for(let j=0;j<m;j++){
        const b=second?takes[j]:null;
        let value=prior?-Infinity:0,prev=null;
        for(const step of best){
          const total=step.total-(second?cost(step.p.b,b,second):0);
          if(total>value){value=total;prev=step.p}
        }
        const {score,reason}=assess(ctx,keys,a,b);
        grid.push({i,j,a,b,score,reason,prev,total:value+score-(second&&i!==j ? .01 : 0)});
      }
    }
    row.grid=prior=grid;
  }
  let winner=prior.reduce((x,y)=>x.total>=y.total?x:y);
  for(let r=rows.length-1;r>=0;r--){
    const {grid,ctx,choices}=rows[r];
    // Keep the small table of measured pairs for live overrides. Never
    // retain the source events or the search path in the editor model.
    const cells=second?grid.map(({score,reason})=>({score,reason})):null;
    for(const key of keys){
      const left=key===first,slot=left?'a':'b';
      const lane=winner[slot],before=winner.prev?.[slot];
      const scores=grid.filter(g=>left?g.j===winner.j:g.i===winner.i)
        .map(g=>({source:g[slot].source,score:g.score,reason:names[key]+' · '+g.reason}));
      const preferred=scores.find(s=>s.source===lane.source);
      const fade=!before||before.source===lane.source?0:Math.min(250,
        Math.floor(1000*(ctx.end-ctx.start)/ctx.rate),
        Math.round(1000*ctx.beat*(.0625+.1875*gap(key,before.lanes[key].exit,lane.lanes[key].entry))));
      const smooth=scores.some(s=>s.score>winner.score);
      choices[key]={source:lane.source,fade,reason:smooth?'Smoother join · '+preferred.reason:preferred.reason,scores};
      if(second)choices[key].pairing={partner:left?second:first,left,cells};
    }
    winner=winner.prev;delete rows[r].grid;
  }
}

// Scores measure the current pair. The star and Reset picks always refer
// to the original sequence, which also accounts for preceding/following joins.
export function ratings(choices,lanes,key){
  const {pairing,scores}=choices[key];
  if(!pairing)return scores;
  const {partner,left,cells}=pairing,other=lanes[partner].source;
  if(other===choices[partner].source)return scores;
  const n=scores.length,j=scores.findIndex(s=>s.source===other);
  if(j<0)throw Error('Missing partner take for '+key+'.');
  return scores.map(({source},i)=>{
    const cell=cells[left?i*n+j:j*n+i];
    return {source,score:cell.score,reason:names[key]+' · '+cell.reason};
  });
}

export function suggest(sources,passages,policy){
  if(!passages.length)return [];
  const rate=sources[0]?.take.rate;
  const cursors=sources.map(({id,take,end=take.frames,recordedFrames=end})=>({
    source:id,end:Math.min(end,take.frames),recorded:recordedFrames,events:take.events,state:{...take.base},i:0
  }));
  const rows=passages.map((p,i)=>{
    const ctx=context(p,rate,policy);
    const takes=cursors.filter(c=>c.end>=p.end).map(c=>extract(c,ctx));
    if(!takes.length)throw Error('No selected take covers all of passage '+(i+1)+'. Add a longer performance.');
    return {ctx,takes,choices:{}};
  });
  for(const keys of groupKeys)search(rows,keys);
  return rows.map(r=>r.choices);
}
