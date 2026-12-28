// Each recording keeps a grid and a compact, precomputed control envelope.
// A or B can be replaced while the other continues to play and automate.
export function createCarbonDeck(wasm,reserve,refreshViews,createStyleClock,refine){
  let scratch;
  const clock=createStyleClock(wasm,reserve,refreshViews,()=>[]);
  return function analyse(map,power,low,air,hits,duration,offsets){
    // Track sustained drift against the original onsets before normalizing.
    // Pinned tempos bypass the resulting changes inside the musical grid.
    if(refine)map={...map,grid:refine(map.grid,power,low,air,hits,offsets)};
    const n=power.length;
    refreshViews();
    if(!scratch || scratch.size<4*n)
      scratch=reserve(Float32Array,2**Math.ceil(Math.log2(4*n)));
    const w=scratch.view;
    w.set(power,0);w.set(low,n);w.set(air,2*n);w.set(hits,3*n);
    if(wasm.mleko_carbon_lanes(scratch.ptr,4*n)!==n)throw Error('Unable to measure performance signals');
    const lanes=w.slice(0,4*n);
    const sections=map.events.filter(e=>e.confidence>=.6);
    function gridFor(config){
      clock.reset(map);
      const grid={beats:4,bars:4,origin:config.origin};
      if(config.tempo!=='auto')grid.tempo=config.tempo;
      const timeline=clock.resolve({grid}).timeline;
      return Object.freeze({...timeline,pinned:!!grid.tempo,
        adaptive:!grid.tempo && map.grid.changes.length>0,
        reliable:!!grid.tempo || timeline.confidence>=.20});
    }
    function signals(grid,time,playing,rate=1){
      const beat=grid.beatAt(time), base=grid.tempoAt(time);
      let lo=0,hi=sections.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(sections[mid].time<=time)lo=mid+1;
        else hi=mid;
      }
      const ev=sections[lo-1];
      const end=ev?Math.min(sections[lo]?.time??duration,ev.end??duration):0;
      const active=!!ev && time<end;
      const section=active ? ev.kind : 'flow';
      const fade=active ? Math.max(0,Math.min(1,(time-ev.time)*base/15,(end-time)*base/15))
        : Math.max(0,Math.min(1,ev ? (time-end)*base/15 : 1,
          sections[lo] ? (sections[lo].time-time)*base/15 : 1));
      const pos=Math.min(n-1,Math.max(0,time*100)),index=Math.floor(pos), f=pos-index;
      const feature=k=>time>=duration || time<0 ? 0 :
        lanes[n*k+index]*(1-f)+lanes[n*k+Math.min(n-1,index+1)]*f;
      return {beat,bpm:base*rate,playing,section,sectionAmount:fade*fade*(3-2*fade),
        energy:feature(0),bass:feature(1),air:feature(2),hit:feature(3)};
    }
    return Object.freeze({duration,gridFor,signals,sections,detected:map.grid});
  };
}
