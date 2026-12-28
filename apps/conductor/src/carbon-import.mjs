// Decoders cannot abort a decodeAudioData call. Serialize work on each deck,
// including stem preparation, and retain only the most recent waiting request.
// A and B remain independent. An old request cannot publish its result or
// clear the newer request's busy lamp.
export function createCarbonImports(decks,busy,change){
  const jobs=decks.map(()=>({version:0,active:false,pending:null,completed:0,superseded:0}));
  let disposed=false;
  function queue(i,run,kind="load"){
    if(disposed)return Promise.resolve(false);
    const job=jobs[i];
    if(busy[i])job.superseded++;
    const version=++job.version;
    job.kind=kind;
    job.pending?.resolve(false);
    const result=new Promise((resolve,reject)=>{job.pending={run,version,resolve,reject};});
    if(!busy[i]){
      busy[i]=true;
      change();
      // Multiple replacements in the same drop event need only one read.
      queueMicrotask(()=>drain(i,job));
    }
    return result;
  }
  async function drain(i,job){
    try{
      while(job.pending){
        const task=job.pending;
        job.pending=null;
        job.active=true;
        const current=()=>!disposed && job.version===task.version;
        try{
          const result=await task.run(current);
          const accepted=current() && !!result;
          if(accepted)job.completed++;
          task.resolve(accepted?result:false);
        }catch(error){
          if(current())task.reject(error);
          else task.resolve(false);
        }finally{
          job.active=false;
        }
      }
    }finally{
      job.kind=undefined;
      busy[i]=false;
      if(!disposed)change();
    }
  }
  function dispose(){
    disposed=true;
    for(const job of jobs){
      job.pending?.resolve(false);
      job.pending=null;
    }
  }
  // Byte lengths of the retained recording, separated PCM, level envelopes
  // and waveform peaks. Browser internals, DSP workspace and transient
  // decode/split allocations are deliberately outside this accounting.
  function memory(audition){
    const totals={sourceBytes:0,stemBytes:0,envelopeBytes:0,waveformBytes:0,totalBytes:0};
    const tracks=decks.map((d,i)=>{
      if(!d)return null;
      const split=d.split??audition?.[i];
      const bytes={
        sourceBytes:d.buffer.pcmBytes??d.buffer.length*d.buffer.numberOfChannels*4,
        stemBytes:(split?.pcmBytes??0)+(split?.indexBytes??0),
        envelopeBytes:split?.levels.byteLength??0,
        waveformBytes:d.bars.byteLength
      };
      for(const [key,value] of Object.entries(bytes)){
        totals[key]+=value;
        totals.totalBytes+=value;
      }
      return bytes;
    });
    return {...totals,decks:tracks};
  }
  return {queue,dispose,memory,kind:i=>jobs[i].kind,
    get stats(){return jobs.map(({active,pending,completed,superseded})=>({
      active,queued:!!pending,completed,superseded
    }));}};
}
