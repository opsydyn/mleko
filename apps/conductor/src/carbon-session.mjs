// Sessions begin with magic, version, JSON byte length and CRC32
// (20 bytes, little endian), then UTF-8 JSON. v1 keeps the score inline.
// v2 stores {size,crc} in source and follows the header with raw UTF-8
// .mleko bytes. v3 adds the recorded score (only if different), sample
// clock and optional chronological controller stream. v4 follows those
// with the post-recording score (when distinct), visual rows and section
// grids. The original decks A, B and stereo take come last in every version.
// v5 uses a checked set manifest instead of the two-grid JSON. Its source
// changes reference the two current files or additional historical files.
// v6 adds a separate checksummed pass-correction table after the original
// chronological movements. The base layout remains v3, v4 or v5.
// CRC32 catches accidental damage. Audio decoding and grid checks belong to
// the player's staging step, before either live deck is replaced.
export function createCarbonSession(check, db, name='mleko.conductor.session'){
  const magic='MLEKOSES', prefix=20, maxHeader=128*1024;
  const MiB=1024*1024, maxFile=512*MiB, maxTotal=Number.MAX_SAFE_INTEGER;
  const maxInline=16385, maxScore=64*MiB;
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

  function checkSource(source){
    requireValue(typeof source==='string','Invalid session score');
    requireValue(source.length<=maxScore,'Session score exceeds 64 MiB');
    // Blob would silently replace an unpaired surrogate with U+FFFD.
    requireValue(source.isWellFormed?source.isWellFormed():!/[\ud800-\udfff]/u.test(source),
      'Invalid Unicode in session score');
  }
  function validateScore(source){
    const plan=check(source);
    requireValue(plan.ok && plan.kind==='carbon',plan.message || 'Expected a Carbon score');
    return plan;
  }

  // Project onto the persisted fields explicitly. In particular, a session
  // cannot select output channels, start a deck or execute a monitor action.
  function snapshot(input){
    requireValue(object(input),'Invalid session');
    const {source,decks,volume,manual,reduced,take,previous=.72,phase=null,handoff=null}=input;
    checkSource(source);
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
    const data={source,decks:tracks,volume,manual,reduced,previous,phase,handoff:pair,take};
    if(input.rotation!=null){
      const {leader,bias}=input.rotation;
      requireValue(integer(leader,0,1)&&valid(bias,-1e6,1e6),'Invalid set leader');
      data.rotation={leader,bias};
    }
    return data;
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
  // Node 24 supports composite Blobs beyond 4 GiB but aborts on any
  // slice argument larger than uint32. The browser has 64-bit Blob.slice.
  const node=typeof process!=='undefined' && !!process.versions?.node;
  async function* chunks(blob,start=0,end=blob.size){
    if(node && end>0xffffffff){
      let at=0;
      for await(const part of blob.stream()){
        const next=at+part.byteLength;
        for(let i=Math.max(start,at);i<Math.min(end,next);i+=MiB){
          const n=Math.min(MiB,end-i,next-i);
          yield part.subarray(i-at,i-at+n);
        }
        at=next;
        if(at>=end)return;
      }
      requireValue(false,'Incomplete session attachment');
    }else{
      for(let i=start;i<end;i+=MiB){
        const size=Math.min(MiB,end-i);
        const bytes=new Uint8Array(await blob.slice(i,i+size).arrayBuffer());
        requireValue(bytes.length===size,'Incomplete session attachment');
        yield bytes;
      }
    }
  }
  async function segment(blob,from,to,type){
    if(!node || to<=0xffffffff)return blob.slice(from,to,type);
    const parts=[];
    if(from<0xffffffff)parts.push(blob.slice(from,0xffffffff));
    for await(const part of chunks(blob,Math.max(from,0xffffffff),to))parts.push(new Blob([part]));
    const out=new Blob(parts,{type});
    requireValue(out.size===to-from,'Incomplete session attachment');
    return out;
  }
  async function checksum(blob,visit){
    let value=0;
    for await(const bytes of chunks(blob)){
      value=crc(bytes,value);
      visit?.(bytes);
    }
    return value;
  }
  async function readText(body,expected,what){
    // Preserve a leading BOM and carry partial characters across slices.
    const utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}),parts=[];
    let actual;
    try{
      actual=await checksum(body,bytes=>parts.push(utf8.decode(bytes,{stream:true})));
      parts.push(utf8.decode());
    }catch(error){
      if(error instanceof TypeError)throw new Error('Damaged '+what+' (invalid UTF-8)');
      throw error;
    }
    requireValue(actual===expected,'Damaged '+what);
    return parts.join('');
  }
  // Only the two canonical recorder headers are accepted. Check every
  // size against the Blob before converting any 64-bit counters to Number.
  async function wavInfo(blob){
    requireValue(blob instanceof Blob && integer(blob.size,50,maxTotal),'Invalid session take size');
    const view=new DataView(await blob.slice(0,80).arrayBuffer());
    const u32=i=>view.getUint32(i,true),u16=i=>view.getUint16(i,true);
    const tag=(i,s)=>[...s].every((c,j)=>view.getUint8(i+j)===c.charCodeAt(0));
    const rf=tag(0,'RF64'),fmt=rf?48:12,length=fmt+32,bytes=blob.size-length;
    const frames=bytes/6;
    const invalid='Expected a stereo 24-bit PCM take';
    requireValue(view.byteLength>=length && tag(8,'WAVE') && integer(frames,1,maxTotal),invalid);
    if(rf){
      const u64=i=>view.getBigUint64(i,true);
      requireValue(36+bytes>0xffffffff && u32(4)===0xffffffff && tag(12,'ds64') && u32(16)===28 &&
        u64(20)===BigInt(blob.size-8) && u64(28)===BigInt(bytes) && u64(36)===BigInt(frames) &&
        u32(44)===0 && u32(76)===0xffffffff,invalid);
    }else{
      requireValue(tag(0,'RIFF') && u32(4)===blob.size-8 && u32(40)===bytes,invalid);
    }
    const rate=u32(fmt+12);
    requireValue(tag(fmt,'fmt ') && u32(fmt+4)===16 && u16(fmt+8)===1 && u16(fmt+10)===2 &&
      integer(rate,8000,384000) && u32(fmt+16)===6*rate && u16(fmt+20)===6 && u16(fmt+22)===24 &&
      tag(fmt+24,'data'),invalid);
    return {frames,sampleRate:rate,seconds:frames/rate,format:rf?'RF64':'RIFF'};
  }

  const sceneWidth=24;
  function validateScenes(rows,frames){
    const why='Invalid recorded scenes';
    requireValue(rows instanceof Float64Array && rows.length%sceneWidth===0 && rows[0]===0,why);
    let last=-1;
    for(let i=0;i<rows.length;i+=sceneWidth){
      requireValue(integer(rows[i],0,frames-1) && rows[i]>last &&
        valid(rows[i+1],0,1e6) && integer(rows[i+2],0,31) && integer(rows[i+3],0,1),why);
      for(let j=4;j<sceneWidth;j++){
        const v=rows[i+j];
        requireValue(valid(v,0,1) || (j>=13 && v===-1),why);
      }
      last=rows[i];
    }
  }
  function sectionGrids(grids){
    const why='Invalid recorded section grids';
    requireValue(Array.isArray(grids) && grids.length===2,why);
    // Project just the timing and section data, never deck objects or PCM.
    return Array.from(grids,grid=>{
      requireValue(object(grid) && valid(grid.duration,0,1e6) && Array.isArray(grid.events),why);
      return {duration:grid.duration,events:Array.from(grid.events,event=>{
        requireValue(object(event),why);
        const {kind,time,end,confidence}=event;
        requireValue(['flow','buildup','breakdown','drop'].includes(kind) &&
          valid(time,0,1e6) && valid(end,0,1e6) && valid(confidence,0,1),why);
        return {kind,time,end,confidence};
      })};
    });
  }
  async function readGrids(body,expected){
    const text=await readText(body,expected,'recorded section grids');
    let grids;
    try{grids=JSON.parse(text);}
    catch{throw new Error('Invalid recorded section grids');}
    return sectionGrids(grids);
  }

  // Keep the variable-sized set list outside the fixed session header.
  // Source numbers 0 and 1 mean the current deck attachments. Other
  // numbers refer to the unmounted assets, never to a user-supplied path.
  function timeline(input,frames){
    const why='Invalid recorded set list';
    requireValue(object(input)&&Array.isArray(input.names)&&input.names.length===2&&
      input.names.every(safeName)&&Array.isArray(input.loads),why);
    let last=0;
    const loads=Array.from(input.loads,event=>{
      requireValue(object(event),why);
      const {frame,deck,name,grid}=event;
      requireValue(integer(frame,last,frames-1)&&integer(deck,0,1)&&safeName(name),why);
      last=frame;
      return {frame,deck,name,grid:sectionGrids([grid,{duration:0,events:[]}])[0]};
    });
    return {grids:sectionGrids(input.grids),names:input.names.slice(),loads};
  }
  async function setManifest(film,tracks,frames){
    const data=timeline(film,frames),count=data.loads.length+2;
    const files=film.files??Array(count).fill(null),assets=[],index=new Map();
    requireValue(Array.isArray(files)&&files.length===count,'Invalid source count');
    tracks.forEach(({file},i)=>{if(file)index.set(file,i);});
    data.refs=[];
    for(const file of files){
      if(file==null){data.refs.push(null);continue;}
      requireValue(file instanceof Blob,'Expected a set source file');
      if(!index.has(file)){index.set(file,assets.length+2);assets.push(file);}
      data.refs.push(index.get(file));
    }
    data.assets=[];
    for(const file of assets)data.assets.push(await describe(file,false,true));
    return {body:new Blob([JSON.stringify(data)]),assets};
  }
  async function describe(blob,take,wide){
    const limit=take||wide?maxTotal:maxFile;
    requireValue(blob instanceof Blob && integer(blob.size,1,limit),
      take?'Invalid session take size':wide?'Expected an audio file':'Expected an audio file up to 512 MiB');
    const name=take?null:blob.name??null;
    requireValue(name===null || safeName(name),'Invalid session file name');
    const type=take?'audio/wav':mediaType(blob.type)?blob.type:'';
    return {name,size:blob.size,type,crc:await checksum(blob)};
  }
  // The take has its own clock, independent of the current draft. Anchors
  // are (frame, beat, jump). Moves are (frame, lane, value) in input order.
  // Never sort simultaneous gestures, including a release and new touch.
  function validateTable(rows,frames,kind){
    if(kind==='scenes')return validateScenes(rows,frames);
    if(kind==='layers'){
      const why='Invalid recorded pass edits';
      requireValue(rows instanceof Float64Array&&rows.length>0&&rows.length%4===0,why);
      for(let i=0;i<rows.length;i+=4){
        const frame=rows[i],id=rows[i+1];
        requireValue(integer(frame,0,frames-1)&&integer(id,0,20)&&valid(rows[i+2],0,1)&&integer(rows[i+3],0,1)&&
          (!i||frame>rows[i-4]||frame===rows[i-4]&&id>rows[i-3]),why);
      }
      return;
    }
    const moves=kind==='moves';
    const why=moves?'Invalid recorded movements':'Invalid recorded clock';
    requireValue(rows instanceof Float64Array && rows.length%3===0 && (moves||rows[0]===0),why);
    let last=-1;
    for(let i=0;i<rows.length;i+=3){
      const frame=rows[i],item=rows[i+1],value=rows[i+2];
      if(moves)requireValue(integer(frame,0,frames-1) && frame>=last &&
        integer(item,0,20) && valid(value,0,1),why);
      else requireValue(integer(frame,0,frames) && frame>last &&
        valid(item,0,1000000) && (value===0||value===1),why);
      last=frame;
    }
  }
  // Serialize binary64 rows explicitly in little-endian order. The
  // temporary buffer is reused after each Blob constructor snapshots it.
  function writeTable(rows,frames,kind){
    validateTable(rows,frames,kind);
    const chunks=[],buffer=new ArrayBuffer(Math.min(rows.byteLength,MiB));
    const view=new DataView(buffer);
    let sum=0;
    for(let offset=0;offset<rows.byteLength;offset+=MiB){
      const n=Math.min(rows.byteLength-offset,MiB);
      for(let j=0;j<n;j+=8)view.setFloat64(j,rows[(offset+j)/8],true);
      const bytes=new Uint8Array(buffer,0,n);
      sum=crc(bytes,sum);
      chunks.push(new Blob([bytes]));
    }
    return {blob:new Blob(chunks),desc:{size:rows.byteLength,crc:sum}};
  }
  async function readTable(body,expected,frames,kind){
    const width=kind==='scenes'?sceneWidth:kind==='layers'?4:3;
    const why='Damaged recorded '+(kind==='moves'?'movements':kind);
    const count=body.size/(width*8);
    requireValue(Number.isInteger(count) && (kind==='moves'||count<=(kind==='layers'?frames*21:frames+(kind==='clock'?1:0))),why);
    const rows=new Float64Array(body.size/8);
    const raw=new Uint8Array(rows.buffer);
    let offset=0;
    const sum=await checksum(body,bytes=>{raw.set(bytes,offset);offset+=bytes.length;});
    if(new Uint8Array(new Uint16Array([1]).buffer)[0]!==1){
      const view=new DataView(rows.buffer);
      for(let i=0;i<rows.length;i++)rows[i]=view.getFloat64(i*8,true);
    }
    requireValue(sum===expected,why);
    validateTable(rows,frames,kind);
    return rows;
  }
  async function pack(input){
    const data=snapshot(input),parts=[];
    const sync=input.sync;
    const linked=sync!==undefined && sync!==null;
    const version=sync?.cinema?.names?5:sync?.cinema!=null?4:linked?3:data.source.length>maxInline?2:1;
    let size=0;
    function put(blob){
      size+=blob.size;
      requireValue(Number.isSafeInteger(size) && size+prefix<maxTotal,'Session too large');
      parts.push(blob);
    }
    async function score(text){
      const body=new Blob([text]);
      requireValue(body.size<=maxScore,'Session score exceeds 64 MiB');
      put(body);
      return {size:body.size,crc:await checksum(body)};
    }
    validateScore(data.source);
    const info=data.take===null?null:await wavInfo(data.take);
    if(version>=2)data.source=await score(data.source);
    if(linked){
      requireValue(object(sync) && info,'Expected a recorded take with a clock');
      checkSource(sync.source);
      const same=sync.source===input.source;
      if(!same)validateScore(sync.source);
      const {frames,sampleRate}=info;
      const attached=same?null:await score(sync.source);
      const clock=writeTable(sync.anchors,frames,'clock');
      put(clock.blob);
      data.sync={frames,sampleRate,source:attached,anchors:clock.desc};
      if(sync.moves!==undefined){
        const moves=writeTable(sync.moves,frames,'moves');
        put(moves.blob);
        data.sync.moves=moves.desc;
      }
      if(sync.layers!==undefined){
        const layers=writeTable(sync.layers,frames,'layers');
        data.sync.base=version;
        data.sync.layers=layers.desc;
        put(layers.blob);
      }
      if(version>=4){
        requireValue(object(sync.cinema),'Invalid Cinema session');
        const {score:film,rows,grids}=sync.cinema;
        checkSource(film);
        // The current draft and pre-punch score are already checked.
        // Attach a third score only after subsequent edits made it distinct.
        let ref;
        if(film===input.source)ref='source';
        else if(film===sync.source)ref='sync';
        else {validateScore(film);ref=await score(film);}
        const scenes=writeTable(rows,frames,'scenes');
        put(scenes.blob);
        const set=version===5?await setManifest(sync.cinema,data.decks,frames):null;
        const gridBody=set?.body??new Blob([JSON.stringify(sectionGrids(grids))]);
        requireValue(gridBody.size<=maxFile,'Recorded section grids too large');
        put(gridBody);
        if(set)for(const file of set.assets)put(file);
        data.sync.cinema={score:ref,rows:scenes.desc,grids:{size:gridBody.size,crc:await checksum(gridBody)}};
      }
    }
    async function attachment(blob,take=false){
      if(blob===null)return null;
      const descriptor=await describe(blob,take,version===5);
      put(blob);
      return descriptor;
    }
    for(const d of data.decks)d.file=await attachment(d.file);
    data.take=await attachment(data.take,true);
    const header=encoder.encode(JSON.stringify(data));
    requireValue(header.length<=maxHeader && size+prefix+header.length<=maxTotal,'Session too large');
    const bytes=new Uint8Array(prefix),view=new DataView(bytes.buffer);
    bytes.set(encoder.encode(magic));
    view.setUint32(8,data.sync?.layers?6:version,true);
    view.setUint32(12,header.length,true);
    view.setUint32(16,crc(header),true);
    const result=new Blob([bytes,header,...parts],{type:'application/x-mleko-session'});
    requireValue(result.size===prefix+header.length+size,'Incomplete session');
    known.add(result);
    return result;
  }
  async function stage(blob){
    requireValue(blob instanceof Blob && integer(blob.size,prefix+1,maxTotal),'Invalid session file size');
    const view=new DataView(await blob.slice(0,prefix).arrayBuffer());
    requireValue([...magic].every((c,i)=>view.getUint8(i)===c.charCodeAt(0)),'Choose a .mleko-session file');
    const format=view.getUint32(8,true);
    requireValue(integer(format,1,6),'Unsupported session version');
    const count=view.getUint32(12,true);
    requireValue(count>0 && count<=maxHeader && count+prefix<=blob.size,'Invalid session header size');
    const bytes=new Uint8Array(await blob.slice(prefix,prefix+count).arrayBuffer());
    requireValue(crc(bytes)===view.getUint32(16,true),'Damaged session header');
    let parsed;
    try{parsed=JSON.parse(decoder.decode(bytes));}
    catch{throw new Error('Invalid session header');}
    let cursor=prefix+count;
    requireValue(object(parsed),'Invalid session');
    const version=format===6?parsed.sync?.base:format;
    requireValue(format===6?integer(version,3,5)&&object(parsed.sync?.layers):
      parsed.sync?.layers===undefined&&parsed.sync?.base===undefined,'Invalid session version for pass edits');
    requireValue(version>=3?object(parsed.sync):parsed.sync==null,'Invalid session version for recorded clock');
    requireValue(version>=4?object(parsed.sync.cinema):parsed.sync?.cinema==null,'Invalid session version for recorded scenes');
    function next(desc,lo,hi,why,type=''){
      requireValue(object(desc) && integer(desc.size,lo,hi) && integer(desc.crc,0,0xffffffff) &&
        desc.size<=blob.size-cursor,why);
      const at=cursor;
      cursor+=desc.size;
      return segment(blob,at,cursor,type);
    }
    async function score(desc){
      const body=await next(desc,1,maxScore,'Invalid session score attachment');
      return readText(body,desc.crc,'session score');
    }
    if(version>=2)parsed.source=await score(parsed.source);
    else requireValue(typeof parsed.source==='string' && parsed.source.length<=maxInline,'Invalid session score');
    const data=snapshot(parsed),plan=validateScore(data.source);
    let syncPlan,refs,assets;
    if(version>=3){
      const {frames,sampleRate,source,anchors,moves}=parsed.sync;
      requireValue(object(data.take) && integer(frames,1,maxTotal) && integer(sampleRate,8000,384000) &&
        integer(data.take.size,50,blob.size) && frames<=(data.take.size-44)/6,'Invalid recorded take timing');
      const text=source===null?data.source:await score(source);
      syncPlan=text===data.source?plan:validateScore(text);
      const clock=await next(anchors,24,maxTotal,'Invalid recorded clock');
      data.sync={source:text,anchors:await readTable(clock,anchors.crc,frames,'clock')};
      if(moves!==undefined){
        const events=await next(moves,0,maxTotal,'Invalid recorded movements');
        data.sync.moves=await readTable(events,moves.crc,frames,'moves');
      }
      if(format===6){
        const layers=parsed.sync.layers;
        const table=await next(layers,32,maxTotal,'Invalid recorded pass edits');
        data.sync.layers=await readTable(table,layers.crc,frames,'layers');
      }
      if(version>=4){
        const {score:ref,rows,grids}=parsed.sync.cinema;
        const film=ref==='source'?data.source:ref==='sync'?text:await score(ref);
        if(film!==data.source && film!==text)validateScore(film);
        const sceneBody=await next(rows,sceneWidth*8,maxTotal,'Invalid recorded scenes');
        const scenes=await readTable(sceneBody,rows.crc,frames,'scenes');
        const gridBody=await next(grids,1,maxFile,'Invalid recorded section grids');
        if(version===4)data.sync.cinema={score:film,rows:scenes,grids:await readGrids(gridBody,grids.crc)};
        else{
          const manifest=JSON.parse(await readText(gridBody,grids.crc,'recorded set list'));
          data.sync.cinema={score:film,rows:scenes,...timeline(manifest,frames)};
          refs=manifest.refs;
          requireValue(Array.isArray(refs)&&refs.length===manifest.loads.length+2&&
            Array.isArray(manifest.assets)&&manifest.assets.length<=refs.length,'Invalid set source count');
          const seen=new Set();
          for(const ref of refs){
            requireValue(ref===null||integer(ref,0,manifest.assets.length+1),'Invalid set source index');
            if(ref>=2)seen.add(ref);
          }
          requireValue(seen.size===manifest.assets.length&&manifest.assets.every(object),'Unused set attachment');
          assets=[];
          for(const desc of manifest.assets)assets.push(await attachment(desc));
        }
      }
    }
    async function attachment(desc,take=false){
      if(desc===null)return null;
      requireValue(object(desc) && mediaType(desc.type) && (desc.name===null || safeName(desc.name)) &&
        (!take || (desc.type==='audio/wav' && desc.name===null)),'Invalid session attachment');
      const body=await next(desc,1,take||version===5?maxTotal:maxFile,'Invalid session attachment',desc.type);
      if(take){
        data.takeInfo=await wavInfo(body);
        if(data.sync)requireValue(parsed.sync.frames===data.takeInfo.frames &&
          parsed.sync.sampleRate===data.takeInfo.sampleRate,'Invalid recorded take timing');
      }
      requireValue(await checksum(body)===desc.crc,'Damaged session audio');
      return desc.name===null?body:new File([body],desc.name,{type:desc.type,lastModified:0});
    }
    for(const d of data.decks)d.file=await attachment(d.file);
    if(refs){
      const pool=[data.decks[0].file,data.decks[1].file,...assets];
      data.sync.cinema.files=refs.map(ref=>{
        requireValue(ref===null||pool[ref] instanceof Blob,'Missing set source');
        return ref===null?null:pool[ref];
      });
    }
    data.take=await attachment(data.take,true);
    requireValue(cursor===blob.size,'Unexpected bytes after session');
    data.takeInfo??=null;
    return {data,plan,syncPlan};
  }
  async function unpack(blob){return (await stage(blob)).data;}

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
  // Some browsers persist references to temporary OPFS files inside
  // composite Blobs. A successful transaction must still load after the
  // recorder removes its spool. Detach in slices before replacing the slot.
  async function independent(blob){
    const parts=[];
    for await(const bytes of chunks(blob))parts.push(new Blob([bytes]));
    const copy=new Blob(parts,{type:blob.type});
    requireValue(copy.size===blob.size,'Incomplete session');
    return copy;
  }
  // Serialize operations even if a large import is being checked. An
  // immediately requested clear must not be undone by a slower prior save.
  let pending=Promise.resolve();
  function run(action,blob){
    const task=pending.then(async()=>{
      if(action==='save'){
        if(!known.has(blob))await unpack(blob);
        blob=await independent(blob);
      }
      return slot(action,blob);
    });
    pending=task.catch(()=>{});
    return task;
  }
  return Object.freeze({pack,unpack,stage,wavInfo,save:blob=>run('save',blob),load:()=>run('load'),
    clear:()=>run('clear'),info:()=>run('info')});
}
