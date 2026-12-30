import {ranges} from '../precision/curves.mjs';
import {describe} from './profile.mjs';

// Taste and Context share the same per-control influence cap. Stop at
// neutral before crossing polarity. A low bell has the opposite effect
// on tone from a high one. The middle band is intentionally left alone.
export function nudge(key,value,hz,weights,limits,changes){
  let axis,neutral,sign=1;
  if(key==='gain'&&(hz<=500||hz>=2000)){
    axis='tone';neutral=0;sign=hz<=500?-1:1;
  }else if(key==='spread'){
    axis='width';neutral=100;
  }else if(key==='ratio'){
    axis='dynamics';neutral=1;sign=-1;
  }else return value;
  const w=weights[axis]*sign;
  if(!Number.isFinite(w)||Math.abs(w)>20)throw Error('Check Taste influence limits.');
  if(!w||value===neutral)return value;
  const target=(value-neutral)*w<0?neutral:limits[key][w>0?1:0];
  // Round toward the starting point. A tiny correction cannot exceed
  // the authorised fraction just because Session uses hundredths.
  const steps=Math.floor(Math.abs(target-value)*Math.abs(w)+1e-9);
  if(!steps)return value;
  changes[axis]=weights[axis];
  return (Math.round(value*100)+Math.sign(w)*steps)/100;
}

// One optional local Session alternative. Leave flat controls, original
// automation times and the starting values intact.
export function refinement(take,weights,correction){
  const limits=ranges(correction);
  const changes={};
  let hz=take.base.hz;
  const events=take.events.map(event=>{
    const {key,value}=event;
    if(key==='hz')hz=value;
    return {...event,value:nudge(key,value,hz,weights,limits,changes)};
  });
  if(!Object.keys(changes).length)return null;
  return {name:'Taste',take:{...take,base:{...take.base},events},
    reason:describe(changes,1)+' · try small changes to existing moves. Timing and the original take stay intact.'};
}
