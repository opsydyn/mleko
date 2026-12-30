import {parameters,ranges} from '../precision/curves.mjs';

// Physical limits from the Studio grammar. The Session compiler also checks
// the user's (possibly tighter) correction policy before audition or saving.
const bounds=ranges({eq:6,ratio:4,width:50});
function valid(key,v,rate){
  if(typeof key!=='string'||!Object.hasOwn(bounds,key)||!Number.isFinite(v))return false;
  const [lo,hi]=bounds[key];
  return v>=lo&&v<=hi&&(key!=='hz'||v<rate/2)&&Math.abs(v*100-Math.round(v*100))<1e-7;
}
export function indexSources(sources,rate,frames){
  const map=new Map();
  for(const {id,take,end} of sources){
    if(id==null||id===''||map.has(id))throw Error('Each take needs a unique ID.');
    if(take.rate!==rate||take.frames!==frames)throw Error('Use takes from the same mix clock.');
    if(!Number.isInteger(end)||end<0||end>frames)throw Error('Invalid recording end.');
    if(!Array.isArray(take.events)||!parameters.every(k=>valid(k,take.base[k],rate)))
      throw Error('Invalid take settings.');
    let last=0;
    for(const e of take.events){
      if(!Number.isInteger(e.frame)||e.frame<last||e.frame>=frames||!valid(e.key,e.value,rate))
        throw Error('Invalid or unordered move at frame '+e.frame+'.');
      last=e.frame;
    }
    map.set(id,{rate,events:take.events,end,at:0,held:{...take.base}});
  }
  return map;
}

// Every source moves forward only. Its controls continue to latch during
// skipped passages, including when a previously used source returns.
export function advance(src,end,emit){
  while(src.at<src.events.length&&src.events[src.at].frame<end){
    const {frame,key,value}=src.events[src.at++];
    src.held[key]=value;
    if(emit)emit(frame,key,value);
  }
}
function blend(src,start,until,live,emit){
  const from={...live},length=until-start;
  // Sample at least once per millisecond, plus every incoming move. Short
  // ramps get up to 16 steps, bounded by their number of audio frames.
  const steps=Math.min(length,Math.max(16,Math.ceil(length*1000/src.rate)));
  let step=1,frame=start;
  while(frame<until){
    advance(src,frame+1);
    const t=(frame-start)/length,w=t*t*(3-2*t);
    for(const k of parameters){
      const a=from[k],b=src.held[k];
      const v=k==='hz'?a*(b/a)**w:a+w*(b-a);
      const value=Math.round(v*100)/100;
      if(value!==live[k])emit(frame,k,value);
    }
    const tick=start+Math.round(step*length/steps);
    frame=Math.min(tick,src.events[src.at]?.frame??until);
    if(frame===tick)step++;
  }
}

// Flatten a full-coverage comp to an independent sample-frame Session score.
// Segment ends are exclusive. Only a change of take causes a transition.
export function splice(sources,segments){
  if(!sources.length||!segments.length)throw Error('Choose takes and passages first.');
  const {rate,frames}=sources[0].take;
  if(!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isInteger(frames)||frames<1||frames>rate*3600)
    throw Error('Invalid mix clock.');
  const map=indexSources(sources,rate,frames),events=[];
  let base,live,previous,position=0;
  function emit(frame,key,value){
    if(events.length>=1000000)throw Error('Comp exceeds one million moves. Try shorter transitions.');
    events.push({frame,key,value});
    live[key]=value;
  }
  for(const {start,end,source,fade} of segments){
    const src=map.get(source);
    if(!src)throw Error('Unknown take at frame '+start+'.');
    if(start!==position||!Number.isInteger(end)||end<=start||end>frames)
      throw Error('Passages must be contiguous and in mix order.');
    if(src.end<end)throw Error('The selected take ends before this passage finishes.');
    if(!Number.isInteger(fade)||fade<0||fade>250)throw Error('Set the transition to 0–250 whole milliseconds.');
    if(!previous){
      base={...src.held};live={...base};
    }else if(src!==previous){
      advance(src,start);
      const until=Math.min(end-1,start+Math.round(fade*rate/1000));
      if(until>start)blend(src,start,until,live,emit);
      // A move exactly at the handoff wins. Don't inject another move for
      // that key, and retain all same-frame events in original order.
      const touched=new Set();
      for(let i=src.at;src.events[i]?.frame===until;i++)touched.add(src.events[i].key);
      for(const k of parameters)if(!touched.has(k)&&live[k]!==src.held[k])emit(until,k,src.held[k]);
    }
    advance(src,end,emit);
    position=end;previous=src;
  }
  if(position!==frames)throw Error('Cover the entire mix before combining takes.');
  return {rate,frames,base,events};
}
