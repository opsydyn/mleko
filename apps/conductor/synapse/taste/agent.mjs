import {ranges} from '../precision/curves.mjs';
import {describe} from './profile.mjs';

// One optional local Session alternative. Leave flat controls, original
// automation times and the starting values intact. Use a fraction of the
// distance to a boundary, stopping at neutral before crossing polarity.
export function refinement(take,weights,correction){
  const limits=ranges(correction);
  const changes={};
  let hz=take.base.hz;
  const events=take.events.map(event=>{
    const {key,value}=event;
    if(key==='hz')hz=value;
    let axis,neutral,sign=1;
    if(key==='gain'&&(hz<=500||hz>=2000)){
      axis='tone';neutral=0;sign=hz<=500?-1:1;
    }else if(key==='spread'){
      axis='width';neutral=100;
    }else if(key==='ratio'){
      axis='dynamics';neutral=1;sign=-1;
    }else return {...event};
    const w=weights[axis]*sign;
    if(!Number.isFinite(w)||Math.abs(w)>20)throw Error('Check Taste influence limits.');
    if(!w||value===neutral)return {...event};
    const target=(value-neutral)*w<0?neutral:limits[key][w>0?1:0];
    // Round toward the starting point. A tiny correction cannot exceed
    // the authorised fraction just because Session uses hundredths.
    const steps=Math.floor(Math.abs(target-value)*Math.abs(w)+1e-9);
    if(!steps)return {...event};
    changes[axis]=weights[axis];
    return {...event,value:(Math.round(value*100)+Math.sign(w)*steps)/100};
  });
  if(!Object.keys(changes).length)return null;
  return {name:'Taste',take:{...take,base:{...take.base},events},
    reason:describe(changes,1)+' · try small changes to existing moves. Timing and the original take stay intact.'};
}
