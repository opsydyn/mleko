import {windows} from '../precision/advice.mjs';
import {ranges} from '../precision/curves.mjs';

const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));
const between=(key,a,b,t)=>key==='hz'?a*(b/a)**t:a+(b-a)*t;
const within=(key,value,limits)=>Math.round(clamp(value,...limits[key])*100)/100;

// Work in knob space and actual elapsed time. Keep the endpoints of each
// separate drag, including the two sides of a long hold, exactly as played.
function motion({rate,events},limits){
  const prev=new Map(),next=events.map(e=>({...e}));
  for(let i=0;i<events.length;i++){
    const c=events[i],key=c.key;
    const [first,middle]=prev.get(key)??[];
    prev.set(key,[middle,i]);
    if(first===undefined)continue;
    const a=events[first],b=events[middle];
    const left=b.frame-a.frame,right=c.frame-b.frame;
    if(!left||!right||Math.max(left,right)>rate*.18)continue;
    const line=between(key,a.value,c.value,left/(left+right));
    next[middle].value=within(key,between(key,b.value,line,.25),limits);
  }
  return next;
}

// Move a whole gesture together. A 150 ms separation exceeds twice the
// largest shift, keeping successive gestures ordered even at opposite offsets.
function pulse({rate,frames,events},cues){
  const ticks=[];
  for(const {at,row:{mix}} of cues){
    for(const beat of mix.ticks??[])ticks.push(Math.round((at+beat)*rate));
  }
  if(!ticks.length)return;
  let index=0,moved=0;
  const next=[];
  for(let i=0;i<events.length;){
    let end=i+1;
    while(end<events.length&&events[end].frame-events[end-1].frame<=rate*.15)end++;
    const start=events[i].frame;
    while(index+1<ticks.length&&Math.abs(ticks[index+1]-start)<=Math.abs(ticks[index]-start))index++;
    const delta=ticks[index]-start;
    const shift=Math.abs(delta)<=rate*.07?
      clamp(Math.round(delta/2),-start,frames-1-events[end-1].frame):0;
    if(shift)moved++;
    for(;i<end;i++)next.push({...events[i],frame:events[i].frame+shift});
  }
  if(moved)return {events:next,reason:'Nudge '+moved+' gesture start'+(moved===1?'':'s')+
    ' halfway toward the nearest detected beat, up to 35 ms. Keep the timing inside each gesture.'};
}

// A quiet or unmatched passage supplies no evidence. Only touch recorded
// controls, using the actual EQ frequency at each gain move.
function balance({rate,events,base},cues,limits){
  const changed=new Set(),metrics=new Set();
  let index=0,hz=base.hz;
  const next=events.map(event=>{
    const {frame,key,value}=event;
    if(key==='hz')hz=value;
    while(index<cues.length&&frame>=Math.round((cues[index].at+cues[index].duration)*rate))index++;
    const cue=cues[index];
    if(!cue||frame<Math.round(cue.at*rate))return {...event};
    const {mix,ref}=cue.row;
    if(!(mix.level> -70&&ref.level> -70))return {...event};
    let a,b,label,minimum,scale,maximum;
    if(key==='gain'){
      const band=hz<250?0:hz<4000?1:2;
      [a,b,label,minimum,scale,maximum]=[mix.bands?.[band],ref.bands?.[band],['bass','mid','treble'][band],1,-.06,.6];
    }else if(key==='spread'){
      [a,b,label,minimum,scale,maximum]=[mix.side,ref.side,'stereo width',2,-.4,4];
    }else if(key==='ratio'||key==='threshold'){
      [a,b,label,minimum,scale,maximum]=[mix.crest,ref.crest,'crest factor',1,key==='ratio'?.05:-.2,key==='ratio'?.2:1];
    }
    if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)<minimum)return {...event};
    const adjusted=within(key,value+clamp((a-b)*scale,-maximum,maximum),limits);
    if(adjusted!==value){changed.add(cue.phrase);metrics.add(label)}
    return {...event,value:adjusted};
  });
  if(changed.size)return {events:next,reason:'Adjust moves using '+[...metrics].join(', ')+
    ' differences across '+changed.size+' matched passage'+(changed.size===1?'':'s')+'. Check against the reference.'};
}

export function proposals(take,pair,policy){
  const {events,base}=take;
  if(!events.length)return [];
  const limits=ranges(policy.correction);
  const cues=pair?.alignment?.pairs?.length||pair?.profiles?windows(pair):[];
  const out=[];
  function add(name,idea){
    if(!idea)return;
    const identical=list=>list.every(({value,frame},i)=>idea.events[i].value===value&&idea.events[i].frame===frame);
    if(identical(events)||out.some(p=>identical(p.take.events)))return;
    out.push({name,reason:idea.reason,take:{...take,base:{...base},events:idea.events}});
  }
  add('Motion',{events:motion(take,limits),reason:'Smooth interior turns by 25% while keeping drag endpoints and holds.'});
  add('Pulse',pulse(take,cues));
  add('Balance',balance(take,cues,limits));
  if(out.length<2)add('Restraint',{
    events:events.map(e=>({...e,value:within(e.key,between(e.key,e.value,base[e.key],.15),limits)})),
    reason:'Reduce excursions from the starting controls by 15%. Keep all event times.'
  });
  return out;
}
