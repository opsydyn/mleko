// ABI order is the same as the five weight slots in mleko_judgement_compile.
const criteria=['spectrum','dynamics','stereo','loudness','transitions'];

export async function judgeKernel(bytes){
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const n=criteria.length,weights=w.blood_alloc(4*n,16)>>>0,measured=w.blood_alloc(8*n,16)>>>0;
  if(typeof w.mleko_judgement_score!=='function')throw Error('Rebuild the Judgement engine.');
  const mix=new Uint32Array(w.memory.buffer,weights,n),values=new Float64Array(w.memory.buffer,measured,n);
  return (policy,losses)=>{
    for(let i=0;i<n;i++){
      const key=criteria[i],weight=policy?.[key],loss=losses?.[key];
      // Reject coercions before assigning to typed memory. The native
      // kernel independently verifies the ranges and budget.
      if(!Number.isInteger(weight)||weight<0||weight>100)throw Error('Invalid '+key+' weight.');
      if(!Number.isFinite(loss)||loss<0||loss>1)throw Error('Invalid '+key+' loss.');
      mix[i]=weight;
      values[i]=loss;
    }
    const score=w.mleko_judgement_score(weights,n,measured,n);
    if(score>10000)throw Error('Judgement weights must total 100.');
    return score/100;
  };
}
