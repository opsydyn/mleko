// Same-origin requests only. The private token never enters a URL or a take.
export function vault(token){
  async function request(path,data){
    const response=await fetch(path,{method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:data?JSON.stringify(data):undefined});
    const result=await response.json();
    if(!response.ok)throw Error(result?.error??'Reconnect with the private Session link.');
    return result;
  }
  const route=id=>'/takes/'+encodeURIComponent(id);
  return {
    list:pairId=>request('/takes?pair='+encodeURIComponent(pairId)),
    async begin(pairId,header){return (await request('/takes/begin',{pairId,header})).id},
    append:(id,index,events)=>request(route(id)+'/append',{index,events}),
    finish:(id,frames,recipe)=>request(route(id)+'/finish',{frames,recipe}),
    remove:id=>request(route(id)+'/remove',{}),
    async load(id){
      const page=n=>request(route(id)+'?from='+n);
      const {next,events,...row}=await page(0);
      let cursor=next;
      while(cursor<row.blocks){
        const more=await page(cursor);
        if(more.next<=cursor||more.blocks!==row.blocks)throw Error('Take changed during recovery. Reload it.');
        events.push(...more.events);cursor=more.next;
      }
      if(events.length!==row.count)throw Error('Incomplete take data.');
      return {...row,events};
    }
  };
}
