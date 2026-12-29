import {ranges} from '../precision/curves.mjs';
import {nudge} from '../taste/agent.mjs';
import {axes,describe} from '../taste/profile.mjs';
import {recommend as rank} from '../taste/analysis.mjs';

const controls=['gain','ratio','spread'];
const maxEvents=1000000;

// Work only inside explicitly approved, half-open dry-mix frame ranges.
// Joining adjacent ranges avoids an artificial reset or taper at a seam.
function intervals(windows,length){
  if(windows==null)return [];
  if(!Array.isArray(windows))throw Error('Check Context windows.');
  const spans=[];
  for(const row of windows){
    const {start,end}=row??{},last=spans.at(-1);
    if(!Number.isSafeInteger(length)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
       start<(last?.end??0)||start>=end||end>length)throw Error('Check Context windows.');
    if(last?.end===start)last.end=end;
    else spans.push({start,end});
  }
  return spans;
}

// Merge the original event clock with section boundaries. Keep the dry
// latches separate so a change can neither compound nor carry past its end.
export function refinement(take,weights,correction,windows,adjust=nudge){
  if(!take||!weights)return null;
  const spans=intervals(windows,take.frames),source=take.events;
  if(!spans.length||source.length>maxEvents)return null;
  if(axes.some(k=>!Number.isFinite(weights[k])||Math.abs(weights[k])>20))
    throw Error('Check Context influence limits.');
  if(!axes.some(k=>weights[k]))return null;
  const limits=ranges(correction),changes={},events=[];
  const dry={...take.base},output={...take.base};
  let i=0,j=0,active=false,inserted=0;
  while(i<source.length||j<spans.length){
    const edge=active?spans[j].end:spans[j]?.start??take.frames;
    const next=i<source.length?source[i]?.frame:take.frames;
    if(!Number.isSafeInteger(next)||next<0||i<source.length&&next>=take.frames||
       i&&next<source[i-1].frame)throw Error('Check Context move timing.');
    const frame=Math.min(next,edge);
    if(frame===take.frames)break;
    if(frame===edge){
      if(active)j++;
      active=!active;
    }
    // Read the final frequency and all simultaneous moves before deciding
    // gain. Preserve their order and edit only the effective last write.
    const last={};
    while(source[i]?.frame===frame){
      const event=source[i++];
      dry[event.key]=event.value;
      last[event.key]=events.length;
      events.push({...event});
    }
    for(const key of controls){
      const value=active?adjust(key,dry[key],dry.hz,weights,limits,changes):dry[key];
      if(last[key]!==undefined)events[last[key]].value=value;
      else if(output[key]!==value){
        // Add a latch only for held controls at an edge or a band crossing.
        if(source.length+(++inserted)>maxEvents)return null;
        events.push({frame,key,value});
      }
      output[key]=value;
    }
  }
  if(!Object.keys(changes).length)return null;
  return {name:'Context',take:{...take,base:{...take.base},events},
    reason:describe(changes,1)+' · only matching passages. The original take is unchanged.'};
}

// Intersect actual Judgement clips with the selected context before the
// meter sees any samples. Subarray views retain the original sample clock.
// Taste handles shared frames once and keeps reference fit independent.
export function recommend(results,weights,mix,windows,tested){
  if(!results||!weights)return null;
  const spans=intervals(windows,mix?.left?.length);
  if(!spans.length)return null;
  const {rate,cues,rows}=results;
  if(!cues?.length||!rows?.length)return null;
  const clips=rows.map(({index,fit})=>({index,fit,clips:[]}));
  const passages=[];
  for(const [i,{start,frames}] of cues.entries()){
    const end=start+frames;
    if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(frames)||frames<=0||
       end>mix.left.length)throw Error('Invalid Context passage.');
    for(const span of spans){
      if(span.start>=end)break;
      if(span.end<=start)continue;
      const from=Math.max(start,span.start),to=Math.min(end,span.end);
      passages.push({start:from,frames:to-from});
      for(const [k,row] of rows.entries()){
        const clip=row.clips?.[i];
        if(clip?.rate!==rate||clip.left?.length!==frames||clip.right?.length!==frames)
          throw Error('Context requires aligned stereo clips.');
        clips[k].clips.push({rate,left:clip.left.subarray(from-start,to-start),
          right:clip.right.subarray(from-start,to-start)});
      }
    }
  }
  return rank({rate,cues:passages,rows:clips},weights,mix,tested);
}
