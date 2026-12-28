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

  // Harmony is the exact Float32 remainder of the source and the first
  // three estimates. The transport projects that remainder directly after
  // stretching. Metering and export only need bounded slices before it.
  function finish(buffer,parts,mono){
    const n=buffer.length, channels=mono?1:2;
    const copied=[];
    function readResidual(lane,base,out){
      const count=Math.min(out.length,n-base);
      if((lane!==0 && lane!==1) || !Number.isSafeInteger(base) || base<0 || count<0)
        throw RangeError('Invalid residual window');
      if(mono)lane=0;
      const key=lane?'right':'left';
      const src=buffer.getChannelData(lane);
      const a=parts[0][key],b=parts[1][key],c=parts[2][key];
      for(let i=0,j=base;i<count;i++,j++)out[i]=src[j]-a[j]-b[j]-c[j];
      return out;
    }
    // Preserve direct typed-array access for callers such as the offline
    // analysis tools. No playback, metering or WAV path calls these getters.
    const whole=lane=>copied[lane]??=readResidual(lane,0,new Float32Array(n));
    const harmony={get left(){return whole(0);},get right(){return whole(mono?0:1);}};
    Object.defineProperties(harmony,{length:{value:n},readResidual:{value:readResidual}});
    parts.push(harmony);
    return {parts,get pcmBytes(){
      return 3*channels*n*4+(copied[0]?.byteLength??0)+(copied[1]?.byteLength??0);
    }};
  }

  return async function split(buffer,progress=()=>true){
    if(buffer?.sampleRate!==48000 || !(buffer.numberOfChannels>=1) ||
       !Number.isSafeInteger(buffer.length) || buffer.length<1)
      throw RangeError('Carbon splitting requires 48 kHz PCM');
    if(progress(0)===false)return;
    const n=buffer.length,mono=buffer.numberOfChannels===1;
    const task={};
    const parts=Array.from({length:3},()=>{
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
        const until=performance.now()+10;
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
              const key=lane?'right':'left';
              for(let role=0;role<3;role++){
                const at=slot+8192*role+4096*lane;
                parts[role][key].set(ola.view.subarray(at,at+stop-base),base);
              }
            }
          }
          tick++;
        }while(tick<limit && performance.now()<until);
        if(tick<limit)await new Promise(resolve=>setTimeout(resolve,0));
        if(progress(tick/limit)===false)return;
      }
      return finish(buffer,parts,mono);
    }finally{
      if(owner===task)owner=undefined;
    }
  };
}
