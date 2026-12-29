// Validate before WebAssembly can coerce floats or wrap overlarge values
// to uint32. The native verdict rechecks the policy and fixed stopping rule.
const uint=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;

export async function blindKernel(bytes){
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  if(!w.mleko_blindfold_route||!w.mleko_blindfold_verdict||!w.mleko_blindfold_target||
     !w.mleko_blindfold_trim)throw Error('Rebuild the Blindfold engine.');
  const result=w.blood_alloc(8,16)>>>0;
  const block=32768,scratch=w.blood_alloc(block*4,16)>>>0;
  return {
    target(a,peakA,b,peakB){
      if(![a,peakA,b,peakB].every(Number.isFinite))throw Error('Check both loudness readings.');
      return w.mleko_blindfold_target(a,peakA,b,peakB);
    },
    trim(samples,db){
      if(!(samples instanceof Float32Array)||!Number.isFinite(db))throw Error('Invalid monitor samples or gain.');
      const buffer=new Float32Array(w.memory.buffer,scratch,block);
      for(let offset=0;offset<samples.length;offset+=block){
        const view=samples.subarray(offset,offset+block);
        buffer.set(view);
        if(w.mleko_blindfold_trim(scratch,view.length,db))throw Error('Unsafe monitor gain.');
        view.set(buffer.subarray(0,view.length));
      }
    },
    route(entropy){
      if(!uint(entropy))throw Error('Supply one random uint32 per trial.');
      const bits=w.mleko_blindfold_route(entropy);
      return {a:bits&1,b:(bits>>1)&1,x:(bits>>2)&1};
    },
    verdict(policy,correct,completed){
      const {trials,confidence}=policy??{};
      if(![trials,correct,completed,confidence].every(uint))throw Error('Check Blindfold counts and confidence.');
      const status=w.mleko_blindfold_verdict(trials,correct,completed,confidence,result,1);
      if(status!==0&&status!==1)throw Error('Complete the exact trial count under the active Blindfold policy.');
      const probability=new Float64Array(w.memory.buffer,result,1)[0];
      return {probability,significant:status===1};
    }
  };
}
