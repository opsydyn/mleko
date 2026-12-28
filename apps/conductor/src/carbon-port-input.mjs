// Device identities stay in this document. The compiler deals only in
// channel/number pairs and OSC paths. No MIDI output or SysEx is requested.
export function createPortInput({receive,reset,update,timed=false,env=globalThis}){
  let access,input,selected='',stream,ready=false,port=null,epoch=0,waiting=false;
  let midiMessage='',oscMessage='',disposed=false;
  const devices=()=>Array.from(access?.inputs.values()??[]).filter(v=>v.state!=='disconnected');
  function packet(event){
    if(!input||event.currentTarget!==input)return;
    const d=event.data;
    if(d?.length!==3 || d[1]>127 || d[2]>127)return;
    const status=d[0]>>4;
    if(status!==8 && status!==9 && status!==11)return;
    receive({kind:status===11?'cc':'note',channel:1+(d[0]&15),number:d[1]},
      status===8?0:d[2]/127,...(timed?[event.timeStamp]:[]));
  }
  function detach(){
    const old=input;
    input=null;
    if(old){
      old.removeEventListener('midimessage',packet);
      old.close?.().catch(()=>{});
    }
    reset('midi');
  }
  function select(id){
    if(input?.id===id && input.state!=='disconnected')return;
    detach();
    selected=id;
    input=devices().find(d=>d.id===id)??null;
    if(input){
      input.addEventListener('midimessage',packet);
      const chosen=input;
      input.open?.().catch(()=>{
        if(input!==chosen)return;
        detach();selected='';midiMessage='Could not open this MIDI input';update();
      });
    }
    midiMessage=input?'Listening':selected?'Input disconnected':'Choose a MIDI input';
    update();
  }
  function changed(){
    const list=devices();
    if(input && !list.includes(input)){
      detach();
      selected='';
      midiMessage='Input disconnected';
    }
    update();
  }
  function stopMidi(){
    ++epoch;waiting=false;
    access?.removeEventListener('statechange',changed);
    access=null;selected='';detach();midiMessage='';update();
  }
  async function midi(){
    if(disposed)return false;
    if(access||waiting){stopMidi();return false;}
    if(!env.navigator?.requestMIDIAccess){
      midiMessage='Web MIDI unavailable · Use a supported secure browser';update();return false;
    }
    const token=++epoch;
    waiting=true;midiMessage='Requesting access';update();
    try{
      const granted=await env.navigator.requestMIDIAccess({sysex:false});
      if(disposed||token!==epoch)return false;
      waiting=false;
      access=granted;
      access.addEventListener('statechange',changed);
      const list=devices();
      if(list.length===1)select(list[0].id);
      else{midiMessage=list.length?'Choose a MIDI input':'No MIDI inputs detected';update();}
      return true;
    }catch{
      if(token===epoch){stopMidi();midiMessage='MIDI access unavailable or denied';update();}
      return false;
    }
  }
  function stopOsc(){
    stream?.close();stream=null;ready=false;port=null;
    oscMessage='';reset('osc');update();
  }
  function osc(){
    if(disposed)return false;
    if(stream){stopOsc();return false;}
    if(env.location?.protocol!=='http:'||env.location.hostname!=='127.0.0.1'||!env.EventSource){
      oscMessage='Open Port from the local OSC bridge';update();return false;
    }
    oscMessage='Connecting';update();
    try{
      const socket=stream=new env.EventSource('/osc');
      socket.addEventListener('ready',event=>{
        if(socket!==stream)return;
        try{
          const n=JSON.parse(event.data).udpPort;
          if(!Number.isInteger(n)||n<1||n>65535)return;
          port=n;ready=true;oscMessage='127.0.0.1 · UDP '+n;update();
        }catch{}
      });
      socket.onmessage=event=>{
        if(socket!==stream||!ready||event.data.length>256)return;
        let msg;
        try{msg=JSON.parse(event.data);}catch{return;}
        if(!msg||typeof msg.path!=='string'||msg.path.length>64||
           !/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(msg.path)||!Number.isFinite(msg.value))return;
        receive({kind:'osc',path:msg.path},msg.value,...(timed?[event.timeStamp]:[]));
      };
      socket.onerror=()=>{
        if(socket!==stream)return;
        stopOsc();oscMessage='Bridge unavailable · Reconnect OSC';update();
      };
      return true;
    }catch{stopOsc();oscMessage='Cannot open OSC bridge';update();return false;}
  }
  function read(){
    return {inputs:devices().map(d=>({id:d.id,name:d.name||d.manufacturer||'MIDI input'})),
      selected,enabled:!!access,waiting,midiMessage,oscMessage,connected:!!stream,ready,port};
  }
  return {midi,select,osc,read,disconnect(){stopMidi();stopOsc();},
    dispose(){disposed=true;stopMidi();stopOsc();}};
}

