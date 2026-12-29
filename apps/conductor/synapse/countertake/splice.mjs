import {parameters} from '../precision/curves.mjs';
import {advance,indexSources} from '../comp/splice.mjs';

// Give every control its own clock. Unrelated moves on another control
// must never introduce extra interpolation points into this one.
function transition(key,src,from,start,end,fade){
  const length=Math.min(end-start-1,Math.round(fade*src.rate/1000));
  const steps=Math.min(length,Math.max(16,Math.ceil(length*1000/src.rate)));
  const tick=i=>steps?start+Math.round(i*length/steps):start;
  let i=1,next=tick(i);
  return {
    until:start+length,changed:false,
    sample(frame,live,emit){
      let value=src.held[key];
      if(frame<this.until){
        if(frame!==next&&!this.changed)return next;
        const t=(frame-start)/length,w=t*t*(3-2*t);
        value=key==='hz'?from*(value/from)**w:from+w*(value-from);
        value=Math.round(100*value)/100;
        if(frame===next)next=tick(++i);
        this.changed=false;
      }else next=end;
      // Native moves at the exact endpoint have already been emitted in
      // order. Restore the inherited latch only if still necessary.
      if(value!==live[key])emit(frame,key,value);
      return next;
    }
  };
}

export function splice(sources,segments){
  if(!Array.isArray(sources)||!sources.length||!Array.isArray(segments)||!segments.length)
    throw Error('Choose takes and passages first.');
  const {rate,frames}=sources[0].take;
  if(!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isInteger(frames)||frames<1||frames>rate*3600)
    throw Error('Invalid mix clock.');
  const pool=indexSources(sources,rate,frames),base={},live={},events=[];
  let previous={},position=0;
  function emit(frame,key,value){
    if(events.length>=1000000)throw Error('Countertake exceeds one million moves. Try shorter transitions.');
    events.push({frame,key,value});
    live[key]=value;
  }
  for(const {start,end,lanes} of segments){
    if(start!==position||!Number.isInteger(end)||end<=start||end>frames)
      throw Error('Passages must be contiguous and in mix order.');
    if(!lanes||Object.keys(lanes).length!==parameters.length||!parameters.every(k=>Object.hasOwn(lanes,k)))
      throw Error('Choose a take for each of the five controls.');
    const selected={},ramps={},joins=[],active=new Set();
    for(const key of parameters){
      const {source,fade}=lanes[key];
      const src=pool.get(source);
      if(!src||src.end<end)throw Error('Choose a take covering this passage for '+key+'.');
      if(!Number.isInteger(fade)||fade<0||fade>250)throw Error('Set the transition to 0–250 whole milliseconds.');
      selected[key]=src;
      active.add(src);
      if(!previous[key])base[key]=live[key]=src.held[key];
      else if(previous[key]!==src){
        ramps[key]=transition(key,src,live[key],start,end,fade);
        joins.push(ramps[key]);
      }
    }

    // Skip to the passage in each active take while retaining all settings.
    // Walk each source once, so same-frame ties keep their original order
    // even when several interleaved lanes share a source.
    for(const src of active)advance(src,start);
    let frame=start;
    while(frame<end){
      let next=end;
      for(const src of active){
        const moves=src.events;
        while(src.at<moves.length&&moves[src.at].frame===frame){
          const {key,value}=moves[src.at++];
          src.held[key]=value;
          if(selected[key]!==src)continue;
          const ramp=ramps[key];
          if(ramp&&frame<ramp.until)ramp.changed=true;
          else emit(frame,key,value);
        }
        if(src.at<moves.length)next=Math.min(next,moves[src.at].frame);
      }
      for(const join of joins){
        if(frame<=join.until)next=Math.min(next,join.sample(frame,live,emit));
      }
      frame=next;
    }
    previous=selected;position=end;
  }
  if(position!==frames)throw Error('Cover the entire mix before combining takes.');
  return {rate,frames,base,events};
}
