// Direct writes are transactional until close(). The download path spools
// privately, using immutable browser chunks only when OPFS is unavailable.
export async function openCinemaOutput(direct,env=globalThis,includeScore=true){
  if(typeof includeScore!=='boolean')throw Error('Choose a movie export format.');
  const name=includeScore?'Conductor-Cinema.mkv':'Conductor-Cinema-Audience.mkv';
  let file,dir,key,writer,release,bytes=0,closed=false;
  const parts=[];
  async function remove(){
    try{if(dir&&key)await dir.removeEntry(key).catch(()=>{});}
    finally{release?.();release=null;}
  }
  async function abort(){
    const active=!closed;
    closed=true;parts.length=0;
    if(active&&writer)await writer.abort().catch(()=>{});
    await remove();
  }
  // Release the private spool before reporting a quota error. PCM
  // checkpoints share this browser storage and may still be arriving.
  async function writeFailed(error){
    if(!direct&&error.name==='QuotaExceededError')await abort();
    throw error;
  }
  try{
    if(direct){
      file=await env.showSaveFilePicker({suggestedName:name,
        types:[{description:'Matroska video',accept:{'video/x-matroska':['.mkv']}}]});
    }else if(env.navigator?.storage?.getDirectory){
      try{
        const root=await env.navigator.storage.getDirectory();
        dir=await root.getDirectoryHandle('mleko-cinema',{create:true});
        const id=env.crypto.randomUUID();
        const locks=env.navigator.locks;
        if(locks?.request){
          // Acquire before publishing the entry and keep the lock through
          // every in-flight download. A crashed tab drops its lease.
          const entry='cache-v1-'+id;
          const hold=new Promise(resolve=>{release=resolve;});
          await new Promise((ok,fail)=>{
            locks.request('mleko-cinema/'+entry,{mode:'exclusive',ifAvailable:true},lock=>{
              if(!lock){fail(Error('Movie storage is in use.'));return;}
              ok();
              return hold;
            }).catch(fail);
          });
          key=entry;
        }else key='movie-'+id;
        file=await dir.getFileHandle(key,{create:true});
      }catch(error){
        if(!['SecurityError','NotSupportedError','NotAllowedError'].includes(error.name))throw error;
        await remove();
      }
    }
    if(file?.createWritable)writer=await file.createWritable();
    else if(direct)throw Error('This browser cannot write directly to disk. Use Movie.');
    else if(file)await remove();
  }catch(e){await remove();throw e;}
  return {
    mode:direct?'disk':writer?'opfs':'blob',
    async write(data){
      if(closed)throw Error('Movie output closed.');
      if(writer)await writer.write(data).catch(writeFailed);else parts.push(new Blob([data]));
      bytes+=data.byteLength;
    },
    patch:writer?async(position,data)=>{
      if(closed)throw Error('Movie output closed.');
      if(!Number.isSafeInteger(position)||position<0||position+data.byteLength>bytes)throw Error('Invalid movie seek.');
      await writer.write({type:'write',position,data}).catch(writeFailed);
      await writer.seek(bytes).catch(writeFailed);
    }:undefined,
    async finish(){
      if(closed)throw Error('Movie output closed.');
      if(writer)await writer.close().catch(writeFailed);
      closed=true;
      const blob=writer?await file.getFile().catch(writeFailed):new Blob(parts,{type:'video/x-matroska'});
      if(blob.size!==bytes)throw Error('Incomplete movie export.');
      return {name,bytes,blob:direct?null:blob.slice(0,bytes,'video/x-matroska'),remove};
    },
    abort
  };
}

// Explicit user action only. Older players and browsers without Web Locks
// have no lease protocol, so their unrecognised movies are never candidates.
export async function cleanCinemaCache(env=globalThis){
  const {storage,locks}=env.navigator??{};
  if(!storage?.getDirectory||!locks?.request)
    throw Error('Clearing temporary movies requires private storage and Web Locks.');
  const root=await storage.getDirectory();
  let dir,bytes=0;
  try{dir=await root.getDirectoryHandle('mleko-cinema');}
  catch(e){if(e.name==='NotFoundError')return 0;throw e;}
  for await(const [name,file] of dir.entries()){
    if(file.kind!=='file'||!/^cache-v1-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(name))continue;
    await locks.request('mleko-cinema/'+name,{mode:'exclusive',ifAvailable:true},async lock=>{
      if(!lock)return;
      try{
        const {size}=await file.getFile();
        await dir.removeEntry(name);
        bytes+=size;
      }catch(e){if(e.name!=='NotFoundError')throw e;}
    });
  }
  return bytes;
}
