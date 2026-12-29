// Reject fractional or wrapping arguments before WebAssembly coerces them.
const uint=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;

export async function tasteKernel(bytes){
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  if(!w.mleko_taste_qualify||!w.mleko_taste_weight)throw Error('Rebuild the Taste engine.');
  const input=w.blood_alloc(6*4,16)>>>0,output=w.blood_alloc(3*8,16)>>>0;
  function policy(rules){
    const {retain,minimum,confidence,agreement,influence}=rules??{};
    const consent=rules?.consent==='explicit'?1:rules?.consent==='off'?0:undefined;
    const words=[retain,minimum,confidence,agreement,influence,consent];
    if(!words.every(uint))throw Error('Check the Taste policy.');
    new Uint32Array(w.memory.buffer,input,6).set(words);
  }
  return {
    qualify(rules,blind,correct,left,right){
      policy(rules);
      const {trials,confidence}=blind??{};
      if(![trials,confidence,correct,left,right].every(uint)||
         w.mleko_taste_qualify(input,6,trials,confidence,correct,left,right,output,3))
        throw Error('Check the Taste policy and completed listening test.');
      const [direction,identification,preference]=new Float64Array(w.memory.buffer,output,3);
      return {direction,identification,preference};
    },
    weight(rules,negative,positive){
      policy(rules);
      if(!uint(negative)||!uint(positive)||w.mleko_taste_weight(input,6,negative,positive,output,1))
        throw Error('Check the Taste policy and evidence counts.');
      return new Float64Array(w.memory.buffer,output,1)[0];
    }
  };
}
