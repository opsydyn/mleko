// A file-backed source for the synchronous Blood window readers. The normal
// path stages pages asynchronously. Only unpredicted jumps need a cold read.
export async function openCarbonPages(file,options={}){
  const rate=48000,frames=2*rate,capacity=8;
  if(!file || file.size<44 || (!options.force&&file.size<45*rate*2))return;
  const header=async (at,size)=>new DataView(await file.slice(at,at+size).arrayBuffer());
  const type=(view,at)=>String.fromCharCode(...new Uint8Array(view.buffer,at,4));
  const riff=await header(0,12);
  if(!['RIFF','RF64'].includes(type(riff,0))||type(riff,8)!=='WAVE')return;
  let lanes,stride,bits,encoding,offset,size,longSize;
  for(let at=12,n=0;at+8<=file.size&&n<256;n++){
    const chunk=await header(at,48);
    const kind=type(chunk,0),bytes=chunk.getUint32(4,true);
    at+=8;
    if(kind==='ds64'&&bytes>=28&&chunk.byteLength>=36)
      longSize=Number(chunk.getBigUint64(16,true));
    if(kind==='fmt '){
      if(bytes<16||chunk.byteLength<24||chunk.getUint32(12,true)!==rate)return;
      encoding=chunk.getUint16(8,true);lanes=chunk.getUint16(10,true);
      stride=chunk.getUint16(20,true);bits=chunk.getUint16(22,true);
      if(encoding===65534&&bytes>=40&&chunk.byteLength>=48){
        const tail=[0,0,16,0,128,0,0,170,0,56,155,113];
        if(chunk.getUint16(24,true)<22||chunk.getUint16(26,true)!==bits||
          tail.some((v,i)=>chunk.getUint8(36+i)!==v))return;
        encoding=chunk.getUint32(32,true);
      }
      if(!(lanes===1||lanes===2)||stride!==lanes*bits/8||
        !(encoding===1&&[16,24,32].includes(bits)||encoding===3&&bits===32))return;
    }
    if(kind==='data'){offset=at;size=bytes===0xffffffff?longSize:bytes;break;}
    at+=bytes+(bytes&1);
  }
  if(!stride||!size||size%stride||offset+size>file.size)return;
  const length=size/stride;
  if(!options.force&&length<45*rate)return;
  // Only ever read a short-lived URL for a slice of this user's own Blob.
  function readLocal(slice){
    const url=URL.createObjectURL(slice);
    try{
      const req=new XMLHttpRequest();
      req.open('GET',url,false);
      req.overrideMimeType('text/plain; charset=x-user-defined');
      req.send();
      if(req.status!==200||req.responseText.length!==slice.size)throw Error('Local audio unavailable');
      const s=req.responseText,out=new Uint8Array(s.length);
      for(let i=0;i<out.length;i++)out[i]=s.charCodeAt(i);
      return out.buffer;
    }finally{URL.revokeObjectURL(url);}
  }
  const readNow=options.readNow??readLocal;
  if(!options.readNow){
    try{
      const probe=new Uint8Array(readNow(new Blob([Uint8Array.of(0,127,128,255)])));
      if(probe.join()!=='0,127,128,255')return;
    }catch{return;}
  }
  const pages=new Map(),reads=new Map();
  let misses=0,fetched=0,pcmBytes=0;
  const slice=id=>file.slice(offset+stride*frames*id,offset+stride*Math.min(length,(id+1)*frames));
  function touch(id){
    const page=pages.get(id);
    if(page){pages.delete(id);pages.set(id,page);}
    return page;
  }
  function save(id,raw){
    if(pages.has(id))return touch(id);
    const data=new DataView(raw),count=raw.byteLength/stride;
    const page=Array.from({length:lanes},()=>new Float32Array(count));
    for(let c=0;c<lanes;c++){
      const buf=page[c];
      for(let i=0,p=c*bits/8;i<count;i++,p+=stride){
        if(encoding===3){
          const sample=data.getFloat32(p,true);
          buf[i]=Number.isFinite(sample)?sample:0;
        }else if(bits===16)buf[i]=data.getInt16(p,true)/32768;
        else if(bits===24)buf[i]=(data.getInt16(p+1,true)*256+data.getUint8(p))/8388608;
        else buf[i]=data.getInt32(p,true)/2147483648;
      }
    }
    pages.set(id,page);pcmBytes+=count*lanes*4;
    if(pages.size>capacity){
      const oldest=pages.keys().next().value;
      pcmBytes-=pages.get(oldest)[0].byteLength*lanes;pages.delete(oldest);
    }
    return page;
  }
  async function prefetch(start,count){
    const stop=Math.min(length,start+count);
    for(let id=Math.floor(Math.max(0,start)/frames);id*frames<stop;id++){
      if(touch(id))continue;
      if(!reads.has(id)){
        const read=slice(id).arrayBuffer().then(raw=>{fetched++;save(id,raw);}).finally(()=>reads.delete(id));
        reads.set(id,read);
      }
      await reads.get(id);
    }
  }
  const planes=Array.from({length:lanes},(_,channel)=>({length,subarray(start=0,end=length){
    const bound=x=>Math.trunc(x<0?Math.max(0,length+x):Math.min(x,length));
    start=bound(start);end=bound(end);
    if(end<=start)return new Float32Array(0);
    let out;
    for(let pos=start;pos<end;){
      const id=Math.floor(pos/frames),to=Math.min(end,(id+1)*frames);
      let page=touch(id);
      if(!page){misses++;page=save(id,readNow(slice(id)));}
      const part=page[channel].subarray(pos-id*frames,to-id*frames);
      if(pos===start&&to===end)return part;
      (out??=new Float32Array(end-start)).set(part,pos-start);
      pos=to;
    }
    return out;
  }}));
  return {length,duration:length/rate,numberOfChannels:lanes,sampleRate:rate,streamed:true,
    getChannelData:channel=>planes[channel],prefetch,get pcmBytes(){return pcmBytes;},
    get cacheInfo(){return {size:pages.size,capacity,frames,misses,fetched,pcmBytes};}};
}
