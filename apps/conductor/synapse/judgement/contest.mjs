import {stage} from '../session/timeline.mjs';
import {prepareAudio} from './audio.mjs';

// Keep a bounded sample of the actual, quantised outputs for instant
// switching. Always include the matched passage nearest the playhead.
export function auditionWindows(windows,rate,count,cursor){
  const frames=Math.floor(48*1024**2/(8*count));
  const cap=Math.min(frames,8*rate);
  const slots=Math.min(windows.length,Math.max(1,Math.floor(frames/cap)));
  let nearest=0,distance=Infinity;
  for(const [i,{mix}] of windows.entries()){
    const delta=Math.max(0,mix.at-cursor/rate,cursor/rate-mix.at-mix.duration+1/rate);
    if(delta<distance){nearest=i;distance=delta}
  }
  const focus=windows[nearest].mix;
  const chosen=new Set([nearest]);
  // First cover the track, then fill any spare space with adjacent cues.
  for(let i=0;i<slots&&chosen.size<slots;i++)
    chosen.add(Math.round(i*(windows.length-1)/Math.max(1,slots-1)));
  for(let i=0;i<windows.length&&chosen.size<slots;i++)chosen.add(i);
  return [...chosen].sort((a,b)=>a-b).map(i=>{
    const {mix,ref}=windows[i];
    const duration=Math.min(cap/rate,mix.duration,ref.duration);
    const extra=Math.max(0,mix.duration-duration);
    const offset=mix===focus?Math.min(extra,Math.max(0,cursor/rate-mix.at-duration/2)):0;
    const at=mix.at+offset;
    const referenceAt=ref.at+(extra?offset/extra*(ref.duration-duration):0);
    const start=Math.round(at*rate),frames=Math.min(cap,Math.round(duration*rate));
    return {start,frames,referenceAt,focus:i===nearest,at:start/rate,duration:frames/rate};
  });
}

export function excerpt(song,cue,reference=false){
  const {rate,left,right}=song,from=reference?Math.round(cue.referenceAt*rate):cue.start;
  const to=from+(reference?Math.round(cue.duration*rate):cue.frames);
  return {left:left.subarray(from,to),right:right.subarray(from,to),rate};
}

export async function contest({pair,sections,policy,entries,wasm,score,cursor=0,cancelled=()=>false,progress=()=>{}}){
  const rules=policy.judgement,headroom=policy.mastering.headroom;
  if(entries.length<2||entries.length>rules.renders)throw Error('Check the number of proposals.');
  const check=()=>{if(cancelled())throw new DOMException('Cancelled','AbortError')};
  check();
  const rate=pair.songs[0].rate;
  const seams=entries[0].plan.segments.slice(1).map(s=>s.start);
  let prefix='';
  const audio=await prepareAudio(pair,wasm,headroom,seams,cancelled,text=>progress(prefix+text));
  const cues=auditionWindows(audio.windows,rate,entries.length,cursor);
  const dry={name:'Original mix',agent:'Dry',evidence:audio.original,fit:score(rules,audio.original.losses)};
  const rows=[];
  for(const [index,item] of entries.entries()){
    check();
    prefix=(index+1)+' / '+entries.length+' · '+item.name+' · ';
    const {song,evidence}=await audio.evaluate(stage(item.take,sections));
    check();
    const fit=score(rules,evidence.losses);
    // Slice, never subarray, so the full master can be released before
    // the next render, even if a cue contains only a couple of seconds.
    const clips=cues.map(({start,frames})=>({rate,
      left:song.left.slice(start,start+frames),right:song.right.slice(start,start+frames)}));
    rows.push({...item,index,fit,evidence,clips});
  }
  rows.sort((a,b)=>b.fit-a.fit||a.index-b.index);
  return {rows,dry,rate,headroom,cues,reference:audio.reference,rules,
    matched:audio.matched,fallback:audio.fallback,improved:rows[0].fit>dry.fit};
}

// Whitelist report fields. Keep local archive identities, source audio,
// agent prompts, automation and the two file names out of the report.
export function report(result){
  const {rows,dry,rate,headroom,reference,rules,matched,fallback,improved}=result;
  return {version:1,rate,headroom,rules,matched,fallback,reference,dry,improved,
    proposals:rows.map(({name,agent,detail,fit,evidence})=>({name,agent,detail,fit,evidence}))};
}
