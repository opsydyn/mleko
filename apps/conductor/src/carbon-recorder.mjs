// Take only the protected stereo programme, never the independent phones
// feed. The render thread encodes PCM and the host validates and stores it.
export function createCarbonRecorder(context,source,onChange=()=>{},options={}){
  const sampleRate=context.sampleRate;
  const offline=typeof context.startRendering==='function';
  const clock=options.clock;
  let active=null,result=null,status='idle',error=null,disposed=false;

  // Older stand-alone players can use this recorder without the clock
  // adapter. Duplex obtains the same bytes from the native Blood export.
  function wavHeader(frames){
    if(clock)return clock.wavHeader(frames,sampleRate);
    const size=frames*6,large=size+36>0xffffffff;
    if(!Number.isSafeInteger(frames)||!Number.isSafeInteger(size+72)||frames<0)throw Error('Invalid stereo take length.');
    const data=new DataView(new ArrayBuffer(large?80:44));
    const text=(at,s)=>{for(const c of s)data.setUint8(at++,c.charCodeAt(0));};
    const u16=(at,v)=>data.setUint16(at,v,true),u32=(at,v)=>data.setUint32(at,v,true);
    text(0,large?'RF64':'RIFF');u32(4,large?0xffffffff:size+36);text(8,'WAVE');
    if(large){
      text(12,'ds64');u32(16,28);
      data.setBigUint64(20,BigInt(size+72),true);
      data.setBigUint64(28,BigInt(size),true);
      data.setBigUint64(36,BigInt(frames),true);
      u32(44,0);
    }
    const p=large?48:12;
    text(p,'fmt ');u32(p+4,16);u16(p+8,1);u16(p+10,2);
    u32(p+12,sampleRate);u32(p+16,sampleRate*6);u16(p+20,6);u16(p+22,24);
    text(p+24,'data');u32(p+28,large?0xffffffff:size);
    return new Uint8Array(data.buffer);
  }

  // Each scalar is a signed 24-bit little-endian sample. Nonfinite audio
  // becomes silence, finite overshoots saturate at the end of the range.
  function writePCM(bytes,pos,left,right,offset,length){
    for(let i=offset;i<offset+length;i++){
      const x=left[i],y=right[i];
      const l=Number.isFinite(x)?Math.min(8388607,Math.max(-8388608,Math.round(x*8388608))):0;
      const r=Number.isFinite(y)?Math.min(8388607,Math.max(-8388608,Math.round(y*8388608))):0;
      bytes[pos++]=l;bytes[pos++]=l>>8;bytes[pos++]=l>>16;
      bytes[pos++]=r;bytes[pos++]=r>>8;bytes[pos++]=r>>16;
    }
  }

  if(options.codecOnly)return {wavHeader,writePCM};

  function registerRecorder(){
    class StereoRecorder extends AudioWorkletProcessor{
      constructor(options){
        super();
        const {batch,end,slabs,startFrame}=options.processorOptions;
        this.gate=startFrame;
        this.batch=batch;this.end=end;
        this.frames=0;this.used=0;this.done=false;
        this.silence=new Float32Array(128);
        // The bounded pool absorbs short main-thread or disk
        // stalls. Only fully written slabs return to the real-time pool.
        this.spare=Array.from({length:end?1:slabs},()=>new Uint8Array(batch*6));
        this.port.onmessage=({data})=>{
          if(data==='stop')this.finish();
          else if(data==='dispose'){this.done=true;this.port.close();}
          else if(!this.done)this.spare.push(data);
        };
      }
      flush(){
        if(!this.used)return;
        const bytes=this.slab;
        this.slab=null;
        this.port.postMessage({bytes,used:this.used,frames:this.frames},[bytes.buffer]);
        this.used=0;
      }
      finish(error){
        if(this.done)return;
        this.done=true;
        if(!error)this.flush();
        this.port.postMessage({done:true,error,frames:this.frames});
      }
      process(inputs){
        if(this.done)return false;
        const l=inputs[0][0]??this.silence,r=inputs[0][1]??l;
        // A scheduled punch can fall anywhere inside a render quantum.
        // Trim both channels at the same sample, before PCM conversion.
        let first=0;
        if(!this.frames){
          if(this.gate!=null){
            first=this.gate-currentFrame;
            if(first>=l.length)return true;
            if(first<0){this.finish('Missed the scheduled downbeat. Press REC to retry.');return false;}
          }
          this.startFrame=currentFrame+first;
          this.port.postMessage({armed:true,startFrame:this.startFrame});
        }
        // A live browser can adjust the hardware clock by a render
        // quantum. Keep every delivered sample and report the new origin.
        // Packet counts are checked independently at the storage boundary.
        if(currentFrame+first!==this.startFrame+this.frames){
          if(this.end){this.finish('Discontinuous offline clock.');return false;}
          this.port.postMessage({correction:true,at:currentFrame,offset:this.frames});
          this.startFrame=currentFrame-this.frames;
        }
        const n=Math.min(l.length,this.end?this.end-currentFrame:Infinity);
        for(let i=first;i<n;){
          if(!this.slab&&!this.spare.length){
            // A finite offline context is paced by suspend/resume on the
            // host. Its message loop can remain asleep between suspends.
            if(this.end)this.spare.push(new Uint8Array(this.batch*6));
            else {this.finish('Recorder queue full. Recording interrupted.');return false;}
          }
          this.slab??=this.spare.pop();
          const k=Math.min(n-i,this.batch-this.used);
          writePCM(this.slab,this.used*6,l,r,i,k);
          this.frames+=k;this.used+=k;i+=k;
          if(this.used===this.batch)this.flush();
        }
        if(this.end&&currentFrame+n>=this.end)this.finish();
        return !this.done;
      }
    }
    registerProcessor('carbon-stereo-recorder',StereoRecorder);
  }

  // No permission prompt or cloud transfer. Keep the samples in a private
  // temporary file. Joining the finalized file and header uses Blob slices
  // and never seeks through or re-encodes the performance.
  async function openSink(){
    if(options.openSink){
      const sink=await options.openSink(sampleRate);
      if(sink)return sink;
    }
    const storage='storage' in options?options.storage:globalThis.navigator?.storage;
    if(!options.openSink&&storage?.getDirectory){
      let dir,name,writer;
      const unlink=async()=>{
        if(dir&&name)await dir.removeEntry(name).catch(()=>{});
      };
      try{
        const root=await storage.getDirectory();
        dir=await root.getDirectoryHandle('mleko-duplex',{create:true});
        name='pcm-'+crypto.randomUUID();
        const handle=await dir.getFileHandle(name,{create:true});
        if(handle.createWritable){
          writer=(await handle.createWritable()).getWriter();
          let sealed=false;
          return {
            storage:'opfs',
            append:bytes=>writer.write(bytes),
            async finish(){
              await writer.close();sealed=true;
              return handle.getFile();
            },
            async remove(){
              if(!sealed)await writer.abort().catch(()=>{});
              await unlink();
            }
          };
        }
        await unlink();
      }catch(e){
        await unlink();
        // An unavailable API can use immutable browser Blobs. A failing
        // drive or quota error must never silently change the destination.
        if(!['SecurityError','NotAllowedError','NotSupportedError'].includes(e.name))throw e;
      }
    }
    // Browser-managed immutable chunks for origins without writable OPFS.
    // Grouping bounds the number of slab references held by JavaScript.
    const groups=[],chunks=[];
    return {
      storage:'blob',
      append(bytes){
        chunks.push(new Blob([bytes]));
        if(chunks.length===64){groups.push(new Blob(chunks));chunks.length=0;}
      },
      finish(){return new Blob([...groups,...chunks]);},
      remove(){groups.length=chunks.length=0;}
    };
  }
  function detach(run){
    clearTimeout(run.timer);
    run.arming?.resolve();run.arming=null;
    const node=run.node;
    if(!node)return;
    run.node=null;
    try{source.disconnect(node);}catch(e){if(e.name!=='InvalidAccessError')throw e;}
    node.disconnect();
    node.onprocessorerror=null;
    node.port.onmessage=null;
    node.port.postMessage('dispose');
    node.port.close();
  }
  function abandon(run){
    active=null;
    detach(run);
    void run.sink?.remove();
  }
  function fail(run,reason){
    if(run!==active)return;
    error=reason?.name==='QuotaExceededError'?'Insufficient recording space. Recording interrupted.':
      reason.message||String(reason);
    status='error';
    run.arming?.reject(Error(error));run.arming=null;
    run.stop?.reject(Error(error));
    abandon(run);
    onChange();
  }

  // A retained file outlives the worklet. A download can hold a short pin
  // on the file across replacement or clear while its object URL is active.
  function retained(run,body){
    const {sink,frames,startFrame}=run;
    if(body.size!==6*frames)throw Error('Incomplete stereo recording.');
    const header=wavHeader(frames);
    const blob=new Blob([header,body],{type:'audio/wav'});
    let pins=1,retained=true;
    function pin(){
      if(!pins)throw Error('Recording has already been released.');
      pins++;
      let held=true;
      return ()=>{if(held){held=false;unpin();}};
    }
    function unpin(){if(!--pins)void sink.remove();}
    function release(){if(retained){retained=false;unpin();}}
    return {blob,frames,startFrame,endFrame:startFrame+frames,sampleRate,seconds:frames/sampleRate,
      corrections:run.corrections,id:sink.id,mode:'worklet',format:header.byteLength===80?'RF64':'RIFF',storage:sink.storage,pin,release};
  }
  async function finish(run){
    try{
      if(!run.frames)throw Error('No audio captured. Start a longer take.');
      detach(run);
      status='stopping';
      // Detaching the audio clock ends its watchdog. File close can also
      // hang, including when the last partial packet could not be flushed.
      run.timer=setTimeout(()=>fail(run,'Storage did not finish in time.'),options.closeTimeout??8000);
      const body=await run.sink.finish();
      clearTimeout(run.timer);
      if(active!==run)return;
      const next=retained(run,body);
      result?.release();
      result=next;active=null;status='ready';
      run.stop?.resolve(result);
      onChange(run.stop?undefined:result);
    }catch(e){fail(run,e);}
  }
  function append(run,{bytes,used,frames:total}){
    if(!Number.isSafeInteger(total)||!Number.isSafeInteger(used)||used<1||
       used*6>bytes.length||run.startFrame==null||total!==run.frames+used||
       (clock&&!clock.packet(run.frames,used,total)))
      throw Error('Discontinuous audio data.');
    options.onPCM?.(bytes.subarray(0,used*6),total,{startFrame:run.startFrame,corrections:run.corrections});
    const written=run.sink.append(bytes.subarray(0,used*6),{startFrame:run.startFrame,corrections:run.corrections});
    run.frames=total;
    const acknowledge=()=>{
      if(run!==active)return;
      run.committed=total;
      if(!offline&&run.node)run.node.port.postMessage(bytes,[bytes.buffer]);
    };
    if(written)written.then(acknowledge,e=>fail(run,e));
    else acknowledge();
    const now=performance.now();
    if(now-run.lastUpdate>=100){run.lastUpdate=now;onChange();}
  }

  async function prepare(){
    if(disposed||context.state==='closed')throw Error('Recorder is closed.');
    if(!context.audioWorklet||typeof AudioWorkletNode==='undefined')
      throw Error('Recording needs AudioWorklet. Open the file locally, on localhost or over HTTPS.');
    const cache=createCarbonRecorder.modules??=new WeakMap();
    if(!cache.has(context)){
      const text=writePCM.toString()+'\n('+registerRecorder.toString()+')();';
      // Chromium can reject blob:null worklet imports from a standalone file.
      const url=globalThis.location?.protocol==='file:'?
        'data:text/javascript;charset=utf-8,'+encodeURIComponent(text):
        URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      cache.set(context,context.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url)));
    }
    try{await cache.get(context);}
    catch{
      cache.delete(context);
      throw Error('AudioWorklet blocked. Allow local audio processors to record.');
    }
  }

  // Offline only. Never suspend the live device. Give storage time to
  // consume each four-second window before rendering the next one.
  function pace(run,frame,batch){
    if(frame>=context.length)return;
    context.suspend(frame/sampleRate).then(async()=>{
      try{
        // A suspension can round to the preceding render quantum. Do not
        // await a partial slab that has not been posted by the processor.
        const until=performance.now()+30000;
        while(run===active&&run.committed<frame-(run.startFrame??0)-batch){
          if(performance.now()>until)throw Error('Storage did not finish writing the offline take.');
          await new Promise(resolve=>setTimeout(resolve,1));
        }
        if(run===active)pace(run,frame+8*batch,batch);
      }finally{await context.resume();}
    }).catch(e=>fail(run,e));
  }
  function worklet(run){
    const batch=Math.ceil(sampleRate/((offline?2:8)*128))*128;
    const tap=run.node=new AudioWorkletNode(context,'carbon-stereo-recorder',{
      numberOfInputs:1,numberOfOutputs:0,channelCount:2,channelCountMode:'explicit',
      processorOptions:{batch,end:offline?context.length:0,slabs:options.openSink?64:24,startFrame:run.gate}
    });
    tap.onprocessorerror=()=>fail(run,'The audio recorder stopped unexpectedly.');
    tap.port.onmessage=({data})=>{
      if(active!==run)return;
      try{
        if(data.armed){
          if(!Number.isSafeInteger(data.startFrame)||data.startFrame<0||run.startFrame!=null||
             (run.gate!=null&&run.gate!==data.startFrame))
            throw Error('Invalid recording origin.');
          run.startFrame=data.startFrame;
          clearTimeout(run.timer);run.arming?.resolve();run.arming=null;
          return;
        }
        if(data.correction){
          if(!Number.isSafeInteger(data.at)||data.at<0||!Number.isSafeInteger(data.offset)||
             data.offset<run.frames||data.offset<=(run.corrections.at(-1)?.offset??0))
            throw Error('Invalid recorder clock adjustment.');
          run.corrections.push({at:data.at,offset:data.offset});
          return;
        }
        if(data.error)return fail(run,data.error);
        if(data.done){
          if(data.frames!==run.frames)throw Error('Incomplete take.');
          return finish(run);
        }
        append(run,data);
      }catch(e){fail(run,e);}
    };
    source.connect(tap);
    if(offline){pace(run,8*batch,batch);return;}
    return new Promise((resolve,reject)=>{
      run.arming={resolve,reject};
      run.timer=setTimeout(()=>fail(run,'No signal from audio device.'),4000);
    });
  }
  function state(){
    const row=active??result;
    const frames=row?.frames??0,startFrame=row?.startFrame??null;
    return {status,committed:active?.committed??0,mode:row?'worklet':'',frames,seconds:frames/sampleRate,sampleRate,error,
      storage:active?.sink?.storage??result?.storage??null,format:active?null:result?.format??null,
      startFrame,endFrame:startFrame==null?null:startFrame+frames,
      corrections:row?.corrections?.length??0,autoStopped:false,limitSeconds:null};
  }
  function clear(){
    if(active)return false;
    result?.release();
    status='idle';result=error=null;
    if(!disposed)onChange();
    return true;
  }
  async function start(startFrame){
    if(startFrame!=null&&(!Number.isSafeInteger(startFrame)||startFrame<0||
        (offline&&startFrame>=context.length)))throw Error('Invalid scheduled recording frame.');
    if(disposed||context.state==='closed')throw Error('Recorder is closed.');
    if(active)throw Error('Recorder is already busy.');
    const run=active={frames:0,committed:0,lastUpdate:0,corrections:[],gate:startFrame};
    error=null;status='starting';onChange();
    try{
      const resume=offline||context.state==='running'?null:context.resume();
      await Promise.all([resume,prepare()]);
      if(run!==active)return null;
      run.sink=await openSink();
      if(run!==active){void run.sink.remove();return null;}
      await worklet(run);
      if(run!==active)return null;
      status='recording';run.lastUpdate=performance.now();onChange();
      return state();
    }catch(e){
      if(run!==active&&status!=='error')return null;
      fail(run,e);
      throw Error(error??e.message);
    }
  }
  async function stop(){
    const run=active;
    if(status==='starting'){abandon(run);status=result?'ready':'idle';onChange();return null;}
    if(status==='error')throw Error(error);
    if(!run)return result;
    if(run.stop)return run.stop.promise;
    const task=run.stop={};
    task.promise=new Promise((resolve,reject)=>{task.resolve=resolve;task.reject=reject;});
    status='stopping';
    if(run.node){
      run.timer=setTimeout(()=>fail(run,'Audio clock stopped before the recorder could finish.'),4000);
      // A finite offline render flushes at its exact source length.
      if(!offline||context.state!=='closed')run.node.port.postMessage('stop');
    }
    onChange();
    return task.promise;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(active){
      active.stop?.reject(Error('Recorder closed.'));
      abandon(active);
    }
    clear();
  }
  function positionAt(frame){
    const row=active;
    if(row?.startFrame==null)return 0;
    let offset=frame-row.startFrame;
    for(const correction of row.corrections){
      if(frame<correction.at)return Math.max(0,Math.min(offset,correction.offset-1));
      offset=frame-correction.at+correction.offset;
    }
    return Math.max(0,offset);
  }
  return {start,stop,prepare,positionAt,get state(){return state();},clear,dispose,wavHeader};
}
