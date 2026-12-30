import {genres,sections} from '../context/kernel.mjs';

// The acoustic masks follow the native Context identifiers starting at 2.
// 'other' and 'cue' remain available for explicit listener or score labels.
const domains=['genre','section'];
const labels=[genres.slice(0,-1),sections.slice(0,-1)];
const reasons=[null,'weak','ambiguous','excluded'];
const validMargin=n=>Number.isInteger(n)&&n>=0&&n<=40;

export function decodeSpectrum(words){
  const margin=words[86];
  if(!validMargin(margin))throw Error('Invalid Spectrum margin.');
  const [genres,sections]=labels.map((names,i)=>{
    const mask=words[84+i];
    if(!Number.isInteger(mask)||mask<=0||mask>=2**names.length)throw Error('Invalid Spectrum label mask.');
    return names.filter((_,bit)=>mask&(1<<bit));
  });
  return {genres,sections,margin};
}

export function selectSpectrum(w,policy){
  if(!w?.mleko_spectrum_select)throw Error('Rebuild the Spectrum engine.');
  const {genres,sections,margin}=policy??{};
  if(!validMargin(margin))throw Error('Invalid Spectrum margin.');
  const masks=[genres,sections].map((list,i)=>{
    const names=labels[i];
    if(!Array.isArray(list)||!list.length||list.length>names.length)throw Error('Invalid Spectrum label list.');
    let mask=0;
    for(const name of list){
      const bit=names.indexOf(name);
      if(bit<0||(mask&(1<<bit)))throw Error('Unknown or duplicate Spectrum label.');
      mask|=1<<bit;
    }
    return mask;
  });
  // One fixed workspace per scan. Rebind after other kernels grow memory.
  const count=Math.max(...labels.map(names=>names.length));
  const ptr=w.blood_alloc(4*(count+5),16)>>>0;
  if(!ptr)throw Error('Cannot allocate the Spectrum selector.');
  return (key,scores)=>{
    const domain=domains.indexOf(key),names=labels[domain];
    if(!names||!scores||typeof scores!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(scores)))
      throw Error('Check the Spectrum domain and score map.');
    const input=new Uint32Array(w.memory.buffer,ptr,names.length);
    input.fill(0);
    for(const label of Reflect.ownKeys(scores)){
      const i=names.indexOf(label),value=scores[label];
      if(i<0||!Number.isInteger(value)||value<0||value>99)throw Error('Invalid Spectrum acoustic score.');
      input[i]=value;
    }
    const output=ptr+count*4;
    if(w.mleko_spectrum_select(domain,masks[domain],margin,ptr,input.length,output,5))
      throw Error('Invalid Spectrum decision.');
    const [first,score,next,second,code]=new Uint32Array(w.memory.buffer,output,5);
    return {label:names[first-1]??null,score,runner:names[next-1]??null,second,reason:reasons[code]};
  };
}
