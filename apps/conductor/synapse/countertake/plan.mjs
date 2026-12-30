import {loadSources,passages} from '../comp/arrangement.mjs';
import {parameters} from '../precision/curves.mjs';
import {score} from '../session/score.mjs';
import {suggest} from './agents.mjs';
import {splice} from './splice.mjs';

export const groups={eq:['hz','gain'],compressor:['threshold','ratio'],width:['spread']};
const mapLanes=fn=>Object.fromEntries(parameters.map(key=>[key,fn(key)]));
function routes(row){
  return mapLanes(key=>{
    const {source,fade}=row[key];
    return {source,fade};
  });
}

// An older Comp selection applies a single take to all five controls.
// Reopen its saved decisions, even when new scoring would choose differently.
export function expand(saved){
  return saved.segments.map(({start,end,lanes,source,fade})=>({
    start,end,lanes:saved.version===1?mapLanes(()=>({source,fade})):routes(lanes)
  }));
}
export function picks({spans,suggestions}){
  return spans.map(({start,end},i)=>({start,end,lanes:routes(suggestions[i])}));
}
export function analyse(sources,pair,policy,hold,segments){
  const spans=passages(pair,sources,segments,false);
  const plan={sources,hold,spans,suggestions:suggest(sources,spans,policy)};
  plan.segments=segments??picks(plan);
  return plan;
}
export async function arrange(project,store,compile,policy,ids,hold,saved){
  const sources=await loadSources(project,store,compile,ids,hold);
  return analyse(sources,project.pair,policy,hold,saved&&expand(saved));
}
export function recipe({sources,segments,hold}){
  return {version:2,sources:sources.map(s=>s.id),segments:structuredClone(segments),hold};
}
export function flatten(plan,compile,group){
  const t=splice(plan.sources,plan.segments);
  // Listen to a complete effect in the mix, retaining interacting controls.
  if(group){
    const allowed=groups[group];
    const neutral={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
    for(const k of parameters)if(!allowed.includes(k))t.base[k]=neutral[k];
    t.events=t.events.filter(e=>allowed.includes(e.key));
  }
  return compile(score(t));
}
export function switching(segments,i,key){
  return i>0&&segments[i].lanes[key].source!==segments[i-1].lanes[key].source;
}
export function assign(plan,i,keys,source){
  const {segments,suggestions}=plan;
  if(!plan.sources.some(s=>s.id===source&&s.end>=segments[i].end))throw Error('Take ends before this passage.');
  for(const key of keys){
    if(!parameters.includes(key))throw Error('Unknown parameter.');
    if(segments[i].lanes[key].source===source)continue;
    const incoming=switching(segments,i,key);
    const nextWasJoin=i+1<segments.length&&switching(segments,i+1,key);
    segments[i].lanes[key].source=source;
    // Re-evaluate only the two joins adjacent to this override. Retain
    // existing user transitions, even a hard cut.
    for(const j of [i,i+1]){
      if(!segments[j])continue;
      const lane=segments[j].lanes[key];
      if(!switching(segments,j,key))lane.fade=0;
      else if(!(j===i?incoming:nextWasJoin))lane.fade=suggestions[j][key].fade||40;
    }
  }
}
export function split(segments,frame){
  const i=segments.findIndex(s=>s.start<frame&&frame<s.end);
  if(i<0)throw Error('Position the full-track cursor inside a passage.');
  if(segments.length>=2048)throw Error('Passage limit reached.');
  const part=segments[i],right=structuredClone(part);
  right.start=frame;part.end=frame;
  for(const k of parameters)right.lanes[k].fade=0;
  segments.splice(i+1,0,right);
  return i+1;
}
