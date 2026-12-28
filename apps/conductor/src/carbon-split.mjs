// File-length PCM stays in the host. The native analysis window and
// overlap-add history are constant sized, including for long recordings.
export function createCarbonSplit(wasm,reserve,refreshViews){
  let src,work,ola,owner;
  function attach(task){
    if(!src){
      src=reserve(Float32Array,8192);
      work=reserve(Float64Array,132097);
      ola=reserve(Float32Array,24576);
    }
    refreshViews();
    if(owner===task)return;
    // Concurrent imports share one workspace. Only swap on a task switch.
    if(owner){
      owner.work??=new Float64Array(work.size);
      owner.ola??=new Float32Array(ola.size);
      owner.work.set(work.view);
      owner.ola.set(ola.view);
    }
    if(task.work){
      work.view.set(task.work);
      ola.view.set(task.ola);
    }
    owner=task;
  }

  return async function split(buffer,progress=()=>true){
    if(buffer?.sampleRate!==48000 || !(buffer.numberOfChannels>=1) ||
       !Number.isSafeInteger(buffer.length) || buffer.length<1)
      throw RangeError('Carbon splitting requires 48 kHz PCM');
    if(progress(0)===false)return;
    const n=buffer.length,mono=buffer.numberOfChannels===1;
    const task={};
    const parts=Array.from({length:4},()=>{
      const left=new Float32Array(n);
      return {left,right:mono?left:new Float32Array(n)};
    });

    // Centre frame starts 5 hops before the input. Three previous
    // synthesis windows are required for full overlap at sample zero.
    const hop=1024,limit=13+Math.ceil(n/hop);
    let tick=0;
    try{
      while(tick<limit){
        attach(task);
        const left=buffer.getChannelData(0),right=mono?left:buffer.getChannelData(1);
        const until=performance.now()+42;
        do{
          const first=(tick-8)*hop;
          const lo=Math.max(0,first),hi=Math.min(n,first+4096);
          if(first<0 || hi-first<4096)src.view.fill(0);
          if(hi>lo){
            src.view.set(left.subarray(lo,hi),lo-first);
            src.view.set(right.subarray(lo,hi),4096+lo-first);
          }
          if(!wasm.mleko_carbon_split(src.ptr,src.size,tick,work.ptr,work.size,ola.ptr,ola.size))
            throw Error('Invalid Carbon separation input');
          if(tick>=13){
            const base=(tick-13)*hop,stop=Math.min(n,base+hop);
            const slot=(tick%4)*hop;
            for(let lane=0;lane<(mono?1:2);lane++){
              const key=lane?'right':'left',source=lane?right:left;
              for(let role=0;role<3;role++){
                const at=slot+8192*role+4096*lane;
                parts[role][key].set(ola.view.subarray(at,at+stop-base),base);
              }
              const a=parts[0][key],b=parts[1][key],c=parts[2][key],out=parts[3][key];
              for(let i=base;i<stop;i++)out[i]=source[i]-a[i]-b[i]-c[i];
            }
          }
          tick++;
        }while(tick<limit && performance.now()<until);
        if(progress(tick/limit)===false)return;
        if(tick<limit)await new Promise(resolve=>setTimeout(resolve,0));
      }
      return {parts};
    }finally{
      if(owner===task)owner=undefined;
    }
  };
}
