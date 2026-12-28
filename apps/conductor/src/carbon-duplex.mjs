// The scheduler owns musical time. The worklet owns the recorded sample
// range. Keep the two in integer AudioContext frames until STOP tells us
// which part of the projected clock actually made it onto the recording.
export function createDuplexMap(clock,rate,source){
  function log(){
    const pages=[],width=4096;
    let length=0;
    function put(frame,x,y){
      const page=Math.floor(length/width),i=(length%width)*3;
      const data=pages[page]??=new Float64Array(width*3);
      data[i]=frame;data[i+1]=x;data[i+2]=y;
      length++;
    }
    const at=i=>pages[Math.floor(i/width)][3*(i%width)];
    const all=()=>{
      const out=new Float64Array(length*3);
      for(let i=0;i<length;i+=width)
        out.set(pages[i/width].subarray(0,3*Math.min(length-i,width)),3*i);
      return out;
    };
    return {put,all,truncate(frame){while(length&&at(length-1)>=frame)length--;}};
  }
  const map=log(),events=log(),held=new Map();
  function point(at,beat,jump=false){
    const frame=clock.offset(0,rate,Math.max(0,at));
    map.truncate(frame);
    map.put(frame,Math.max(0,Math.min(1e6,beat)),jump?1:0);
  }
  function move(at,id,value){
    events.put(clock.offset(0,rate,Math.max(0,at)),id,value);
  }
  function finish({startFrame,frames,sampleRate,corrections=[]},cinema){
    if(rate!==sampleRate||!Number.isSafeInteger(startFrame)||!Number.isSafeInteger(frames)||frames<1)
      throw Error('The take has no valid audio clock.');
    const raw=map.all();
    if(!raw.length)throw Error('Missing take clock.');
    function after(t){
      let lo=0,hi=raw.length/3;
      while(lo<hi){
        const mid=Math.floor((lo+hi)/2);
        if(raw[3*mid]<=t)lo=mid+1;else hi=mid;
      }
      return lo*3;
    }
    function at(t){
      const i=Math.max(0,after(t)-3);
      if(t<=raw[i]||i+3>=raw.length||raw[i+5])return raw[i+1];
      return raw[i+1]+(raw[i+4]-raw[i+1])*((t-raw[i])/(raw[i+3]-raw[i]));
    }
    // Clip each constant-offset stretch independently. A clock correction
    // must not stretch earlier PCM, interpolate a seek or shift all later cues.
    const anchors=log();
    const pieces=[{at:startFrame,offset:0},...corrections];
    const queued=events.all(),order=[];
    for(let n=0;n<pieces.length;n++){
      const piece=pieces[n],start=piece.at,origin=piece.offset;
      const last=(pieces[n+1]?.offset??frames+1)-1;
      const end=start+last-origin;
      anchors.put(origin,at(start),n?1:0);
      let i=after(start);
      while(i<raw.length&&raw[i]<=end){
        anchors.put(origin+raw[i]-start,raw[i+1],raw[i+2]);
        i+=3;
      }
      if(end>start&&raw[i-3]!==end)anchors.put(last,at(end),0);
    }
    // MIDI and OSC messages can interleave. A timestamp inside a skipped
    // hardware interval resolves to the nearest preceding delivered sample.
    function position(t){
      let lo=0,hi=pieces.length;
      while(lo+1<hi){
        const mid=Math.floor((lo+hi)/2);
        if(pieces[mid].at<=t)lo=mid;else hi=mid;
      }
      const p=pieces[lo];
      return Math.min((pieces[lo+1]?.offset??Infinity)-1,p.offset+t-p.at);
    }
    for(let j=0;j<queued.length;j+=3){
      const frame=position(queued[j]);
      if(frame>=0&&frame<frames){queued[j]=frame;order.push(j);}
    }
    order.sort((a,b)=>queued[a]-queued[b]);
    const moves=new Float64Array((held.size+order.length)*3);
    let cursor=0;
    for(const [id,value] of held){
      moves[cursor++]=0;moves[cursor++]=id;moves[cursor++]=value;
    }
    for(let j=0;j<order.length;j++){
      const n=order[j];
      moves[cursor++]=queued[n];
      moves[cursor++]=queued[n+1];
      moves[cursor++]=queued[n+2];
    }
    const record={source,anchors:anchors.all(),moves};
    if(cinema)record.cinema=cinema.finish(position,frames);
    return record;
  }
  return {point,move,finish,initial(id,value){held.set(id,value);}};
}

