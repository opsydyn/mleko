// Fingerprint the ordered input files locally. Never send PCM or filenames.
export async function fingerprint(files){
  const id=new Uint8Array(64);
  for(const [i,file] of files.entries())
    id.set(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),32*i);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',id)),v=>v.toString(16).padStart(2,'0')).join('');
}

// Serialize blocks so an interrupted process always leaves a playable prefix.
// A failed write blocks sealing. Keep the in-memory performance exportable.
export async function journal(vault,pairId,take,parent,progress){
  const {rate,frames,base,events}=take;
  const id=await vault.begin(pairId,{rate,frames,base,parent});
  let next=0,block=0,error,queue=Promise.resolve();
  function flush(){
    while(!error&&next<events.length){
      const slice=events.slice(next,next+4096),index=block++;
      next+=slice.length;
      const total=next;
      queue=queue.then(async()=>{
        if(error)return;
        try{
          await vault.append(id,index,slice);
          progress(total);
        }catch(e){error=e;progress(null,e)}
      });
    }
    return queue;
  }
  return {id,flush,async seal(length,recipe){
    await flush();
    if(error)throw error;
    await vault.finish(id,Math.max(length,(events.at(-1)?.frame??-1)+1),recipe);
  }};
}
