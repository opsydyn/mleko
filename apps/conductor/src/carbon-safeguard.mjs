// Safeguard v1. One immutable file per checkpoint. A single atomic close
// commits the raw PCM and the matching clock, automation and scene deltas.
// No global "latest" pointer to lose on a crash or race across tabs.
export function createSafeguardStore(env=globalThis,folderName='mleko-safeguard-v1'){
  const storage=env.navigator?.storage,locks=env.navigator?.locks;
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const valid=id=>/^take-[0-9a-f-]{36}$/.test(id);
  const number=n=>String(n).padStart(10,'0');
  const MiB=1048576;
  let folder;
  const checksum=Uint32Array.from({length:256},(_,i)=>{
    for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);
    return i;
  });
  function crc(arrays){
    let c=0xffffffff;
    for(const a of arrays)for(let i=0;i<a.length;i++)c=checksum[(c^a[i])&255]^(c>>>8);
    return ~c>>>0;
  }
  async function root(){
    if(!storage?.getDirectory||!locks?.request)throw Error('Recovery needs private file storage and Web Locks.');
    if(!folder)folder=await (await storage.getDirectory()).getDirectoryHandle(folderName,{create:true});
    return folder;
  }
  async function lease(id,mode='exclusive'){
    if(!valid(id))throw Error('Invalid take ID.');
    let release;
    const wait=new Promise(resolve=>{release=resolve;});
    return new Promise((ok,fail)=>{
      locks.request('mleko-safeguard/'+id,{mode,ifAvailable:true},lock=>{
        if(!lock){fail(Error('This take is in use. Close it before removing or recovering it.'));return;}
        ok(release);
        return wait;
      }).catch(fail);
    });
  }
  async function write(dir,name,data,pcm=[],run){
    const text=encoder.encode(JSON.stringify(data));
    const header=new Uint32Array([0x31474653,text.length,crc([text,...pcm])]);
    const file=await dir.getFileHandle(name,{create:true});
    const stream=await file.createWritable();
    if(run)run.writer=stream;
    try{
      if(run?.closed)throw Error('Recorder was detached.');
      await stream.write(new Blob([header,text,...pcm]));
      if(run?.closed)throw Error('Recorder was detached.');
      await stream.close();
      if(run?.closed)throw Error('Recorder was detached.');
    }catch(e){try{void stream.abort().catch(()=>{});}catch{}throw e;}
    finally{if(run)run.writer=null;}
    return file;
  }
  async function read(dir,name){
    const file=await (await dir.getFileHandle(name)).getFile();
    if(file.size<14||file.size>160*MiB)throw Error('Incomplete checkpoint.');
    const bytes=await file.arrayBuffer(),[magic,size,sum]=new Uint32Array(bytes,0,3);
    if(magic!==0x31474653||size>bytes.byteLength-12||crc([new Uint8Array(bytes,12)])!==sum)
      throw Error('Damaged checkpoint.');
    return {data:JSON.parse(decoder.decode(new Uint8Array(bytes,12,size))),audio:file.slice(12+size)};
  }
  async function list(){
    const items=[];
    for await(const [id,dir] of (await root()).entries()){
      if(dir.kind!=='directory'||!valid(id))continue;
      try{
        const {data}=await read(dir,'info');
        let end;
        try{end=(await read(dir,'end')).data;}catch{}
        items.push({id,date:data.date,rate:data.rate,linked:!!data.linked,frames:end?.frames,bytes:end?.bytes});
      }catch{items.push({id,broken:true,date:0});}
    }
    return items.sort((a,b)=>b.date-a.date);
  }
  async function erase(id){
    const release=await lease(id);
    try{await (await root()).removeEntry(id,{recursive:true});}
    finally{release();}
  }
  async function open(rate,info,snapshot,onCommit=()=>{}){
    const parent=await root(),id='take-'+env.crypto.randomUUID(),release=await lease(id);
    let dir;
    try{
      dir=await parent.getDirectoryHandle(id,{create:true});
      // Browsing the library never materializes a long score or scene log.
      if(info.linked)await write(dir,'project',{source:info.source,baseline:info.baseline,grids:info.grids,names:info.names,id});
      await write(dir,'info',{linked:!!info.linked,date:Date.now(),rate,id});
    }catch(e){release();if(dir)void parent.removeEntry(id,{recursive:true}).catch(()=>{});throw e;}
    // Worklet slabs stay owned by the host until the entire checkpoint
    // closes. Exactly one write in flight, plus the bounded worklet pool.
    const files=[],run={};
    let queue=Promise.resolve(),pending=[],total=0,seq=0,committed=0,closed=false,clock;
    function flush(){
      if(!pending.length)return;
      const batch=pending;pending=[];
      let delta,fault;
      const index=seq++,frames=total,bytes=batch.map(p=>p.bytes);
      try{delta=snapshot(clock);}
      catch(e){fault=e;}
      queue=queue.then(async()=>{
        if(closed)throw Error('Recorder was detached.');
        if(fault)throw fault;
        const part=await write(dir,number(index),{index,frames,id,...delta},bytes,run);
        const file=await part.getFile();
        if(closed)throw Error('Recorder was detached.');
        const length=(frames-committed)*6;
        if(file.size<=length)throw Error('Short audio checkpoint.');
        files.push(file.slice(-length));
        committed=frames;
        onCommit(committed);
      });
      queue.then(()=>batch.forEach(p=>p.resolve()),e=>batch.forEach(p=>p.reject(e)));
    }
    return {
      storage:'opfs',id,
      append(bytes,timing){
        clock=timing;
        total+=bytes.length/6;
        const task=new Promise((resolve,reject)=>pending.push({bytes,resolve,reject}));
        if(pending.length===(seq?8:2))flush();
        return task;
      },
      async finish(){
        flush();await queue;
        if(closed)throw Error('Recording interrupted.');
        const blob=new Blob(files);
        if(blob.size!==total*6)throw Error('Incomplete audio.');
        await write(dir,'end',{frames:total,count:seq,bytes:blob.size},[],run);
        return blob;
      },
      // Release means this tab no longer uses the files. A separate,
      // explicit action removes them. Never erase a committed prefix.
      remove(){
        if(closed)return;
        closed=run.closed=true;
        try{void run.writer?.abort().catch(()=>{});}catch{}
        pending.splice(0).forEach(p=>p.reject(Error('Recorder closed.')));
        release();
        if(!seq)void parent.removeEntry(id,{recursive:true}).catch(()=>{});
      }
    };
  }
  async function recover(id,clock,reader){
    const release=await lease(id,'shared');
    try{
      const dir=await (await root()).getDirectoryHandle(id);
      const {data:info}=await read(dir,'info');
      if(info.id!==id||!Number.isSafeInteger(info.rate)||info.rate<8000||info.rate>384000)throw Error('Invalid take metadata.');
      if(info.linked){
        const {data:project}=await read(dir,'project');
        if(project.id!==id)throw Error('Mismatched take project.');
        Object.assign(info,project);
      }
      let end,frames=0,count=0;
      try{end=(await read(dir,'end')).data;}catch{}
      const audio=[],consume=reader(info);
      for(;;){
        let section;
        try{section=await read(dir,number(count));}
        catch(e){
          if(e.name!=='NotFoundError'&&!/checkpoint/.test(e.message))throw e;
          break;
        }
        const {data, audio:pcm}=section;
        if(data.id!==id||data.index!==count||!clock.packet(frames,pcm.size/6,data.frames))break;
        consume.add(data);
        audio.push(pcm);frames=data.frames;count++;
      }
      if(!frames)throw Error('No intact audio checkpoint. No take was replaced.');
      const complete=end?.count===count&&end.frames===frames;
      const header=clock.wavHeader(frames,info.rate);
      let pins=1,retained=true;
      function unpin(){if(!--pins)release();}
      function pin(){
        if(!pins)throw Error('Take released.');
        pins++;
        let active=true;
        return ()=>{if(active){active=false;unpin();}};
      }
      return {...consume.finish(frames),frames,sampleRate:info.rate,seconds:frames/info.rate,
        blob:new Blob([header,...audio],{type:'audio/wav'}),format:header.length===80?'RF64':'RIFF',
        id,complete,mode:'recovered',storage:'opfs',pin,release(){if(retained){retained=false;unpin();}}};
    }catch(e){release();throw e;}
  }
  return {list,open,erase,recover};
}

