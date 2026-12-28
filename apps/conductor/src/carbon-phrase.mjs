// Pack the upcoming part of each sorted section map. Memory is fixed
// across arbitrary track lengths and repeated seeks. Blood performs
// candidate selection, evidence weighting and monotonic path recovery.
export function createCarbonPhrase(wasm,reserve,refreshViews){
  const kinds=['','buildup','drop','breakdown'];
  const limit=512;
  let config,left,right,path,output;
  function pack(target,rows,beat,phrase){
    let lo=0,hi=rows.length;
    while(lo<hi){
      const mid=lo+Math.floor((hi-lo)/2);
      if(rows[mid].beat<beat)lo=mid+1;
      else hi=mid;
    }
    let pos=0;
    for(let i=lo;i<rows.length && pos<limit*3;i++){
      const marker=rows[i];
      if(marker.confidence<phrase.confidence || phrase.weights[marker.kind]===0)continue;
      target[pos++]=marker.beat;
      target[pos++]=kinds.indexOf(marker.kind);
      target[pos++]=marker.confidence;
    }
    return pos;
  }
  return function match(plan,leaderMarkers,followerMarkers,leaderBeat=0,followerBeat=0){
    const phrase=plan.phrase;
    if(!phrase || phrase.enabled===false || plan.lock?.enabled===false ||
       !leaderMarkers.length || !followerMarkers.length)return [];
    if(!config){
      config=reserve(Float64Array,8);
      left=reserve(Float64Array,limit*3);
      right=reserve(Float64Array,limit*3);
      path=reserve(Float64Array,2048*7);
      output=reserve(Float64Array,limit*4);
    }
    refreshViews();
    const a=pack(left.view,leaderMarkers,leaderBeat,phrase);
    const b=pack(right.view,followerMarkers,followerBeat,phrase);
    if(!a || !b)return [];
    const w=phrase.weights;
    config.view.set([phrase.length,phrase.search,phrase.confidence,w.buildup,w.drop,w.breakdown,
      leaderBeat,followerBeat]);
    const result=wasm.mleko_carbon_phrase(config.ptr,config.size,left.ptr,a,right.ptr,b,
      path.ptr,path.size,output.ptr,output.size);
    if(result<1 || result>limit+1)throw RangeError('Invalid Carbon phrase plan or section map');
    const data=output.view;
    return Array.from({length:result-1},(_,i)=>{
      const j=4*i;
      return {kind:kinds[data[j+2]],leader:data[j],follower:data[j+1],confidence:data[j+3]};
    });
  };
}

