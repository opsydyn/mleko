// Capture the stage's visual inputs instead of buffering 8 MB bitmaps.
// Coordinates use the actual worklet clock, shared with controller moves.
// Each row carries the leader's beat, both deck envelopes, blend and all
// eleven projection controls. Only the visual engine sees these snapshots.
export function createCinemaTape(engine,rate,grids,initialNames=[]){
  const stride=24,capacity=1024,pages=[];
  const targets=engine.carbon.projectionTargets;
  const unit=x=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0;
  const beat=x=>Number.isFinite(x)?Math.min(1e6,Math.max(0,x)):0;
  function sections(grid){
    const duration=beat(grid.beatAt(grid.duration));
    const list=grid.performance??grid.sections??[];
    const events=list.map((item,i)=>({
      kind:['buildup','drop','breakdown'].includes(item.kind)?item.kind:'flow',
      time:beat(item.beat??grid.beatAt(item.time)),
      end:beat(grid.beatAt(item.end??list[i+1]?.time??grid.duration)),
      confidence:unit(item.confidence)
    })).filter(item=>item.time<duration);
    return {duration,events};
  }
  // Retain identities and section maps, never the deck's audio buffers.
  // Entries stay in commit order, even when two loads share one sample.
  const tracks=grids.map(sections),loads=[],names=initialNames.slice();
  function replaceDeck(at,deck,track){
    if(!Number.isFinite(at)||at<0||(deck!==0&&deck!==1)||typeof track?.name!=='string')
      throw Error('Invalid stage source change.');
    const frame=engine.sync.offset(0,rate,at);
    if(loads.length&&frame<loads.at(-1).frame)throw Error('Out-of-order stage source change.');
    const entry={frame,deck,name:track.name,grid:sections(track.grid)};
    loads.push(entry);
    return entry;
  }
  let count=0;
  const stamp=n=>pages[Math.floor(n/capacity)][n%capacity*stride];
  function capture(at,frame,leader,master,params,reduced,rotated=loads.length>0){
    const now=engine.sync.offset(0,rate,at);
    while(count&&now<=stamp(count-1))count--;
    const page=Math.floor(count/capacity),i=count%capacity*stride;
    const out=pages[page]??=new Float64Array(capacity*stride);
    out[i]=now;
    out[i+1]=beat((leader?frame.b:frame.a).beat);
    // A rotated pair keeps an offset performance clock for gesture lanes.
    // Its section grid still uses the source's local beat, even when the
    // visual leader is also the new master. Bit 3 opts into shared time.
    // Bit 4 marks the resolved mixer output. Legacy tapes and envelope-only
    // inputs have no such guarantee and still follow the gesture lane.
    const resolved=names.length===2||frame.gestures!=null||frame.handoff?.direction;
    out[i+2]=(frame.a.playing?1:0)|(frame.b.playing?2:0)|(reduced?4:0)|
      (master===leader&&!rotated?8:0)|(resolved?16:0);
    out[i+3]=leader;out[i+4]=unit(frame.mix);
    let index=i+5;
    for(const deck of [frame.a,frame.b]){
      for(const k of ['energy','bass','air','hit'])out[index++]=unit(deck[k]);
    }
    for(const name of targets)out[index++]=params[name]==null?-1:unit(params[name]);
    count++;
  }
  // Checkpoints use device-frame times. The final worklet clock map is
  // applied only after recovery or STOP, never as individual chunks arrive.
  function journal(from=0){
    if(!Number.isSafeInteger(from)||from<0)throw RangeError('Invalid scene journal cursor');
    const rows=[];
    for(let n=from;n<count;n++){
      const i=n%capacity*stride;
      rows.push(...pages[Math.floor(n/capacity)].subarray(i,i+stride));
    }
    return rows;
  }
  function restoreJournal(rows){
    const invalid=()=>{throw Error('Invalid scene journal');};
    if(!(Array.isArray(rows)||rows instanceof Float64Array)||rows.length%stride)invalid();
    for(let i=0;i<rows.length;i+=stride){
      if(!Number.isSafeInteger(rows[i])||rows[i]<0||(i&&rows[i]<=rows[i-stride])||
        !Number.isFinite(rows[i+1])||rows[i+1]<0||rows[i+1]>1e6||
        !Number.isInteger(rows[i+2])||rows[i+2]<0||rows[i+2]>31||
        (rows[i+3]!==0&&rows[i+3]!==1))invalid();
      for(let j=4;j<stride;j++){
        const x=rows[i+j];
        if(!(Number.isFinite(x)&&x>=0&&x<=1)&&!(j>=13&&x===-1))invalid();
      }
    }
    const width=capacity*stride;
    pages.length=0;
    for(let i=0;i<rows.length;i+=width){
      const page=new Float64Array(width);
      page.set(rows.slice(i,i+width));
      pages.push(page);
    }
    count=rows.length/stride;
  }
  // The live and sealed samplers share their grid lookup. A live sampler
  // sees new source changes committed after the recorder was armed.
  function liveScene(){
    const rows=new Float64Array(stride*2);
    const read=createCinemaScene({rows,grids:tracks,loads},targets);
    function load(n,offset,time){
      const page=pages[Math.floor(n/capacity)],i=n%capacity*stride;
      rows.set(page.subarray(i,i+stride),offset);
      rows[offset]=time;
    }
    return function sample(state,position){
      if(!count||!pages.length)throw Error('Missing live stage inputs.');
      // Collapse duplicate positions on both sides of an interpolation,
      // including multiple samples in the pre-roll or a skipped interval.
      function lastAt(t){
        let lo=0,hi=count;
        while(lo+1<hi){
          const mid=Math.floor((lo+hi)/2);
          if(position(stamp(mid))<=t)lo=mid;else hi=mid;
        }
        return lo;
      }
      const a=lastAt(state.frame),left=a?Math.max(0,position(stamp(a))):0;
      const right=a+1<count?position(stamp(a+1)):left;
      const b=a+1<count?lastAt(right):a;
      load(a,0,left);load(b,stride,right);
      return read(state,position);
    };
  }
  function finish(position,frames){
    if(!count)throw Error('Missing stage inputs.');
    const out=new Float64Array(count*stride);
    let end=0;
    for(let n=0;n<count;n++){
      const row=pages[Math.floor(n/capacity)],i=n%capacity*stride;
      const t=Math.max(0,position(row[i]));
      if(t>=frames&&end)break;
      // The last pre-roll snapshot supplies the first picture. Collapse
      // repeated clock readings at a single sample just like the mixer.
      while(end&&t<=out[end-stride])end-=stride;
      out.set(row.subarray(i,i+stride),end);
      out[end]=end?t:0;
      end+=stride;
    }
    pages.length=0;
    const movie={rows:out.subarray(0,end),grids:tracks};
    if(names.length===2&&names.every(name=>typeof name==='string'))movie.names=names.slice();
    if(movie.names||loads.length){
      movie.loads=[];
      for(const entry of loads){
        const frame=Math.max(0,position(entry.frame));
        if(frame>=frames)break;
        movie.loads.push({...entry,frame});
      }
    }
    return movie;
  }
  return {capture,journal,restoreJournal,finish,liveScene,grids:tracks,names,loads,replaceDeck,get count(){return count;}};
}

