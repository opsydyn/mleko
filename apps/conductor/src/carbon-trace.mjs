// A pass holds applied controller movements in musical time. Capture does not
// compile code or change the score until the performer keeps the pass.
export function createGesturePass({limit=128,capacity=2048}={}){
  const lanes=new Map();
  let size=0,full=false;
  function push(target,beat,value,grid=0){
    if(!Number.isFinite(beat)||!Number.isFinite(value)||!Number.isFinite(grid)||grid<0)return false;
    const step=grid||1/96;
    beat=Math.round(Math.max(0,beat)/step)*step;
    if(beat>65535)return false;
    const tick=Math.round(beat*10000);
    let lane=lanes.get(target);
    if(!lane)lanes.set(target,lane=new Map());
    if(!lane.has(tick)){
      if(size>=capacity){
        // Keep the first capture intact if input exceeds the bounded buffer.
        full=true;
        if(!lane.size)lanes.delete(target);
        return false;
      }
      size++;
    }
    const v=Math.round(Math.min(1,Math.max(0,value))*10000)/10000;
    lane.set(tick,{target,beat:tick/10000,value:v,curve:'linear'});
    return true;
  }
  function points(target){
    return [...(lanes.get(target)?.values()??[])].sort((a,b)=>a.beat-b.beat);
  }
  function finish(base,max=limit){
    if(!size)return base.slice();
    const keys=[],ranges=new Map(),edges=[];
    // Keep endpoint timing for every touched lane. Fill the remaining
    // budget by greatest vertical error across all the lanes at once.
    function edge(series,lo,hi){
      const a=series[lo],b=series[hi];
      let error=.003,split=-1;
      for(let j=lo+1;j<hi;j++){
        const point=series[j],t=(point.beat-a.beat)/(b.beat-a.beat);
        const delta=Math.abs(point.value-(a.value+(b.value-a.value)*t));
        if(delta>error){error=delta;split=j;}
      }
      if(split>=0)edges.push({series,lo,hi,error,split});
    }
    for(const target of lanes.keys()){
      const raw=points(target),series=[];
      ranges.set(target,[raw[0].beat,raw.at(-1).beat]);
      for(const point of raw){
        const prev=series.at(-1);
        // Long rests between movements should sound stationary.
        if(prev && point.beat-prev.beat>.5 && prev.value!==point.value)
          series.push({...prev,beat:Math.round((point.beat-.0625)*10000)/10000});
        series.push(point);
      }
      keys.push(series[0]);
      if(series.length>1){
        keys.push(series.at(-1));
        edge(series,0,series.length-1);
      }
    }
    const keep=base.filter(p=>{
      const range=ranges.get(p.target);
      return !range||p.beat<range[0]||p.beat>range[1];
    });
    if(keep.length+keys.length>max)
      throw Error('Too few free keys for this pass. Cancel and remove some points first.');
    while(edges.length && keep.length+keys.length<max){
      let best=0;
      for(let i=1;i<edges.length;i++)if(edges[i].error>edges[best].error)best=i;
      const [{series,lo,hi,split}]=edges.splice(best,1);
      keys.push(series[split]);
      edge(series,lo,split);edge(series,split,hi);
    }
    return keep.concat(keys.sort((a,b)=>a.beat-b.beat));
  }
  return {push,points,finish,get size(){return size;},get full(){return full;},
    get targets(){return [...lanes.keys()];}};
}
