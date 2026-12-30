import {detectStructure} from '../../src/choreography/structure.mjs';
import {createCarbonDrift} from '../../src/carbon-drift.mjs';
import {createCarbonPhrase} from '../../src/carbon-phrase.mjs';
import {createRefrainDetector} from '../../src/repeats.mjs';

function workspace(w){
  const blocks=[];
  const refresh=()=>{
    for(const b of blocks)if(b.view?.buffer!==w.memory.buffer)
      b.view=new b.Type(w.memory.buffer,b.ptr,b.size);
  };
  function reserve(Type,size){
    const ptr=w.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
    if(!ptr)throw Error('Unable to allocate phrase analysis');
    const block={Type,ptr,size};
    blocks.push(block);refresh();return block;
  }
  return [w,reserve,refresh];
}
function timeline(grid){
  const knots=[{time:grid.origin,bpm:grid.bpm,beat:0}];
  for(const c of grid.changes){
    const last=knots.at(-1);
    if(c.time>last.time)knots.push({...c,beat:last.beat+(c.time-last.time)*last.bpm/60});
  }
  return {
    beatAt(time){
      const k=knots.findLast(k=>k.time<=time)??knots[0];
      return k.beat+(time-k.time)*k.bpm/60;
    },
    secondsAt(beat){
      const k=knots.findLast(k=>k.beat<=beat)??knots[0];
      return k.time+(beat-k.beat)*60/k.bpm;
    }
  };
}

// Rebin Taffeta's native-rate hops onto Carbon and Refrain's 100 Hz clock.
export function analyseGrid(song,w,f,events,config){
  const duration=song.frames/song.rate,n=Math.ceil(duration*100);
  const [power,low,air,bpm]=Array.from({length:4},()=>new Float32Array(n));
  const hits=new Uint8Array(n);
  for(let i=0;i<n;i++){
    const a=Math.min(f.count-1,Math.round(i*song.rate/(100*f.hop)));
    const b=Math.min(f.count-1,a+1);
    power[i]=Math.sqrt((f.level[a]+f.level[b])/2);
    low[i]=Math.sqrt((f.bass[a]+f.bass[b])/2);
    air[i]=Math.sqrt((f.treble[a]+f.treble[b])/2);
  }
  const periods=[],pulseRates=[];
  let last=-1;
  for(const e of events){
    if(!['beat','transient'].includes(e.kind))continue;
    if(e.kind==='beat'&&e.bpm>=60&&e.bpm<=200)pulseRates.push(e.bpm);
    const t=e.event/song.rate;
    hits[Math.min(n-1,Math.floor(t*100))]=1;
    if(last>=0&&t-last>=.25&&t-last<=1.0)periods.push(t-last);
    last=t;
  }
  if(power[0]>.00006)hits[0]=1;
  if(periods.length<4&&pulseRates.length<6)return null;
  const votes=new Map();
  for(const period of periods){
    const key=Math.round(period*100);
    votes.set(key,(votes.get(key)??0)+1);
  }
  const most=[...votes].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const near=periods.filter(t=>Math.abs(t*100-most)<1.6).sort((a,b)=>a-b);
  pulseRates.sort((a,b)=>a-b);
  const initial=near.length>=4?60/near[Math.floor(near.length/2)]:pulseRates[Math.floor(pulseRates.length/2)];
  if(!Number.isFinite(initial))return null;
  bpm.fill(initial);
  const map=detectStructure(power,low,air,bpm,hits);
  const tools=workspace(w);
  const grid=createCarbonDrift(...tools)(map.grid,power,low,air,hits);
  if(grid.confidence<.2||!Number.isFinite(grid.bpm))return null;
  const clock=timeline(grid);
  const span=config.beats;
  const repeats=createRefrainDetector(...tools)({power,low,air,duration},clock,
    {span,step:Math.min(span,4),threshold:.82});
  const markers=map.events.filter(e=>e.confidence>=.6&&['drop','breakdown','buildup'].includes(e.kind))
    .map(e=>({...e,beat:Math.round(clock.beatAt(e.time))})).filter(e=>e.beat>=0);
  const end=clock.beatAt(duration);
  const windows=[],beats=[];
  // Keep an unmetered lead-in separate instead of shifting every later cue.
  const opening=clock.secondsAt(0);
  if(opening>=.25&&opening<duration){
    windows.push(opening);
    beats.push(clock.beatAt(0));
  }
  for(let beat=0;beat<end;beat+=span){
    const stop=clock.secondsAt(beat+span);
    // Absorb a fractional tail instead of matching it as a whole phrase.
    beats.push(beat);
    if(end-beat-span<span*.45){windows.push(duration);break}
    windows.push(stop);
  }
  if(windows.length<2)return null;
  const ticks=beats.map((start,i)=>{
    const at=i?windows[i-1]:0;
    if(Math.abs(clock.beatAt(at)-start)>.15||Math.abs(clock.beatAt(windows[i])-start-span)>.15)return null;
    return Array.from({length:span+1},(_,j)=>j===0?0:j===span?windows[i]-at:clock.secondsAt(start+j)-at);
  });
  return {ticks,windows,beats,markers,repeats,bpm:grid.bpm,confidence:grid.confidence,span};
}
export function describe(track,grid){
  const levels=track.map(x=>x.level).filter(x=>x> -70).sort((a,b)=>a-b);
  const top=levels[Math.floor(levels.length*.85)]??-70;
  return track.map((p,i)=>{
    const beat=grid.beats[i],span=grid.span;
    const marker=grid.markers.find(e=>e.beat>=beat-span*.25&&e.beat<beat+span*.75);
    const repeated=grid.repeats.some(r=>Math.min(Math.abs(r.from-beat),Math.abs(r.at-beat))<=span*.25);
    const strength=Math.max(0,Math.min(1,1+(p.level-top)/24));
    const rise=p.level-(track[i-1]?.level??p.level);
    let kind=marker?.kind;
    if(!kind){
      if(i===0)kind='intro';
      else if(rise>8&&strength>.8)kind='drop';
      else if(rise< -8&&strength<.68)kind='breakdown';
      else if(p.slope>5&&track[i+1]?.level>p.level)kind='buildup';
      else kind=repeated&&strength>.74?'chorus':'verse';
    }
    return {kind,marker,repeated,strength,rate:p.attacks*p.duration/span};
  });
}
function similarity(p,q,a,b,anchor){
  if(p.level<=-70||q.level<=-70)return 0;
  const bands=p.bands.reduce((sum,x,k)=>sum+Math.abs(x-q.bands[k]),0)/200;
  const contour=p.shape.reduce((s,x,k)=>s+Math.abs(x-q.shape[k]),0)/p.shape.length;
  const role=a.kind===b.kind?0:(a.marker&&b.marker?1:.65);
  const cost=.39*bands+.22*contour+.12*Math.abs(a.strength-b.strength)+
    .09*Math.min(1,Math.abs(a.rate-b.rate))+.15*role+.03*Number(a.repeated!==b.repeated);
  return Math.min(1,1-cost+(anchor ? .04 : 0));
}

