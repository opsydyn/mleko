// Record only the protected stereo programme. The recorder has no connection
// to the phones bus, permission request, resampling or microphone input.
export function createCarbonRecorder(context,source,onChange=()=>{}){
  const sampleRate=context.sampleRate;
  const limit=Math.min(sampleRate*900,Math.floor((256*1024*1024-44)/6));
  const offline=typeof context.startRendering==='function';
  let status='idle',mode='',error=null,frames=0,autoStopped=false;
  let node=null,pieces=[],result=null,disposed=false,generation=0;
  let stopping,timer,lastUpdate=0,arming;

  function wavHeader(count){
    const header=new DataView(new ArrayBuffer(44));
    const tag=(i,name)=>{for(const c of name)header.setUint8(i++,c.charCodeAt(0));};
    const u16=(i,n)=>header.setUint16(i,n,true),u32=(i,n)=>header.setUint32(i,n,true);
    tag(0,'RIFF');u32(4,36+count*6);tag(8,'WAVEfmt ');u32(16,16);
    u16(20,1);u16(22,2);u32(24,sampleRate);u32(28,sampleRate*6);
    u16(32,6);u16(34,24);tag(36,'data');u32(40,count*6);
    return header;
  }
  // One stereo frame = six bytes little endian. Use the entire signed
  // interval, saturate peaks and encode any nonfinite sample as silence.
  function writePCM(bytes,pos,left,right,offset,length){
    for(let i=offset;i<offset+length;i++){
      const x=left[i],y=right[i];
      const l=Number.isFinite(x)?Math.min(8388607,Math.max(-8388608,Math.round(x*8388608))):0;
      const r=Number.isFinite(y)?Math.min(8388607,Math.max(-8388608,Math.round(y*8388608))):0;
      bytes[pos++]=l;bytes[pos++]=l>>8;bytes[pos++]=l>>16;
      bytes[pos++]=r;bytes[pos++]=r>>8;bytes[pos++]=r>>16;
    }
  }

  function registerRecorder(){
    class StereoRecorder extends AudioWorkletProcessor{
      constructor(options){
        super();
        const {batch,limit,end}=options.processorOptions;
        this.batch=batch;this.limit=limit;this.end=end;
        this.frames=0;this.used=0;this.done=false;this.arming=!end;
        this.silence=new Float32Array(128);
        // Three seconds of transferable slabs absorb short main-thread
        // stalls. Never extend the live queue or silently skip a block.
        this.spare=Array.from({length:end?1:24},()=>new Uint8Array(batch*6));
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
        this.port.postMessage({done:true,error,frames:this.frames,full:this.frames===this.limit});
      }
      process(inputs){
        if(this.done)return false;
        const l=inputs[0][0]??this.silence,r=inputs[0][1]??l;
        // The graph's wall-clock estimate can shift by a quantum when the
        // output device catches up. Count delivered samples and validate
        // cumulative offsets on every packet instead of trusting timestamps.
        if(this.arming){
          this.arming=false;
          this.port.postMessage({armed:true});
        }
        const n=Math.min(l.length,this.limit-this.frames,this.end?this.end-currentFrame:Infinity);
        for(let i=0;i<n;){
          if(!this.slab&&!this.spare.length){
            // A finite offline render runs faster than messages can return.
            if(this.end)this.spare.push(new Uint8Array(this.batch*6));
            else {this.finish('Recorder queue full. Take discarded.');return false;}
          }
          this.slab??=this.spare.pop();
          const k=Math.min(n-i,this.batch-this.used);
          writePCM(this.slab,this.used*6,l,r,i,k);
          this.frames+=k;this.used+=k;i+=k;
          if(this.used===this.batch)this.flush();
        }
        if(this.frames===this.limit||this.end&&currentFrame+n>=this.end)this.finish();
        return !this.done;
      }
    }
    registerProcessor('carbon-stereo-recorder',StereoRecorder);
  }

  function release(){
    clearTimeout(timer);
    pieces=[];
    arming?.resolve();arming=null;
    if(!node)return;
    try{source.disconnect(node);}catch(e){if(e.name!=='InvalidAccessError')throw e;}
    node.disconnect();
    node.onprocessorerror=null;
    node.port.onmessage=null;
    node.port.postMessage('dispose');
    node.port.close();
    node=null;
  }
  function fail(reason){
    if(arming){arming.reject(Error(reason.message||String(reason)));arming=null;}
    const pending=stopping;
    stopping=null;
    release();status='error';error=reason.message||String(reason);
    pending?.reject(Error(error));
    onChange();
  }
  function finish(full){
    if(!frames)return fail('No audio captured. Start a longer take.');
    // Assemble immutable Blob chunks, never a second full-size PCM array.
    const blob=new Blob([wavHeader(frames),...pieces],{type:'audio/wav'});
    result={blob,frames,seconds:frames/sampleRate,sampleRate,mode};
    const pending=stopping;
    stopping=null;
    release();status='ready';autoStopped=!!full;
    pending?.resolve(result);
    onChange(pending?undefined:result);
  }
  function append(bytes,used,total){
    if(total!==frames+used||total>limit||used<1||used*6>bytes.length)
      throw Error('Discontinuous audio data. Take discarded.');
    pieces.push(new Blob([bytes.subarray(0,used*6)]));
    frames=total;
    const now=performance.now();
    if(now-lastUpdate>=100){lastUpdate=now;onChange();}
  }

  async function prepare(){
    const cache=createCarbonRecorder.modules??=new WeakMap();
    if(!cache.has(context)){
      const text=writePCM.toString()+'\n('+registerRecorder.toString()+')();';
      const url=URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      cache.set(context,context.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url)));
    }
    try{await cache.get(context);}
    catch{
      cache.delete(context);
      throw Error('AudioWorklet blocked. Allow local audio processors to record.');
    }
  }
  function worklet(){
    const batch=Math.ceil(sampleRate/(8*128))*128;
    mode='worklet';
    const tap=node=new AudioWorkletNode(context,'carbon-stereo-recorder',{
      numberOfInputs:1,numberOfOutputs:0,channelCount:2,channelCountMode:'explicit',
      processorOptions:{batch,limit,end:offline?context.length:0}
    });
    tap.onprocessorerror=()=>{if(node===tap)fail('The audio recorder stopped unexpectedly.');};
    tap.port.onmessage=({data})=>{
      if(node!==tap)return;
      try{
        if(data.armed){
          clearTimeout(timer);arming?.resolve();arming=null;
          return;
        }
        if(data.error)return fail(data.error);
        if(data.done){
          if(data.frames!==frames)throw Error('Incomplete take. Recording discarded.');
          return finish(data.full);
        }
        append(data.bytes,data.used,data.frames);
        // Blob construction snapshots the bytes before their reuse.
        if(!offline&&node===tap)tap.port.postMessage(data.bytes,[data.bytes.buffer]);
      }catch(e){fail(e);}
    };
    source.connect(tap);
    if(!offline)return new Promise((resolve,reject)=>{
      arming={resolve,reject};
      timer=setTimeout(()=>{if(arming)fail('No signal from audio device.');},4000);
    });
  }
  function state(){
    return {status,mode,frames,seconds:frames/sampleRate,sampleRate,error,
      autoStopped,limitSeconds:limit/sampleRate};
  }
  function clear(){
    if(node||status==='starting')return false;
    frames=lastUpdate=0;status='idle';mode='';autoStopped=false;error=result=null;
    if(!disposed)onChange();
    return true;
  }
  async function start(){
    if(disposed||context.state==='closed')throw Error('Recorder is closed.');
    if(node||status==='starting')throw Error('Recorder is already busy.');
    const ticket=++generation;
    result=error=null;frames=0;mode='';autoStopped=false;status='starting';onChange();
    try{
      // ScriptProcessor and analyser snapshots cannot guarantee continuous
      // stereo capture. Unsupported contexts can still play existing takes.
      if(!context.audioWorklet||typeof AudioWorkletNode==='undefined')
        throw Error('Recording needs AudioWorklet. Open the file locally, on localhost or over HTTPS.');
      const resume=offline||context.state==='running'?null:context.resume();
      await Promise.all([resume,prepare()]);
      if(ticket!==generation)return null;
      await worklet();
      if(ticket!==generation)return null;
      status='recording';lastUpdate=performance.now();onChange();
      return state();
    }catch(e){
      if(ticket!==generation)return null;
      if(status!=='error')fail(e);
      throw e;
    }
  }
  async function stop(){
    if(status==='starting'){generation++;release();status='idle';clear();return null;}
    if(status==='error')throw Error(error);
    if(stopping)return stopping.promise;
    if(!node)return result;
    const task={};
    task.promise=new Promise((resolve,reject)=>{task.resolve=resolve;task.reject=reject;});
    stopping=task;status='stopping';
    timer=setTimeout(()=>{if(stopping===task)fail('Audio clock stopped before the recorder could finish.');},4000);
    // Offline rendering flushes its final packet at the exact source
    // length, before the worklet stops receiving messages.
    if(!offline||context.state!=='closed')node.port.postMessage('stop');
    onChange();
    return task.promise;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;generation++;
    stopping?.reject(Error('Recorder closed.'));
    stopping=null;release();status='idle';clear();
  }
  return {start,stop,get state(){return state();},clear,dispose};
}
