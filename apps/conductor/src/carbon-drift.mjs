// Refine only the virtual Deck clock. The section map, source PCM and
// other Mleko instruments retain the original shared listener output.
export function createCarbonDrift(wasm,reserve,refreshViews) {
  let path,output;
  return function drift(baseGrid,power,low,air,hits,offsets) {
    const n=power.length;
    if(low.length!==n || air.length!==n || hits.length!==n || (offsets && offsets.length!==n))
      throw RangeError('Inconsistent Carbon analysis lanes');
    let count=0;
    for(let i=0;i<n;i++)if(hits[i] && power[i]>.00006) count++;
    const unchanged=(anchors=0,confidence=baseGrid.confidence)=>({
      ...baseGrid,confidence,anchors,adaptive:false
    });
    if(count<8)return unchanged(count,0);
    refreshViews();
    if(!path || path.size<7*count){
      const size=2**Math.ceil(Math.log2(count));
      path=reserve(Float64Array,7*size);
      output=reserve(Float64Array,4+2*size);
    }
    let j=0;
    for(let i=0;i<n;i++){
      if(!hits[i] || !(power[i]>.00006))continue;
      let bass=0;
      for(let k=i;k<Math.min(n,i+5);k++)bass=Math.max(bass,low[k]);
      path.view[j++]=i+(offsets?.[i]??0)/480;
      path.view[j++]=Math.min(1,bass/(power[i]+.0001))/(1+Math.min(1,air[i]));
      j+=5;
    }
    const code=wasm.mleko_carbon_drift(path.ptr,j,baseGrid.bpm,baseGrid.origin,
      baseGrid.confidence,output.ptr,output.size);
    if(!code)return unchanged(0,0);
    const [quality,anchors]=output.view;
    if(code===1)return unchanged(anchors,0);
    if(code===2)return unchanged(anchors);
    const points=code-1, knots=output.view,origin=knots[4];
    const changes=[];
    let bpm, prior, deviation=0;
    for(let i=0;i<points;i++){
      const pos=4+2*i,time=knots[pos];
      const delta=(time-baseGrid.origin)*baseGrid.bpm/60;
      deviation=Math.max(deviation,Math.abs(delta-Math.round(delta))*60/baseGrid.bpm);
      if(i+1===points) break;
      const rate=60*(knots[pos+3]-knots[pos+1])/(knots[pos+2]-time);
      if(!Number.isFinite(rate) || rate<40 || rate>240)return unchanged(anchors);
      if(!i)bpm=rate;
      else if(Math.abs(rate-prior)>1e-8)changes.push({time,bpm:rate});
      prior=rate;
    }
    const confidence=Math.max(baseGrid.confidence,quality);
    // Even a steady tempo can start partway through a hop. Keep the
    // existing grid on busy tracks, and honor a clean sub-hop phase.
    const tolerance=offsets && quality>.8 ? .0005 : .015;
    if(!baseGrid.changes.length && deviation<tolerance)return unchanged(anchors,confidence);
    return {origin,bpm,changes,confidence,anchors,adaptive:changes.length>0};
  };
}
