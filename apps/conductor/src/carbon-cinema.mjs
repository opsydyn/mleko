// Capture the stage's visual inputs instead of buffering 8 MB bitmaps.
// Coordinates use the actual worklet clock, shared with controller moves.
// Each row carries the leader's beat, both deck envelopes, blend and all
// eleven projection controls. Only the visual engine sees these snapshots.
export function createCinemaTape(engine,rate,grids){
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
  const tracks=grids.map(sections);
  let count=0;
  const stamp=n=>pages[Math.floor(n/capacity)][n%capacity*stride];
  function capture(at,frame,leader,master,params,reduced){
    const now=engine.sync.offset(0,rate,at);
    while(count&&now<=stamp(count-1))count--;
    const page=Math.floor(count/capacity),i=count%capacity*stride;
    const out=pages[page]??=new Float64Array(capacity*stride);
    out[i]=now;
    out[i+1]=beat((leader?frame.b:frame.a).beat);
    out[i+2]=(frame.a.playing?1:0)|(frame.b.playing?2:0)|(reduced?4:0)|(master===leader?8:0);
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
        !Number.isInteger(rows[i+2])||rows[i+2]<0||rows[i+2]>15||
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
  // Reuse the sealed scene sampler with a sliding two-row view. Its grids
  // stay stable throughout the take, so the renderer can cache cue tracks.
  function liveScene(){
    const rows=new Float64Array(stride*2);
    const read=createCinemaScene({rows,grids:tracks},targets);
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
      return read(state);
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
    return {rows:out.subarray(0,end),grids:tracks};
  }
  return {capture,journal,restoreJournal,finish,liveScene,grids:tracks,get count(){return count;}};
}

// Rehydrate the two archived section maps in beat units. Editing the score
// or loading other records after STOP cannot change an archived picture.
export function createCinemaScene(cinema,targets){
  const rows=cinema.rows,stride=24;
  const grids=cinema.grids.map(({duration,events})=>({duration,performance:events,beatAt:t=>t}));
  return function scene({frame,beat,values}){
    let lo=0,hi=rows.length/stride;
    while(lo+1<hi){
      const mid=Math.floor((lo+hi)/2);
      if(rows[mid*stride]<=frame)lo=mid;else hi=mid;
    }
    const i=lo*stride,j=i+stride,flags=rows[i+2],leader=rows[i+3];
    const continuous=j<rows.length&&rows[j+2]===flags&&rows[j+3]===leader&&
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
    return {sample:{a:deck(5,1),b:deck(9,2),mix:values['mix.position']??read(4)},
      params,reduced:!!(flags&4),grid:grids[leader],leader};
  };
}
