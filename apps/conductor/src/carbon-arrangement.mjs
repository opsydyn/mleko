// Resolve score overrides against each recording's own grid. All matching,
// phrase-length choices and the actual edit schedule are native Blood.
export function createCarbonArrangement(wasm,reserve,refreshViews,match){
  const splice=reserve(Float64Array,32);
  function markers(grid,duration,plan,index){
    const authored=plan.phrase.cues.filter(c=>c.deck===index);
    const overrides=new Set(authored.map(c=>c.kind));
    const result=[];
    for(const e of grid.sections??[]){
      if(overrides.has(e.kind)||!['buildup','breakdown','drop'].includes(e.kind))continue;
      const beat=Math.round(grid.beatAt(e.time));
      const time=grid.secondsAt(beat);
      if(beat<0||time<0||time>=duration)continue;
      result.push({...e,beat,time,detectedTime:e.time,manual:false});
    }
    for(const cue of authored){
      const time=grid.secondsAt(cue.beat);
      if(time>=0&&time<duration)result.push({...cue,time,confidence:1,manual:true});
    }
    result.sort((a,b)=>a.beat-b.beat||Number(b.manual)-Number(a.manual)||b.confidence-a.confidence);
    // Avoid simultaneous contradictory section labels at a quantized beat.
    const unique=result.filter((event,i)=>!i||event.beat!==result[i-1].beat);
    return Object.freeze(unique.map(Object.freeze));
  }
  function arrange(plan,decks,clock,shift){
    const {master,phrase,lock}=plan;
    if(Math.abs(clock-Math.round(clock))<1e-7)clock=Math.round(clock);
    const m=decks[master],f=decks[1-master];
    const map=(d,i)=>d.grid.markers??markers(d.grid,d.duration,plan,i);
    const left=map(m,master),right=map(f,1-master);
    const offset=lock.offset>0.5?lock.offset-1:lock.offset;
    const candidates=match(plan,left,right,clock-1e-7,clock+shift-offset-1e-7);
    const pairs=[],edits=[];
    const end=f.grid.beatAt(f.duration);
    let start=clock,prior=shift,rejected=0;
    for(const pair of candidates){
      const goal=pair.follower+offset;
      if(goal>=end || f.grid.secondsAt(goal)<0){rejected++;continue;}
      refreshViews();
      const code=wasm.mleko_carbon_splice(phrase.length,phrase.search,start,prior,
        pair.leader,goal,splice.ptr,splice.size);
      if(!code){rejected++;continue;}
      const cuts=[];
      let before=prior,ok=true;
      for(let i=0;i<code-1;i++){
        const at=splice.view[2*i],after=splice.view[2*i+1];
        const oldBeat=at+before,newBeat=at+after;
        if(at<start-1e-6 || oldBeat>=end || newBeat>=end || f.grid.secondsAt(newBeat)<0){ok=false;break;}
        cuts.push(Object.freeze({at,shift:after,by:Math.round(after-before),kind:pair.kind,leader:pair.leader}));
        before=after;
      }
      if(!ok){rejected++;continue;}
      pairs.push(Object.freeze({...pair,shift:before,change:Math.round(before-prior),cuts:cuts.length}));
      edits.push(...cuts);
      start=pair.leader;
      prior=before;
    }
    return Object.freeze({pairs:Object.freeze(pairs),edits:Object.freeze(edits),rejected,offset});
  }
  return Object.freeze({markers,match,arrange});
}
