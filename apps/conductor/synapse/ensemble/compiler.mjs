export async function compiler(binary){
  const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
  w.__wasm_call_ctors?.();
  const alloc=n=>w.blood_alloc(n,16)>>>0;
  const src=alloc(16384),plan=alloc(106*4),msg=alloc(256);
  const decoder=new TextDecoder();
  return (source,slots)=>{
    if(typeof source!=='string')throw Error('Missing score');
    const bytes=new TextEncoder().encode(source);
    if(bytes.length>16384)throw Error('Score exceeds 16 KiB');
    new Uint8Array(w.memory.buffer,src,bytes.length).set(bytes);
    const rc=w.mleko_ensemble_compile(src,bytes.length,plan,106,msg,256);
    if(rc){
      const error=new Uint8Array(w.memory.buffer,msg,256);
      const line=decoder.decode(bytes.slice(0,rc-1)).split('\n').length;
      throw Error('Line '+line+' · '+decoder.decode(error.subarray(0,error.indexOf(0))));
    }
    const data=new Uint32Array(w.memory.buffer,plan,106),tasks=[];
    for(let i=0;i<data[0];i++){
      const [kind,primary,fallback,a,b,...flags]=data.slice(2+13*i,15+13*i);
      const role=['Draft','Review','Final'][kind];
      const instruction=decoder.decode(bytes.subarray(a,b)).trim();
      const routes=[primary,fallback].filter(Boolean);
      if(!instruction||routes.some(x=>x>slots))throw Error('Check assignment and agent slots on task '+(i+1));
      const deps=tasks.filter((_,j)=>flags[j]).map(t=>t.id);
      if(role==='Review'){
        if(!deps.some(id=>tasks[id-1].role==='Draft'))throw Error('Review must inspect a Draft');
        if(deps.some(id=>tasks[id-1].routes.some(s=>routes.includes(s))))
          throw Error('Review must use a separate agent from its inputs and their fallbacks');
      }
      tasks.push({id:i+1,role,instruction,routes,deps,impact:0});
    }
    const final=tasks.at(-1);
    if(!final.deps.some(id=>tasks[id-1].role==='Review'))throw Error('Final must consume a Review');
    // Count each downstream task once even if multiple paths converge.
    for(const t of tasks){
      const ancestors=new Set(t.deps);
      for(const id of ancestors){
        const parent=tasks[id-1];parent.impact++;
        for(const dep of parent.deps)ancestors.add(dep);
      }
    }
    if(tasks.slice(0,-1).some(t=>!t.impact))throw Error('All work must lead to Final');
    return {tasks,seconds:data[1],budget:tasks.reduce((n,t)=>n+t.routes.length,0)};
  };
}
