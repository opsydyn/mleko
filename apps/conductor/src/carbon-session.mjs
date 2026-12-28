// v1 file layout: magic, version, JSON byte length and CRC32 (20 bytes,
// little endian), UTF-8 JSON, then any original A, B and take bytes.
// CRC32 catches accidental damage. Audio decoding and grid checks belong to
// the player's staging step, before either live deck is replaced.
export function createCarbonSession(check, db, name='mleko.conductor.session'){
  const magic='MLEKOSES', version=1, prefix=20, maxHeader=128*1024;
  const MiB=1024*1024, maxFile=512*MiB, maxTake=256*MiB, maxTotal=1024*MiB;
  const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
  const known=new WeakSet();
  function requireValue(ok,message){if(!ok)throw new Error(message);}
  const valid=(value,lo,hi)=>Number.isFinite(value) && value>=lo && value<=hi;
  const integer=(value,lo,hi)=>Number.isInteger(value) && valid(value,lo,hi);
  const object=x=>x!==null && typeof x==='object' && !Array.isArray(x);
  const safeName=s=>typeof s==='string' && s.trim().length>0 && s.length<=512 &&
    s!=='.' && s!=='..' && !/[\/\\\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s);
  const mediaType=s=>typeof s==='string' && s.length<=128 &&
    /^(?:(?:audio|video)\/[a-z0-9.+_-]+|application\/(?:octet-stream|ogg))?$/.test(s);

  // Project onto the persisted fields explicitly. In particular, a session
  // cannot select output channels, start a deck or execute a monitor action.
  function snapshot(input){
    requireValue(object(input),'Invalid session');
    const {source,decks,volume,manual,reduced,take,previous=.72,phase=null,handoff=null}=input;
    requireValue(typeof source==='string' && source.length<=16385,'Invalid session score');
    const plan=check(source);
    requireValue(plan.ok && plan.kind==='carbon',plan.message || 'Expected a Carbon score');
    requireValue(valid(volume,0,1) && valid(previous,0,1) && (manual===-1 || valid(manual,0,1)) &&
      typeof reduced==='boolean','Invalid session mixer settings');
    requireValue(phase===null || phase==='strike','Invalid manual clock');
    let pair=null;
    if(handoff!==null){
      requireValue(object(handoff),'Invalid session handoff');
      const {leader,follower,elapsed,landed}=handoff;
      requireValue([leader,follower,elapsed].every(n=>valid(n,0,1e6)) && typeof landed==='boolean','Invalid session handoff');
      pair={leader,follower,elapsed,landed};
    }
    requireValue(Array.isArray(decks) && decks.length===2,'Expected two session decks');
    const tracks=[0,1].map(i=>{
      const d=decks[i];
      requireValue(object(d) && safeName(d.name),'Invalid session deck name');
      const {name,file,time,speed,tune,loop}=d;
      requireValue(valid(time,0,86400) && valid(speed,.7,1.5) && valid(tune,-6,6) &&
        typeof loop==='boolean','Invalid session playhead, speed, tuning or loop');
      return {name,file,time,speed,tune,loop};
    });
    return {source,decks:tracks,volume,manual,reduced,previous,phase,handoff:pair,take};
  }

  // Stream the checksums in bounded slices. A long stereo set never needs
  // another full-sized JS byte buffer or a base64 copy of either recording.
  const table=Uint32Array.from({length:256},(_,v)=>{
    for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);
    return v;
  });
  function crc(bytes,prior=0){
    let v=prior^-1;
    for(let j=0;j<bytes.length;j++)v=table[(v^bytes[j])&255]^(v>>>8);
    return (v^-1)>>>0;
  }
  async function checksum(blob){
    let value=0;
    for(let i=0;i<blob.size;i+=MiB){
      const bytes=new Uint8Array(await blob.slice(i,i+MiB).arrayBuffer());
      value=crc(bytes,value);
    }
    return value;
  }
  async function wavInfo(blob){
    requireValue(blob.size>44 && blob.size<=maxTake,'Invalid session take size');
    const view=new DataView(await blob.slice(0,44).arrayBuffer());
    const u32=i=>view.getUint32(i,true),u16=i=>view.getUint16(i,true);
    const tag=(i,s)=>[...s].every((c,j)=>view.getUint8(i+j)===c.charCodeAt(0));
    const frames=(blob.size-44)/6,sampleRate=u32(24);
    requireValue(tag(0,'RIFF') && u32(4)===blob.size-8 && tag(8,'WAVEfmt ') && u32(16)===16 &&
      u16(20)===1 && u16(22)===2 && integer(sampleRate,8000,192000) && u32(28)===6*sampleRate &&
      u16(32)===6 && u16(34)===24 && tag(36,'data') && u32(40)===blob.size-44 &&
      integer(frames,1,sampleRate*900),'Expected a stereo 24-bit PCM take');
    return {frames,sampleRate,seconds:frames/sampleRate};
  }
  async function pack(input){
    const data=snapshot(input),parts=[];
    let size=0;
    async function attachment(blob,take=false){
      if(blob===null)return null;
      requireValue(blob instanceof Blob && integer(blob.size,1,take?maxTake:maxFile),
        take?'Expected a take up to 256 MiB':'Expected an audio file up to 512 MiB');
      const name=take?null:blob.name??null;
      requireValue(name===null || safeName(name),'Invalid session file name');
      size+=blob.size;
      requireValue(size+prefix<maxTotal,'Session exceeds 1 GiB');
      if(take)await wavInfo(blob);
      parts.push(blob);
      const type=take?'audio/wav':mediaType(blob.type)?blob.type:'';
      return {name,size:blob.size,type,crc:await checksum(blob)};
    }
    for(const d of data.decks)d.file=await attachment(d.file);
    data.take=await attachment(data.take,true);
    const header=encoder.encode(JSON.stringify(data));
    requireValue(header.length<=maxHeader && size+prefix+header.length<=maxTotal,'Session too large');
    const bytes=new Uint8Array(prefix),view=new DataView(bytes.buffer);
    bytes.set(encoder.encode(magic));
    view.setUint32(8,version,true);
    view.setUint32(12,header.length,true);
    view.setUint32(16,crc(header),true);
    const result=new Blob([bytes,header,...parts],{type:'application/x-mleko-session'});
    known.add(result);
    return result;
  }
  async function unpack(blob){
    requireValue(blob instanceof Blob && integer(blob.size,prefix+1,maxTotal),'Invalid session file size');
    const view=new DataView(await blob.slice(0,prefix).arrayBuffer());
    requireValue([...magic].every((c,i)=>view.getUint8(i)===c.charCodeAt(0)),'Choose a .mleko-session file');
    requireValue(view.getUint32(8,true)===version,'Unsupported session version');
    const count=view.getUint32(12,true);
    requireValue(count>0 && count<=maxHeader && count+prefix<=blob.size,'Invalid session header size');
    const bytes=new Uint8Array(await blob.slice(prefix,prefix+count).arrayBuffer());
    requireValue(crc(bytes)===view.getUint32(16,true),'Damaged session header');
    let parsed;
    try{parsed=JSON.parse(decoder.decode(bytes));}
    catch{throw new Error('Invalid session header');}
    const data=snapshot(parsed);
    let cursor=prefix+count;
    async function attachment(desc,take=false){
      if(desc===null)return null;
      requireValue(object(desc) && integer(desc.size,1,take?maxTake:maxFile) && integer(desc.crc,0,0xffffffff) &&
        cursor+desc.size<=blob.size && mediaType(desc.type) && (desc.name===null || safeName(desc.name)) &&
        (!take || (desc.type==='audio/wav' && desc.name===null)),'Invalid session attachment');
      const body=blob.slice(cursor,cursor+desc.size,desc.type);
      cursor+=desc.size;
      requireValue(await checksum(body)===desc.crc,'Damaged session audio');
      return desc.name===null?body:new File([body],desc.name,{type:desc.type,lastModified:0});
    }
    for(const d of data.decks)d.file=await attachment(d.file);
    data.take=await attachment(data.take,true);
    requireValue(cursor===blob.size,'Unexpected bytes after session');
    data.takeInfo=data.take?await wavInfo(data.take):null;
    return data;
  }

  // A single operation owns each connection. Access the browser API only
  // on demand, so storage restrictions cannot disable portable session files.
  function slot(action,blob){
    return new Promise((resolve,reject)=>{
      let open,missing=false,blocked=false;
      const denied=err=>reject(new Error(err?.name==='QuotaExceededError'?
        'Insufficient space for this session. Export a session file instead.':
        'Device storage is unavailable. Use a session file instead.'));
      try{open=(db===undefined?globalThis.indexedDB:db).open(name,1);}
      catch(error){denied(error);return;}
      open.onblocked=()=>{blocked=true;denied();};
      open.onupgradeneeded=()=>{
        // Reading an absent slot must not create storage or write a record.
        if(action!=='save' || blocked){
          missing=true;
          open.transaction.abort();
        }else open.result.createObjectStore('slots');
      };
      open.onerror=event=>{
        event.preventDefault();
        if(missing)resolve(null);else denied(open.error);
      };
      open.onsuccess=()=>{
        const connection=open.result;
        if(blocked){connection.close();return;}
        try{
          const write=action==='save'||action==='clear';
          const tx=connection.transaction('slots',write?'readwrite':'readonly');
          const store=tx.objectStore('slots');
          const request=action==='save'?store.put({saved:Date.now(),blob},'resume'):
            action==='clear'?store.delete('resume'):store.get('resume');
          tx.onabort=()=>denied(tx.error);
          tx.oncomplete=()=>{
            const row=request.result;
            if(write || !row)return resolve(null);
            if(!(row.blob instanceof Blob) || !Number.isSafeInteger(row.saved))
              return reject(new Error('Invalid saved session. Clear the device slot.'));
            resolve(action==='load'?row.blob:{size:row.blob.size,saved:row.saved});
          };
        }catch(error){denied(error);}
        finally{connection.close();}
      };
    });
  }
  // Serialize operations even if a large import is being checked. An
  // immediately requested clear must not be undone by a slower prior save.
  let pending=Promise.resolve();
  function run(action,blob){
    const task=pending.then(async()=>{
      if(action==='save' && !known.has(blob))await unpack(blob);
      return slot(action,blob);
    });
    pending=task.catch(()=>{});
    return task;
  }
  return Object.freeze({pack,unpack,save:blob=>run('save',blob),load:()=>run('load'),
    clear:()=>run('clear'),info:()=>run('info')});
}