// Strict mode uses an ordered maximum-weight subsequence with free gaps.
// Flexible mode assigns the strongest available one-to-one edges first.
export function assign(scores,n,m,threshold,flexible){
  const result=[];
  if(flexible){
    const edges=[];
    for(let i=0;i<n;i++){
      const candidates=[];
      for(let j=0;j<m;j++)if(scores[i*m+j]>=threshold)candidates.push(i*m+j);
      candidates.sort((a,b)=>scores[b]-scores[a]);
      edges.push(...candidates.slice(0,24));
    }
    edges.sort((a,b)=>scores[b]-scores[a]);
    const left=new Set(),right=new Set();
    for(const k of edges){
      const i=Math.floor(k/m),j=k%m;
      if(left.has(i)||right.has(j))continue;
      left.add(i);right.add(j);result.push([i,j]);
    }
    // Long repeated sections can exhaust the shortlist.
    for(let i=0;i<n;i++)if(!left.has(i)){
      let best=-1;
      for(let j=0;j<m;j++)if(!right.has(j)&&scores[i*m+j]>=threshold&&
        (best<0||scores[i*m+j]>scores[i*m+best]))best=j;
      if(best>=0){result.push([i,best]);right.add(best)}
    }
    return result.sort((a,b)=>a[0]-b[0]);
  }
  const width=m+1,dp=new Float64Array((n+1)*width);
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
    const s=scores[(i-1)*m+j-1],k=i*width+j;
    dp[k]=Math.max(dp[k-width],dp[k-1],s>=threshold?dp[k-width-1]+s:0);
  }
  for(let i=n,j=m;i&&j;){
    const k=i*width+j;
    if(dp[k]===dp[k-width])i--;
    else if(dp[k]===dp[k-1])j--;
    else result.push([--i,--j]);
  }
  return result.reverse();
}
export function align(profiles,grids,w,config){
  const [a,b]=profiles,[x,y]=grids;
  const anchors=createCarbonPhrase(...workspace(w))({phrase:{length:config.beats,search:128,
    confidence:.6,weights:{buildup:1,drop:1,breakdown:1}}},x.markers,y.markers);
  const left=describe(a,x),right=describe(b,y);
  const anchorMap=new Map(anchors.map(p=>[p.leader,p.follower]));
  const scores=new Float64Array(a.length*b.length);
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
    const anchor=left[i].marker&&right[j].marker&&
      anchorMap.get(left[i].marker.beat)===right[j].marker.beat;
    scores[i*b.length+j]=Math.round(100*similarity(a[i],b[j],left[i],right[j],anchor));
  }
  const pairs=assign(scores,a.length,b.length,config.similarity,config.flexible).map(([i,j])=>({
    i,j,mix:a[i],ref:b[j],a:left[i].kind,b:right[j].kind,score:scores[i*b.length+j]
  }));
  return {pairs,bpm:grids.map(g=>g.bpm),anchors:anchors.length,
    missing:[a.length-pairs.length,b.length-pairs.length]};
}