// Estimate and re-check. Quota is advisory, never a promise of disk space.
// 20 Mbps video plus overhead and a conservative allowance for stage logs.
export function safeguardBudget(estimate,rate,live){
  const {usage,quota}=estimate??{};
  const free=Number.isFinite(usage)&&Number.isFinite(quota)&&usage>=0&&quota>=0?Math.max(0,quota-usage):null;
  const reserve=16*1048576;
  const bytesPerSecond=rate*6+65536+(live?2700000:0);
  return {free,seconds:free==null?null:Math.floor(Math.max(0,free-reserve)/bytesPerSecond),
    stop:free!=null&&free<=reserve,low:free!=null&&free<2*reserve,
    defer:live&&free!=null&&free<6*reserve};
}

// Capture only the new rows. Re-read the final scene row because two paints
// can land in the same render quantum and the last paint wins.
export function safeguardCapture(map,tape){
  let shift=0,from=0,sourceIndex=0;
  return ({startFrame,corrections})=>{
    const delta={startFrame,changes:corrections.slice(shift)};
    shift=corrections.length;
    if(map)delta.map=map.journal();
    if(tape){
      delta.scene={from,rows:tape.journal(from)};
      if(tape.loads?.length>sourceIndex){
        delta.scene.loads=tape.loads.slice(sourceIndex);
        sourceIndex=tape.loads.length;
      }
      from=Math.max(0,tape.count-1);
    }
    return delta;
  };
}

