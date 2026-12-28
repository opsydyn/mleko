// Direct writes are transactional until close(). The download path spools
// privately, using immutable browser chunks only when OPFS is unavailable.
export async function openCinemaOutput(direct,env=globalThis){
  const name='Conductor-Cinema.mkv';
  let file,dir,key,writer,bytes=0,closed=false;
  const parts=[];
  async function remove(){
    if(dir&&key)await dir.removeEntry(key).catch(()=>{});
  }
  try{
    if(direct){
      file=await env.showSaveFilePicker({suggestedName:name,
        types:[{description:'Matroska video',accept:{'video/x-matroska':['.mkv']}}]});
    }else if(env.navigator?.storage?.getDirectory){
      try{
        const root=await env.navigator.storage.getDirectory();
        dir=await root.getDirectoryHandle('mleko-cinema',{create:true});
        key='movie-'+env.crypto.randomUUID();
        file=await dir.getFileHandle(key,{create:true});
      }catch(error){
        if(!['SecurityError','NotSupportedError','NotAllowedError'].includes(error.name))throw error;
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
      if(writer)await writer.write(data);else parts.push(new Blob([data]));
      bytes+=data.byteLength;
    },
    patch:writer?async(position,data)=>{
      if(closed)throw Error('Movie output closed.');
      if(!Number.isSafeInteger(position)||position<0||position+data.byteLength>bytes)throw Error('Invalid movie seek.');
      await writer.write({type:'write',position,data});
      await writer.seek(bytes);
    }:undefined,
    async finish(){
      if(closed)throw Error('Movie output closed.');
      if(writer)await writer.close();
      closed=true;
      const blob=writer?await file.getFile():new Blob(parts,{type:'video/x-matroska'});
      if(blob.size!==bytes)throw Error('Incomplete movie export.');
      return {name,bytes,blob:direct?null:blob.slice(0,bytes,'video/x-matroska'),remove};
    },
    async abort(){
      if(!closed&&writer)await writer.abort().catch(()=>{});
      closed=true;parts.length=0;
      await remove();
    }
  };
}
