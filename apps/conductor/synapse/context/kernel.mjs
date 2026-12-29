// Ordering follows context_label in synapse.blood. Selector modes may
// appear in a policy, never as a label in the listening history.
export const genres=Object.freeze(['trance','techno','metal','house','ambient','acoustic','jazz',
  'rock','pop','classical','hiphop','drumandbass','electronic','other']);
export const sections=Object.freeze(['intro','buildup','drop','breakdown','verse','chorus','bridge','outro','cue']);
const genreModes=['audio','manual',...genres],sectionModes=['audio','manual',...sections];
const percent=n=>Number.isInteger(n)&&n>=0&&n<=100;

export function decodeContext(words){
  const genre=genreModes[words[78]],section=sectionModes[words[79]],certainty=words[80];
  if(!genre||!section||!percent(certainty)||certainty<50)throw Error('Invalid Context policy.');
  return {genre,section,certainty};
}

// Validate before WASM integer conversion can truncate fractions or
// wrap scores into the accepted range.
function pack(buffer,offset,item){
  const {genre,section,genreScore,sectionScore}=item??{};
  const g=genreModes.indexOf(genre),s=sectionModes.indexOf(section);
  if(g<2||s<2||!percent(genreScore)||!percent(sectionScore))return false;
  buffer.set([g,s,genreScore,sectionScore],offset);
  return true;
}

export async function contextKernel(bytes){
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  if(!w.mleko_context_eligible)throw Error('Rebuild the Context engine.');
  const ptr=w.blood_alloc(11*4,16)>>>0;
  return {
    eligible(rules,tag,target){
      const {genre,section,certainty}=rules??{};
      const g=genreModes.indexOf(genre),s=sectionModes.indexOf(section);
      if(g<0||s<0||!percent(certainty)||certainty<50)throw Error('Invalid Context policy.');
      const words=new Uint32Array(w.memory.buffer,ptr,11);
      words.set([g,s,certainty]);
      if(!pack(words,3,tag)||!pack(words,7,target))return false;
      return w.mleko_context_eligible(ptr,3,ptr+12,4,ptr+28,4)===1;
    }
  };
}