export function safeguardReader(info,engine,{makeMap,makeTape,makePass,syntax}){
  const rate=info.rate,corrections=[],rows=[],edits=[],loads=[];
  const map=info.linked?makeMap(engine.sync,rate,info.baseline??info.source):null;
  let startFrame;
  return {
    add(data){
      startFrame??=data.startFrame;
      if(data.startFrame!==startFrame)throw Error('Recording origin changed.');
      for(const row of data.changes)corrections.push(row);
      if(map){
        map.restore(data.map);
        for(const row of data.map.edits)edits.push(row);
        const {from,rows:part}=data.scene;
        for(const entry of data.scene.loads??[])loads.push(entry);
        if(!Number.isSafeInteger(from)||from<0||from*24>rows.length||part.length%24)throw Error('Missing stage rows.');
        rows.length=from*24;
        for(const x of part)rows.push(x);
      }
    },
    finish(frames){
      const timing={startFrame,frames,sampleRate:rate,corrections:corrections.filter(c=>c.offset<frames)};
      if(!map)return timing;
      const tape=makeTape(engine,rate,[]);
      tape.grids.push(...info.grids);
      if(info.names)tape.names.push(...info.names);
      for(const entry of loads)tape.loads.push(entry);
      tape.restoreJournal(rows);
      const sync=map.finish(timing,tape);
      // Restore snapped edits as well as the exact chronological moves.
      // Ignore prospective control actions past an interrupted recording.
      const last=timing.corrections.at(-1),end=last?last.at+frames-last.offset:startFrame+frames;
      const plan=engine.carbon.check(info.source);
      if(!plan.ok)throw Error(plan.message);
      const names=engine.carbon.gestureTargets(plan),pass=makePass();
      for(const [stamp,lane,beat,value,grid] of edits)if(stamp<end)pass.push(names[lane],beat,value,grid);
      const score=pass.size?syntax(info.source).setGestures(pass.finish(plan.gestures??[])):info.source;
      sync.cinema.score=score;
      return {...timing,sync};
    }
  };
}
