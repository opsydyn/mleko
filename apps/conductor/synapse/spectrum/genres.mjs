import {genres} from '../context/kernel.mjs';

const labels=genres.filter(key=>key!=='other');
const channels=['level','bass','mid','treble','side','peak'];
const capacity=2400,outputs=20;
const cache=new WeakMap();

function workspace(w){
  if(!w?.mleko_spectrum_genres)throw Error('Rebuild the Spectrum engine.');
  if(!cache.has(w)){
    const input=w.blood_alloc(8*(capacity*channels.length+outputs),16)>>>0;
    if(!input)throw Error('Unable to allocate Spectrum analysis.');
    cache.set(w,{input,output:input+8*capacity*channels.length});
  }
  return cache.get(w);
}

// Only dry-mix feature hops are copied into this module. A long passage
// uses equal-sized consecutive subwindows so a short tail never gets the
// same vote as a full window. Missing or silent spans retain zero support.
export function analyseGenres(w,song,prepared,track){
  const {rate,frames}=song,f=prepared.features;
  const {count,hop}=f,hz=rate/hop;
  if(!Number.isSafeInteger(frames)||frames<1||!Number.isInteger(rate)||rate<8000||rate>384000||
    hop!==Math.round(rate/200)||count!==Math.ceil(frames/hop)||channels.some(k=>f[k]?.length!==count))
    throw Error('Check the Spectrum analysis clock.');
  const {input,output}=workspace(w);
  const data=new Float64Array(w.memory.buffer,input,capacity*channels.length);
  const result=new Float64Array(w.memory.buffer,output,outputs);
  const percent=value=>Math.round(value*100)+'%';
  return track.map(({at,duration})=>{
    const start=Math.round(at*rate),end=Math.round((at+duration)*rate);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>frames)
      throw Error('Invalid Spectrum passage.');
    // Never import a hop straddling a neighbouring passage.
    const a=Math.ceil(start/hop),b=end===frames?count:Math.floor(end/hop);
    const span=b-a,parts=Math.ceil(span/capacity),mean=new Float64Array(outputs);
    for(let block=0;block<parts;block++){
      const first=a+Math.floor(span*block/parts),last=a+Math.floor(span*(block+1)/parts);
      let k=0;
      for(let i=first;i<last;i++)for(const name of channels)data[k++]=f[name][i];
      if(w.mleko_spectrum_genres(input,k,hz,output,outputs)!==outputs)
        throw Error('Check the dry Spectrum features.');
      for(let j=0;j<outputs;j++)mean[j]+=result[j]*(last-first)/span;
    }
    const scores=Object.fromEntries(labels.map((label,k)=>[label,Math.round(mean[k])]));
    const [bpm,pulse,bass,air,side]=mean.subarray(labels.length);
    const cues=[];
    if(bass+air>0){
      cues.push(parts===1&&pulse>.18&&bpm?Math.round(bpm)+' BPM pulse':'Pulse '+percent(pulse));
      cues.push('Bass '+percent(bass),'Treble '+percent(air),'Side '+percent(side));
    }
    return {scores,cues};
  });
}