// Only rising edges launch buttons. Continuous input is coalesced per
// destination so a fast hardware stream cannot flood the audio graph.
export function createPortRouter({core,plan,allowed,level,apply,signal,learned,capture,
  now=()=>performance.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}){
  let last,signature,learning=false,pickup=true,muted=false,closed=false;
  const routes=new Map(),latches=new Map(),queue=new Map(),sent=new Map();
  const protocol=b=>b.kind==='osc'?'osc':'midi';
  const address=b=>b.kind==='osc'?b.path:b.kind+' '+b.channel+' '+b.number;
  function cancelVisuals(name){
    for(const [target,row] of queue)if((!name||target===name)&&core.projectionTargets.includes(target)){
      cancel(row.timer);
      queue.delete(target);
    }
  }
  function reset(bus,keepHeld=false){
    for(const [key,state] of latches)if((!bus||bus===state.bus)&&!(keepHeld&&state.down))latches.delete(key);
    for(const [target,row] of queue)if(!bus||row.bus===bus){cancel(row.timer);queue.delete(target);}
    if(!bus)sent.clear();
  }
  function sync(){
    const next=plan();
    if(next===last)return;
    last=next;
    const fingerprint=JSON.stringify(next.controls??[]);
    if(signature===fingerprint)return;
    reset(null,true);
    routes.clear();
    signature=fingerprint;
    next.controls?.forEach((b,i)=>routes.set(address(b),i));
    for(const key of latches.keys())if(!routes.has(key))latches.delete(key);
  }
  function dispatch(target,value,bus){
    const delay=/\.(speed|pitch)$/.test(target)?160:/\.(vocals|drums|harmony|sub)$/.test(target)?60:16;
    const clock=now();
    const wait=(sent.get(target)??-Infinity)+delay-clock;
    const prior=queue.get(target);
    if(prior){prior.value=value;prior.bus=bus;return;}
    if(wait<=0){sent.set(target,clock);apply(target,value,bus);return;}
    const pending={value,bus};
    pending.timer=schedule(()=>{
      sync();
      if(!queue.delete(target)||muted||learning||closed||!allowed())return;
      sent.set(target,now());apply(target,pending.value,pending.bus);
    },wait);
    queue.set(target,pending);
  }
  function receive(binding,raw,stamp){
    if(closed||!Number.isFinite(raw))return;
    sync();
    const key=address(binding),bus=protocol(binding);
    let status='Unassigned';
    const i=routes.get(key);
    if(learning||muted){
      // A repeated pad press must not retrigger when bypass or Learn ends.
      if(i!==undefined){
        const {trigger,value}=core.control(last,i,raw);
        if(trigger)latches.set(key,{bus,down:value===1});
      }
      if(muted){signal(binding,raw,'Bypass');return;}
      if(binding.kind==='note'&&raw<=0)return;
      learning=false;
      learned(binding);
      signal(binding,raw,'Captured');
      return;
    }
    if(i===undefined){
      signal(binding,raw,status);
      return;
    }
    const {target,trigger,value}=core.control(last,i,raw);
    const s=latches.get(key)??{bus};
    latches.set(key,s);
    if(!allowed()){
      if(trigger)s.down=value===1;
      else latches.delete(key);
      signal(binding,raw,'Held');
      return;
    }
    status=target;
    if(trigger){
      const fire=value===1&&!s.down;
      s.down=value===1;
      if(fire)apply(target,1,bus);
    }else{
      // Once the mouse or another surface moves an acquired control, arm
      // pickup again. Finite levels denote real fader/knob positions.
      const current=binding.kind==='cc'&&pickup?level(target):undefined;
      if(Number.isFinite(current)&&!queue.has(target)&&Math.abs(current-s.applied)>.02)s.caught=false;
      if(Number.isFinite(current)&&!s.caught){
        const delta=value-current;
        s.caught=Math.abs(delta)<=1.5/127||delta*(s.previous-current)<=0;
        s.previous=value;
        if(!s.caught){signal(binding,raw,delta>0?'Pickup ↓':'Pickup ↑');return;}
      }
      s.previous=value;
      s.applied=value;
      // Record all admitted samples. Only live monitoring is coalesced.
      capture?.(target,value,bus,stamp);
      dispatch(target,value,bus);
    }
    signal(binding,raw,status);
  }
  function flush(){
    sync();
    for(const [target,row] of queue){
      cancel(row.timer);
      queue.delete(target);
      if(!closed&&!muted&&!learning&&allowed()){
        sent.set(target,now());apply(target,row.value,row.bus);
      }
    }
  }
  return {receive,reset,sync,cancelVisuals,flush,
    learn(value){reset(null,true);learning=!!value;},
    pickup(value){reset(null,true);pickup=!!value;},
    bypass(value){reset(null,true);muted=!!value;learning=false;},
    get state(){return {learning,pickup,muted};},
    dispose(){closed=true;reset();}};
}
