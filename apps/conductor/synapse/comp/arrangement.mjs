import {suggest} from './agents.mjs';
import {splice} from './splice.mjs';
import {score} from '../session/score.mjs';

// Retain the entire mix, including unmatched phrases and any tail beyond
// the common comparison duration. Split one short cue to allow a join.
export function passages(pair,sources,restored,splitSingle=true){
  const {rate,frames}=pair.songs[0],rows=pair.profiles[0];
  const matches=new Map(pair.alignment?.pairs.map(p=>[p.i,p]));
  const points=new Set([0,frames]);
  for(const {at,duration} of rows){
    points.add(Math.round(at*rate));
    points.add(Math.round((at+duration)*rate));
  }
  for(const {end} of sources)points.add(end);
  if(splitSingle&&points.size===2){
    const ticks=rows[0]?.ticks;
    const mid=ticks?.[Math.floor(ticks.length/2)];
    points.add(mid>0&&mid*rate<frames?Math.round(mid*rate):Math.floor(frames/2));
  }
  const sorted=Array.from(points).filter(t=>t>=0&&t<=frames).sort((a,b)=>a-b);
  const spans=restored??sorted.slice(1).map((end,i)=>({start:sorted[i],end}));
  if(spans.length>2048)throw Error('Use longer analysis windows for this track.');
  let i=0;
  return spans.map(({start,end})=>{
    while(rows[i+1]&&Math.round(rows[i+1].at*rate)<=start)i++;
    const row=rows[i];
    if(!row||start>=Math.round((row.at+row.duration)*rate))return {start,end,role:'cue'};
    const match=matches.get(i);
    const ref=matches.size?match?.ref:pair.profiles[1][i];
    return {start,end,role:match?.a??'cue',mix:row,ref};
  });
}

export async function loadSources(project,store,compile,ids,hold){
  if(ids.length<2||ids.length>12||new Set(ids).size!==ids.length)
    throw Error('Select 2–12 different performances.');
  const sources=[];
  for(const id of ids){
    const row=await store.load(id);
    if(row.pairId!==project.key||!row.complete)throw Error('Use completed takes from this comparison.');
    const take=compile(score({...row.header,events:row.events}));
    sources.push({id,take,recordedFrames:row.recordedFrames,end:hold?take.frames:row.recordedFrames});
  }
  return sources;
}

export async function arrange(project,store,compile,policy,ids,hold,restored){
  const sources=await loadSources(project,store,compile,ids,hold);
  const spans=passages(project.pair,sources,restored);
  const suggestions=suggest(sources,spans,policy);
  const segments=spans.map(({start,end},i)=>{
    const {source,fade}=(restored??suggestions)[i];
    return {start,end,source,fade};
  });
  return {sources,spans,suggestions,segments,hold};
}

export function flatten(plan,compile){
  return compile(score(splice(plan.sources,plan.segments)));
}

export function recipe({sources,segments,hold}){
  return {version:1,sources:sources.map(s=>s.id),segments:segments.map(s=>({...s})),hold};
}