// The take is frozen against its pre-punch score. A separately editable
// copy of the gesture pass is committed to the current .mleko score. Reading
// live overrides by sample frame preserves different laps of the same loop.
export function createDuplexReader(engine,record,frames){
  const plan=engine.carbon.check(record.source);
  if(!plan.ok)throw Error(plan.message);
  const position=engine.sync.timeline(record.anchors,frames);
  const names=engine.carbon.gestureTargets(plan),moves=record.moves??[];
  const lanes=names.map(()=>[]);
  for(let i=0;i<moves.length;i+=3){
    const at=moves[i],lane=lanes[moves[i+1]],value=moves[i+2];
    if(lane.length&&lane.at(-3)===at)lane[lane.length-2]=value;
    else lane.push(at,value,1);
  }
  const overrides=[];
  for(const [id,lane] of lanes.entries()){
    if(!lane.length)continue;
    const first=lane[0];
    const rows=new Float64Array(lane.length+(first?3:0));
    rows.set(lane,first?3:0);
    overrides.push({name:names[id],first,level:engine.sync.timeline(rows,frames)});
  }
  return frame=>{
    const beat=position(frame),values=engine.carbon.gestureFrame(plan,beat);
    for(const lane of overrides)if(frame>=lane.first)values[lane.name]=lane.level(frame);
    return {plan,beat,values,frame};
  };
}

// Read small PCM windows directly, including RF64 in browsers whose media
// decoder understands only RIFF. Audio and visuals share one launch time.
// The master remains the sole route to the listener.
export function createDuplexPlayback(context,master,clock,take,ended){
  const {blob,sampleRate:rate,frames}=take;
  const header=blob.size-frames*6;
  if(header!==44&&header!==80)throw Error('Invalid stereo take length');
  const sources=new Set();
  let stopped=false,launch=Infinity,next=0,origin=0,timer,pumping=false;
  const frame=()=>Math.min(frames,origin+Math.max(0,Number.isFinite(launch)?
    clock.offset(0,rate,Math.max(0,context.currentTime-launch)):0));
  function stop(){
    stopped=true;
    clearInterval(timer);
    for(const node of sources){
      node.onended=null;
      try{node.stop();}catch{}
      node.disconnect();
    }
    sources.clear();
  }
  async function fill(){
    if(pumping||stopped)return;
    pumping=true;
    try{
      while(!stopped&&next<frames&&next-frame()<rate*2){
        const first=next,count=Math.min(Math.floor(rate/2),frames-first);
        const block=await blob.slice(header+first*6,header+(first+count)*6).arrayBuffer();
        if(stopped)return;
        if(block.byteLength!==count*6)throw Error('Incomplete stereo recording.');
        const bytes=new DataView(block),buffer=context.createBuffer(2,count,rate);
        for(let side=0;side<2;side++){
          const samples=buffer.getChannelData(side);
          for(let i=0,k=side*3;i<count;i++,k+=6)
            samples[i]=(bytes.getUint16(k,true)+(bytes.getInt8(k+2)<<16))/8388608;
        }
        if(!Number.isFinite(launch))launch=context.currentTime+.065;
        const at=launch+(first-origin)/rate;
        if(at<context.currentTime)throw Error('Take playback stopped because storage could not keep up.');
        const node=context.createBufferSource();
        node.buffer=buffer;
        node.connect(master);
        sources.add(node);
        next+=count;
        node.onended=()=>{
          sources.delete(node);node.disconnect();
          if(!stopped&&first+count===frames){stop();ended();}
        };
        node.start(at);
      }
    }finally{pumping=false;}
  }
  async function play(start=0){
    origin=next=Math.max(0,Math.min(frames-1,Math.round(start)));
    await context.resume();
    if(stopped)return;
    await fill();
    if(!stopped)timer=setInterval(()=>fill().catch(e=>{if(!stopped){stop();ended(e);}}),125);
  }
  return {play,frame,stop,get queued(){return sources.size;}};
}