// Rehydrate each immutable section map once. The initial decks are 0 and
// 1. Replacement n has source index n+2 for the rest of the take.
export function createCinemaScene(cinema,targets){
  const rows=cinema.rows,stride=24;
  const hydrate=({duration,events})=>({duration,performance:events,beatAt:t=>t});
  const grids=cinema.grids.map(hydrate),loads=cinema.loads??[],byDeck=[[],[]];
  let indexed=0;
  const identity=t=>t;
  function sourceAt(deck,frame,position){
    for(;indexed<loads.length;indexed++){
      const change=loads[indexed];
      byDeck[change.deck].push(indexed);
      grids.push(hydrate(change.grid));
    }
    const ids=byDeck[deck];
    let lo=0,hi=ids.length;
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if(position(loads[ids[mid]].frame)<=frame)lo=mid+1;else hi=mid;
    }
    return lo?ids[lo-1]+2:deck;
  }
  return function scene({frame,beat,values,mixFrame=-1,mixEdited=false},position=identity){
    let lo=0,hi=rows.length/stride;
    while(lo+1<hi){
      const mid=Math.floor((lo+hi)/2);
      if(rows[mid*stride]<=frame)lo=mid;else hi=mid;
    }
    const i=lo*stride,j=i+stride,flags=rows[i+2],leader=rows[i+3];
    const gridIndex=sourceAt(leader,frame,position);
    // A replacement may have a similar beat number to its predecessor.
    // Never blend observations across a change of the active source.
    const continuous=j<rows.length&&rows[j+2]===flags&&rows[j+3]===leader&&
      (!loads.length||sourceAt(leader,rows[i],position)===sourceAt(leader,rows[j],position))&&
      rows[j+1]>=rows[i+1]&&rows[j+1]-rows[i+1]<.35;
    const f=continuous?(frame-rows[i])/(rows[j]-rows[i]):0;
    const read=k=>f?rows[i+k]+f*(rows[j+k]-rows[i+k]):rows[i+k];
    const moment=flags&8?beat:read(1);
    const deck=(k,bit)=>({playing:!!(flags&bit),beat:moment,energy:read(k),bass:read(k+1),air:read(k+2),hit:read(k+3)});
    const params={};
    for(let k=0;k<targets.length;k++){
      const name=targets[k],base=rows[i+13+k];
      // The native take reader applies gesture changes on their recorded
      // sample, even when several arrived within one display refresh.
      if(name in values)params[name]=values[name];
      else if(base>=0)params[name]=continuous&&rows[j+13+k]>=0?read(13+k):base;
    }
    // Return and Hold change the audible balance without writing a gesture.
    // Use the last observed output until a newer fader touch. Do not ramp
    // towards the *next* snapshot before its touch or Return actually lands.
    // A deliberate per-pass edit takes precedence until the next movement.
    const mix=(flags&16)&&!mixEdited&&mixFrame<=rows[i]?rows[i+4]:values['mix.position']??read(4);
    return {sample:{a:deck(5,1),b:deck(9,2),mix},
      params,reduced:!!(flags&4),grid:grids[gridIndex],gridIndex,leader};
  };
}
