// Port keeps device permission and routing local to this window. One output
// context carries both the master and the optional 3/4 headphone assignment.
// Enumeration is explicit. Never ask for a microphone to unlock device names.
export function createPortAudio(context, phones, notify=()=>{}) {
  const media=globalThis.navigator?.mediaDevices;
  const supported=typeof context.setSinkId==='function';
  const canChoose=supported && typeof media?.selectAudioOutput==='function';
  const channels=()=>context.destination.maxChannelCount || context.destination.channelCount;
  const sink=fallback=>typeof context.sinkId==='string'?context.sinkId:fallback;
  const system='System default';
  let id=sink(''), names=new Map([['',system]]), missing=false, capacity=channels();
  let message=supported?'Choose a permitted output or scan for devices.':'Use system audio settings to change output.';
  let busy=false, moving=false, disposed=false, scanned=false, changed=false;
  function read(){
    const label=missing?'Output unavailable':names.get(id)??'Selected output';
    const devices=Array.from(names,([id,label])=>({id,label}));
    if(!names.has(id))devices.push({id,label});
    const times=[context.baseLatency,context.outputLatency].filter(n=>Number.isFinite(n)&&n>=0);
    return {supported,canChoose,busy,devices,id,label,message,channels:channels(),
      sampleRate:context.sampleRate,latency:times.length?1000*times.reduce((a,b)=>a+b,0):null};
  }
  function report(error){
    switch(error?.name){
      case 'NotAllowedError':case 'SecurityError':return 'Output permission denied. Check browser permissions.';
      case 'NotFoundError':return 'Output not found. Scan for available devices.';
      case 'InvalidStateError':return 'Use the output chooser in the active window.';
      case 'AbortError':return 'Output selection cancelled.';
      default:return 'Could not change output. Check your audio device.';
    }
  }
  async function run(task){
    if(disposed||busy)return false;
    busy=true;
    notify();
    try{
      return await task() && !disposed;
    }catch(error){
      message=report(error);
      return false;
    }finally{
      busy=false;
      if(!disposed){
        notify(message);
        if(changed){
          changed=false;
          if(scanned)refresh();
        }
      }
    }
  }
  function refresh(){
    return run(async()=>{
      if(!supported || typeof media?.enumerateDevices!=='function'){
        message='Use system audio settings to choose an output.';
        return false;
      }
      scanned=true;
      const list=await media.enumerateDevices();
      if(disposed)return false;
      const next=new Map([['',system]]);
      for(const d of list){
        if(d.kind!=='audiooutput'||!d.deviceId||d.deviceId==='default'||next.has(d.deviceId))continue;
        next.set(d.deviceId,d.label?.trim()||names.get(d.deviceId)||'Output '+next.size);
      }
      const active=sink(id);
      // The list can shrink on unplug or revocation. Never choose a different
      // endpoint implicitly or restore cue automatically on reconnect.
      const lost=active!==''&&!next.has(active);
      if(active!==id || capacity!==channels() || lost&&!missing)phones.outputChanged();
      id=active;names=next;missing=lost;capacity=channels();
      message=lost?'Output unavailable. Check MAIN and choose an output.':
        next.size===1?'Only the system default is visible.':'Available outputs updated.';
      return true;
    });
  }
  async function switchTo(next,label){
    if(disposed || !supported || typeof next!=='string')return false;
    if(next===id && !missing){
      if(label)names.set(next,label);
      message='Output already selected.';
      return true;
    }
    moving=true;
    try{
      phones.outputChanged(true);
      await context.setSinkId(next);
      if(disposed)return false;
      id=sink(next);
      if(id!==next)throw new Error('Sink mismatch');
      names.set(id,label||names.get(id)||'Selected output');
      missing=false;
      message='MAIN active. Check outputs before enabling phones.';
      return true;
    }catch(error){
      // A rejected attempt leaves the previous sink selected. Keep private
      // monitoring disarmed if the driver failed mid-switch.
      id=sink(id);
      message=report(error)+' MAIN only.';
      return false;
    }finally{
      if(!disposed)phones.outputChanged();
      capacity=channels();
      moving=false;
    }
  }
  function select(next){
    return run(async()=>{
      if(!supported||!names.has(next)){
        message='Choose a listed output or scan again.';
        return false;
      }
      return switchTo(next,names.get(next));
    });
  }
  function choose(){
    return run(async()=>{
      if(!canChoose){
        message='The browser picker is unavailable. Use a listed output or system settings.';
        return false;
      }
      // Invoke the chooser in the original click task to retain activation.
      const picked=await media.selectAudioOutput();
      if(disposed)return false;
      if(picked?.kind!=='audiooutput'||!picked.deviceId)throw new Error('Invalid output');
      const next=picked.deviceId==='default'?'':picked.deviceId;
      return switchTo(next,next?picked.label?.trim():system);
    });
  }
  function sinkChanged(){
    if(disposed||moving)return;
    const active=sink(id);
    if(active===id && capacity===channels())return;
    phones.outputChanged();
    id=active;capacity=channels();missing=false;
    message='Audio output changed. Check MAIN before enabling phones.';
    notify(message);
  }
  function devicesChanged(){
    if(disposed)return;
    if(!moving){
      // A default endpoint can move without changing its logical sink ID.
      phones.outputChanged();
      id=sink(id);capacity=channels();
      message='Audio devices changed. Check MAIN before enabling phones.';
      notify(message);
    }
    if(!scanned)return;
    if(busy)changed=true;
    else refresh();
  }
  context.addEventListener?.('sinkchange',sinkChanged);
  media?.addEventListener?.('devicechange',devicesChanged);
  function dispose(){
    if(disposed)return;
    disposed=true;
    media?.removeEventListener?.('devicechange',devicesChanged);
    context.removeEventListener?.('sinkchange',sinkChanged);
    if(moving)phones.outputChanged();
    names.clear();
  }
  return Object.freeze({read,refresh,choose,select,dispose});
}
