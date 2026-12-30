import {sections} from '../context/kernel.mjs';

const labels=sections.filter(key=>key!=='cue');
const markers=['buildup','drop','breakdown'];
const stride=30,results=10,limit=4096;
const cache=new WeakMap();

function workspace(w,count){
  if(!w?.mleko_spectrum_sections)throw Error('Rebuild the Spectrum engine.');
  let block=cache.get(w);
  if(!block||block.capacity<count){
    const capacity=2**Math.ceil(Math.log2(count));
    const input=w.blood_alloc((stride+results)*capacity*8,16)>>>0;
    if(!input)throw Error('Unable to allocate Spectrum section analysis.');
    block={input,output:input+stride*capacity*8,capacity};
    cache.set(w,block);
  }
  return block;
}

// Refrain returns, section markers and their confidence all come from the
// dry analysis. A beat index must never address a fallback time window.
function aligned(grid,track){
  return grid?.beats?.length===track.length&&grid.windows?.length===track.length&&
    grid.span>0&&grid.confidence>=0&&grid.confidence<=1&&
    grid.windows.every((end,i)=>Math.abs(track[i].at+track[i].duration-end)<.0002);
}

function hints(grid,i){
  const evidence=[0,0,0,0];
  if(!grid)return evidence;
  const start=grid.beats[i],span=grid.span;
  for(const marker of grid.markers??[]){
    const k=markers.indexOf(marker.kind);
    if(k>=0&&marker.beat>=start-span*.25&&marker.beat<start+span*.75)
      evidence[k]=Math.max(evidence[k],Math.min(marker.confidence,grid.confidence));
  }
  for(const {from,at,similarity} of grid.repeats??[])
    if(Math.min(Math.abs(from-start),Math.abs(at-start))<=span*.25)
      evidence[3]=Math.max(evidence[3],Math.min(similarity,grid.confidence));
  return evidence;
}

function explain(reason,value){
  const d=value.toFixed(1);
  switch(reason){
    case 0:return ['No clear section contrast'];
    case 1:return ['Insufficient usable audio'];
    case 2:return ['Quiet opening',d+' LU below upper range'];
    case 3:return ['Closing fade',d+' dB across passage'];
    case 4:return ['Quiet ending',d+' LU from previous'];
    case 5:return ['Rising envelope','+'+d+' dB across passage'];
    case 6:return ['Steady climb','+'+d+' LU over three passages'];
    case 7:return ['Build marker',Math.round(value*100)+'% grid support'];
    case 8:return ['Sudden rise','+'+d+' LU from previous'];
    case 9:return ['Drop marker',Math.round(value*100)+'% grid support'];
    case 10:return ['Sudden fall',d+' LU from previous'];
    case 11:return ['Break marker',Math.round(value*100)+'% grid support'];
    case 12:return ['Loud return',Math.round(value*100)+'% acoustic match'];
    case 13:return ['Quieter return',Math.round(value*100)+'% acoustic match'];
    case 14:return ['Distinct middle','Earlier texture returns'];
    default:throw Error('Invalid Spectrum section evidence.');
  }
}

export function analyseSections(w,track,grid){
  const n=track.length;
  if(!n)return [];
  if(n>limit)throw Error('Too many Spectrum passages.');
  const {input,output}=workspace(w,n);
  const rows=new Float64Array(w.memory.buffer,input,n*stride);
  if(!aligned(grid,track))grid=null;
  for(const [i,row] of track.entries()){
    if(row.bands?.length!==3||row.shape?.length!==16)throw Error('Invalid Spectrum section features.');
    rows.set([row.duration,row.level,row.slope,row.peak,row.crest??0,row.attacks,
      ...row.bands,row.side??0,...row.shape,...hints(grid,i)],i*stride);
  }
  if(w.mleko_spectrum_sections(input,rows.length,output,n*results)!==n)
    throw Error('Check the dry Spectrum section measurements.');
  const values=new Float64Array(w.memory.buffer,output,n*results);
  return track.map((_,i)=>{
    const base=i*results;
    const scores=Object.fromEntries(labels.map((name,j)=>[name,values[base+j]]));
    return {scores,cues:explain(values[base+8],values[base+9])};
  });
}
