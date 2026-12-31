import {createCarbonStretch} from '../../src/carbon-stretch.mjs';
const rate=48000;

// A matched phrase has one relative time per beat boundary on each deck.
// WSOLA must never receive an out-of-range speed as a seek or loop wrap.
export function lockPlan(row){
  const a=row.mix.ticks,b=row.ref.ticks;
  if(!a||!b||a.length!==b.length||a.length<2)return {reason:'No common beat grid'};
  if(a[0]!==0||b[0]!==0||![row.mix,row.ref].every(cue=>
    Number.isFinite(cue.duration)&&Math.abs(cue.duration-cue.ticks.at(-1))<1e-6))
    return {reason:'Incomplete beat grid'};
  for(let i=1;i<a.length;i++){
    const step=a[i]-a[i-1],speed=(b[i]-b[i-1])/step;
    if(!(step>0&&speed>=.25&&speed<=2.25))return {reason:'Outside stretch range'};
  }
  const duration=row.mix.duration;
  return {duration,sourceAt(t){
    let i=1;
    while(i<a.length-1&&t>a[i])i++;
    return b[i-1]+(b[i]-b[i-1])*(t-a[i-1])/(a[i]-a[i-1]);
  }};
}

export async function carbon(binary){
  const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
  w.__wasm_call_ctors?.();
  const blocks=[];
  const refresh=()=>{
    for(const b of blocks)if(b.view?.buffer!==w.memory.buffer)b.view=new b.Type(w.memory.buffer,b.ptr,b.size);
  };
  const reserve=(Type,size)=>{
    const ptr=w.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
    if(!ptr)throw Error('Carbon allocation failed');
    const b={ptr,size,Type};blocks.push(b);refresh();return b;
  };
  return createCarbonStretch(w,reserve,refresh);
}

async function to48(song,cue){
  const start=Math.round(cue.at*song.rate),n=Math.round(cue.duration*song.rate);
  const channels=[song.left,song.right].map(lane=>lane.subarray(start,start+n));
  if(song.rate===rate)return {length:channels[0].length,sampleRate:rate,numberOfChannels:2,getChannelData:i=>channels[i]};
  const offline=new OfflineAudioContext(2,Math.round(cue.duration*rate),rate);
  const src=offline.createBufferSource();
  src.buffer=offline.createBuffer(2,n,song.rate);
  channels.forEach((pcm,i)=>src.buffer.copyToChannel(pcm,i));
  src.connect(offline.destination);src.start();
  return offline.startRendering();
}

export async function renderReference(attach,song,row,plan,cancelled=()=>false){
  const input=await to48(song,row.ref);
  if(cancelled())return null;
  const voice=attach(input),frames=Math.round(plan.duration*rate);
  const lanes=[new Float32Array(frames),new Float32Array(frames)];
  const region={start:0,end:input.length};
  let deadline=performance.now()+12;
  for(let at=0;at<frames;){
    const count=Math.min(32,Math.ceil((frames-at)/voice.hop));
    const positions=Array.from({length:count},(_,i)=>Math.min((input.length-1)/rate,plan.sourceAt((at+i*voice.hop)/rate)));
    const tile=voice.render(positions,true,undefined,false,undefined,false,undefined,true,region);
    for(let c=0;c<2;c++)lanes[c].set(tile[c].subarray(0,frames-at),at);
    at+=count*voice.hop;
    if(at<frames&&performance.now()>deadline){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(cancelled())return null;
      deadline=performance.now()+12;
    }
  }
  return {rate,left:lanes[0],right:lanes[1]};
}
