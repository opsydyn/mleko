// Sorted pages keep appends cheap, including when a loop or seek sends the
// write head backwards. Only the overview can collapse points for display.
export function createGesturePass(){
  const lanes=new Map(),pageSize=512;
  let size=0,end=0;
  function lower(rows,beat,field){
    let lo=0,hi=rows.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(rows[mid][field]<beat)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function page(rows){
    return {rows,end:rows.at(-1)?.beat,peaks:null};
  }
  function push(target,beat,value,grid=0){
    if(!Number.isFinite(beat)||!Number.isFinite(value)||!Number.isFinite(grid)||grid<0)return false;
    beat=Math.max(0,beat);
    if(grid)beat=Math.round(beat/grid)*grid;
    if(!Number.isFinite(beat)||beat>1000000)return false;
    let pages=lanes.get(target);
    if(!pages)lanes.set(target,pages=[page([])]);
    const i=Math.min(pages.length-1,lower(pages,beat,'end'));
    const chunk=pages[i],rows=chunk.rows,j=lower(rows,beat,'beat');
    // Free mode retains every distinct binary64 beat. A stationary clock
    // or an explicitly snapped grid has one value per lane at that beat.
    const point={target,beat,value:Math.min(1,Math.max(0,value)),curve:'linear'};
    if(rows[j]?.beat===beat)rows[j]=point;
    else{rows.splice(j,0,point);size++;}
    if(rows.length>pageSize)pages.splice(i+1,0,page(rows.splice(pageSize/2)));
    chunk.end=rows.at(-1).beat;
    chunk.peaks=null;
    end=Math.max(end,beat);
    return true;
  }
  function overview(chunk){
    if(chunk.peaks)return chunk.peaks;
    const rows=chunk.rows;
    let lo=rows[0],hi=lo;
    for(const p of rows){
      if(p.value<lo.value)lo=p;
      if(p.value>hi.value)hi=p;
    }
    return chunk.peaks=[...new Set([rows[0],lo,hi,rows.at(-1)])].sort((a,b)=>a.beat-b.beat);
  }
  function points(target,from=0,to=Infinity,pixel=0){
    const pages=lanes.get(target)??[],out=[];
    for(let i=lower(pages,from,'end');i<pages.length;i++){
      const chunk=pages[i],rows=chunk.rows;
      if(rows[0].beat>to)break;
      if(pixel>0&&chunk.end-rows[0].beat<pixel)out.push(...overview(chunk));
      else out.push(...rows);
    }
    return out;
  }
  function finish(base){
    if(!size)return base.slice();
    const keys=[],ranges=new Map();
    for(const target of lanes.keys()){
      const raw=points(target);
      ranges.set(target,[raw[0].beat,raw.at(-1).beat]);
      for(let j=0;j<raw.length;j++){
        const point=raw[j];
        // Hold stationary controls through rests without inventing samples.
        keys.push(raw[j+1]?.beat-point.beat>.5?{...point,curve:'hold'}:point);
      }
    }
    const keep=base.filter(p=>{
      const range=ranges.get(p.target);
      return !range||p.beat<range[0]||p.beat>range[1];
    });
    return keep.concat(keys.sort((a,b)=>a.beat-b.beat));
  }
  return {push,points,finish,get size(){return size;},get end(){return end;},
    get targets(){return [...lanes.keys()];}};
}

// Emergency export when a take crosses the single-file budget. Each part is
// an ordinary .mleko score with the same deck configuration and absolute
// beat positions. Generate one at a time to avoid retaining multiple files.
export function* gestureParts(base,keys,syntax,limit=64*1024*1024){
  const skeleton=syntax(base).setGestures([]);
  const writer=syntax(skeleton),encoder=new TextEncoder();
  const room=limit-encoder.encode(skeleton).length;
  const rows=keys.slice().sort((a,b)=>a.beat-b.beat);
  let first=0,number=1;
  while(first<rows.length){
    let count=Math.min(rows.length-first,Math.max(1,Math.floor(room/84)));
    for(;;){
      let source;
      try{source=writer.setGestures(rows.slice(first,first+count));}
      catch(e){if(!/64 MiB/.test(e.message))throw e;}
      if(source&&encoder.encode(source).length<=limit){
        first+=count;
        yield {source,number:number++,last:first===rows.length};
        break;
      }
      if(count===1)throw Error('The deck setup leaves no space for a single point.');
      count=Math.ceil(count/2);
    }
  }
}
