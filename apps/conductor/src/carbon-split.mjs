// Short recordings retain the three separated planes. Longer files stream
// the same Blood kernel into bounded PCM tiles and a sparse restart index.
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
    if(owner&&!owner.discard){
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

  const hop=1024,tileHops=11,tileFrames=hop*tileHops,capacity=28,ahead=8;
  // The native spectrum ring has eleven slots. A tile starts on a multiple
  // of eleven hops so the floating-point drum rank visits the same bins in
  // the same order as in the original pass. Ten analysis calls repopulate
  // the ring, three additional synthesis calls prime the overlap-add tail.
  // The only remaining cross-tile state is the previous voiced pitch.
  const priorPitch=132096;
  function allocate(n,mono){
    return Array.from({length:3},()=>{
      const left=new Float32Array(n);
      return {left,right:mono?left:new Float32Array(n)};
    });
  }
  function frame(tick,first,n,left,right){
    const lo=Math.max(0,first),hi=Math.min(n,first+4096);
    if(first<0 || hi-first<4096)src.view.fill(0);
    if(hi>lo){
      src.view.set(left.subarray(lo,hi),lo-first);
      src.view.set(right.subarray(lo,hi),4096+lo-first);
    }
    if(!wasm.mleko_carbon_split(src.ptr,src.size,tick,work.ptr,work.size,ola.ptr,ola.size))
      throw Error('Invalid Carbon separation input');
  }
  function save(parts,tick,offset,count,mono){
    const slot=(tick%4)*hop;
    for(let lane=0;lane<(mono?1:2);lane++){
      const key=lane?'right':'left';
      for(let role=0;role<3;role++){
        const at=slot+8192*role+4096*lane;
        parts[role][key].set(ola.view.subarray(at,at+count),offset);
      }
    }
  }

  // Meter before recycling the staging tile. Preserve the 480-frame
  // accumulator across hop boundaries, with float32 rounding on harmony.
  function meter(n){
    const levels=new Float32Array(4*Math.ceil(n/480));
    const sums=new Float64Array(4),env=new Float64Array(4);
    let at=0,used=0;
    function consume(parts,offset,start,size,left,right){
      const [a,b,c]=parts;
      for(let j=0;j<size;j++){
        const i=offset+j;
        const al=a.left[i],ar=a.right[i],bl=b.left[i],br=b.right[i],cl=c.left[i],cr=c.right[i];
        const l=Math.fround(left[j]-al-bl-cl),r=Math.fround(right[j]-ar-br-cr);
        sums[0]+=al*al+ar*ar;
        sums[1]+=bl*bl+br*br;
        sums[2]+=cl*cl+cr*cr;
        sums[3]+=l*l+r*r;
        if(++used===480||start+j+1===n){
          for(let role=0;role<4;role++){
            const rms=Math.sqrt(sums[role]/(2*used));
            const v=Math.min(1,2.3*Math.sqrt(Math.max(0,rms-.0001)));
            levels[at++]=env[role]=Math.max(v,env[role]*(role===1 ? .82 : .92));
            sums[role]=0;
          }
          used=0;
        }
      }
    }
    return {levels,consume};
  }

  function streamed(buffer,mono,cache,index,levels){
    const n=buffer.length,bytes=3*(mono?1:2)*tileFrames*4;
    let hits=0,misses=0,prefetched=0,last=-1,active,continued=0;
    // Keep an inexpensive marker while the final analysis window is still
    // resident. Sequential reads can continue through the existing ring. If
    // the same WASM workspace is borrowed for a new file, drop the marker
    // and rebuild the next page from its index instead of copying a MiB.
    const resident={discard:true};
    // A speculative fill can yield while the worklet continues. If an
    // urgent seek needs the same page, finish its exact cursor synchronously.
    function page(key){
      const cached=cache.get(key);
      if(cached){
        if(key!==last){cache.delete(key);cache.set(key,cached);last=key;}
        hits++;
        return cached;
      }
    }
    function fill(key,deadline=Infinity,first=key){
      const base=key*tileFrames;
      if(active?.key!==key){
        const task=active??{};
        if(cache.size===capacity){
          // After initial analysis, the oldest untouched tile is often
          // the very next one to play. Keep the read-ahead window and
          // preceding overlap intact while recycling another entry.
          for(const victim of cache.keys()){
            if(victim>=first-2&&victim<first+ahead)continue;
            task.parts=cache.get(victim);cache.delete(victim);break;
          }
        }
        task.parts??=allocate(tileFrames,mono);
        const resume=owner===resident&&resident.next===key;
        task.key=key;task.tick=resume?13:0;
        task.advance=resume?resident.tick-13:0;
        if(resume)continued++;
        active=task;
      }
      const job=active;
      const left=buffer.getChannelData(0),right=mono?left:buffer.getChannelData(1);
      const limit=13+Math.min(tileHops,Math.ceil((n-base)/hop));
      attach(job);
      do{
        const tick=job.tick;
        if(tick===10)work.view[priorPitch]=index[key];
        frame(tick+job.advance,base+(tick-8)*hop,n,left,right);
        if(tick>=13){
          const offset=(tick-13)*hop;
          save(job.parts,tick+job.advance,offset,Math.min(hop,n-base-offset),mono);
        }
        job.tick++;
      }while(job.tick<limit&&performance.now()<deadline);
      if(job.tick<limit)return;
      resident.next=key+1;resident.tick=job.tick+job.advance;
      owner=resident;
      active=undefined;
      cache.set(key,job.parts);last=key;
      if(deadline===Infinity)misses++;else prefetched++;
      return job.parts;
    }
    function read(role,lane,base,out){
      const count=Math.min(out.length,n-base);
      if((lane!==0&&lane!==1)||!Number.isSafeInteger(base)||base<0||count<0)
        throw RangeError('Invalid component window');
      if(mono)lane=0;
      const channel=lane?'right':'left';
      for(let i=0;i<count;){
        const pos=base+i,key=Math.floor(pos/tileFrames),offset=pos%tileFrames;
        const size=Math.min(tileFrames-offset,count-i);
        const tile=page(key)??fill(key);
        if(role<3)out.set(tile[role][channel].subarray(offset,offset+size),i);
        else{
          const source=buffer.getChannelData(lane).subarray(pos,pos+size);
          const a=tile[0][channel],b=tile[1][channel],c=tile[2][channel];
          for(let j=0;j<size;j++)out[i+j]=source[j]-a[offset+j]-b[offset+j]-c[offset+j];
        }
        i+=size;
      }
      return out;
    }
    // One forward prefetch request per stream. An earlier seek cannot
    // displace more recent work. Synchronous reads never rely on a timer.
    let target=-1,promise;
    const pause=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));
    async function prepare(){
      try{
        let prepared=-1;
        for(;;){
          const begin=target,end=Math.min(index.length,begin+ahead);
          // Source and stem pages can be evicted independently. Prime the
          // dry signal too, including overlap, even on a stem cache hit.
          if(buffer.prefetch&&prepared!==begin){
            const lo=Math.max(0,begin*tileFrames-8*hop);
            const hi=Math.min(n,end*tileFrames+9*hop);
            await buffer.prefetch(lo,hi-lo);
            prepared=begin;
            if(target!==begin)continue;
          }
          let key=begin;
          while(key<end&&cache.has(key))key++;
          if(key===end)return true;
          await pause();
          if(target!==begin||cache.has(key))continue;
          while(begin===target&&!cache.has(key)&&!fill(key,performance.now()+4,begin))
            await pause();
        }
      }finally{promise=undefined;}
    }
    function warm(time){
      if(!Number.isFinite(time)||time<0||time*48000>=n)return Promise.resolve(false);
      // Include the previous grain even for a seek directly to a boundary.
      target=Math.floor(Math.max(0,time*48000-8*hop)/tileFrames);
      // The deferred callback ensures the finally block cannot run before
      // its own pending promise is assigned.
      return promise??=Promise.resolve().then(prepare);
    }
    const parts=Array.from({length:4},(_,role)=>{
      // File export and the stretch kernel borrow windows. The explicit
      // full-channel getters are for offline inspection only and never pin
      // a materialized plane in this cache.
      const copy=lane=>read(role,lane,0,new Float32Array(n));
      const part={get left(){return copy(0);},get right(){return copy(1);}};
      Object.defineProperties(part,{
        length:{value:n},readResidual:{value:(lane,base,out)=>read(role,lane,base,out)},
        warm:{value:warm}
      });
      return part;
    });
    return {parts,levels,streamed:true,indexBytes:index.byteLength,warm,
      get pcmBytes(){return bytes*(cache.size+Number(!!active));},
      get cacheInfo(){return {hits,misses,prefetched,continued,size:cache.size,capacity,tileFrames};}
    };
  }

  return async function split(buffer,progress=()=>true,options={}){
    if(buffer?.sampleRate!==48000 || !(buffer.numberOfChannels>=1) ||
       !Number.isSafeInteger(buffer.length) || buffer.length<1)
      throw RangeError('Carbon splitting requires 48 kHz PCM');
    if(progress(0)===false)return;
    const n=buffer.length,mono=buffer.numberOfChannels===1;
    const stream=options.stream??(buffer.streamed||n>=45*48000);
    const task={},limit=13+Math.ceil(n/hop);
    const cache=stream?new Map():null,index=stream?new Float64Array(Math.ceil(n/tileFrames)):null;
    const envelope=stream?meter(n):null;
    let tick=0,parts=stream?null:allocate(n,mono);
    try{
      while(tick<limit){
        if(buffer.prefetch){
          const lo=Math.max(0,(tick-13)*hop),hi=Math.min(n,(tick+64)*hop);
          if(hi>lo)await buffer.prefetch(lo,hi-lo);
        }
        attach(task);
        const left=buffer.getChannelData(0),right=mono?left:buffer.getChannelData(1);
        const until=performance.now()+(stream?5:10);
        const stopTick=buffer.prefetch?Math.min(limit,tick+64):limit;
        do{
          if(stream&&tick>=10&&(tick-10)%tileHops===0&&tick-10<index.length*tileHops)
            index[(tick-10)/tileHops]=work.view[priorPitch];
          frame(tick,(tick-8)*hop,n,left,right);
          if(tick>=13){
            const base=(tick-13)*hop,count=Math.min(hop,n-base);
            const offset=stream?base%tileFrames:base;
            if(stream&&!offset){
              const key=base/tileFrames;
              if(key<=capacity)parts=allocate(tileFrames,mono);
              if(key<capacity)cache.set(key,parts);
            }
            save(parts,tick,offset,count,mono);
            if(stream)envelope.consume(parts,offset,base,count,
              left.subarray(base,base+count),right.subarray(base,base+count));
          }
          tick++;
        }while(tick<stopTick&&performance.now()<until);
        if(tick<limit)await new Promise(resolve=>setTimeout(resolve,0));
        if(progress(tick/limit)===false)return;
      }
      return stream?streamed(buffer,mono,cache,index,envelope.levels):finish(buffer,parts,mono);
    }finally{
      if(owner===task)owner=undefined;
    }
  };
}
