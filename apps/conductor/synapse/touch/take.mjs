import {parameters,score,valueAt} from '../precision/curves.mjs';
const round=x=>Math.round(x*100)/100;
export const target=k=>k==='spread'?'width':k;

// Keep both endpoints, then split at the greatest remaining playback error.
export function fit(samples,limit){
  const line=[[0,samples[0]],[100,samples[100]]];
  while(line.length<limit){
    let best=0,error=.005;
    for(let i=1;i<100;i++){
      const diff=Math.abs(samples[i]-valueAt(line,i));
      if(diff>error){best=i;error=diff}
    }
    if(!best)break;
    line.push([best,samples[best]]);line.sort((a,b)=>a[0]-b[0]);
  }
  return line;
}
export function capture(clip,patch,events,frames,rate,limit){
  if(!events.length)return null;
  const direct={},base={};
  for(const k of parameters){
    base[k]=patch[target(k)];
    const prior=clip.direct?.[k]??[[0,base[k]],[100,base[k]]];
    const moves=events.filter(e=>e.key===k);
    if(!moves.length){direct[k]=prior;continue}
    let j=0;
    const samples=Array.from({length:101},(_,i)=>{
      while(j<moves.length&&moves[j].frame<=frames*i/100)j++;
      return j?moves[j-1].value:round(valueAt(prior,i));
    });
    direct[k]=fit(samples,limit);
  }
  return {rate,frames,base,fade:patch.precision.fade,before:score(clip),events:structuredClone(events),original:score({...clip,direct})};
}

// Two local rule agents. Never change the take, score or approval state.
export function proposals(clip,take,advice){
  const keys=new Set(take.events.map(e=>e.key)),result=[];
  function propose(name,reason,transform){
    const copy=structuredClone(clip);
    for(const k of keys){
      const points=copy.direct?.[k];
      if(points)copy.direct[k]=points.map(([t,v],i)=>[t,round(transform(k,v,i,points))]);
    }
    const text=score(copy);
    if(text!==score(clip)&&!result.some(p=>p.text===text))result.push({name,reason,text});
  }
  propose('Motion','Soften interior turns by 25% toward the surrounding line. Endpoints stay fixed.',(k,v,i,p)=>{
    if(!i||i===p.length-1)return v;
    const [a,x]=p[i-1],[b,y]=p[i+1];
    return .75*v+.25*(x+(y-x)*(p[i][0]-a)/(b-a));
  });
  const aim=advice.patch;
  propose('Balance',aim?'Move 15% toward local targets. '+advice.note:'Reduce excursions from the stage target by 15%.',(k,v)=>{
    const goal=aim?.[target(k)]??take.base[k];
    return .85*v+.15*goal;
  });
  return result;
}
