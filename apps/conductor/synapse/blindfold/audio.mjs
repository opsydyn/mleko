import {measure} from '../mastering/render.mjs';

function checkPair(pair){
  if(!Array.isArray(pair)||pair.length!==2)throw Error('Choose two excerpts.');
  const rate=pair[0]?.rate,n=pair[0]?.left?.length;
  if(!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isInteger(n)||
    pair.some(c=>c?.rate!==rate||c.left?.length!==n||c.right?.length!==n))
    throw Error('Use aligned stereo excerpts of the same length and sample rate.');
  if(n<Math.round(.4*rate))throw Error('Choose at least 400 ms of audio.');
}

// Match the samples actually entering the loop, including its short edge
// tapers. Never edit a render, session or original buffer in place.
function loopCopy({left,right,rate}){
  const a=new Float32Array(left),b=new Float32Array(right);
  const n=Math.round(.003*rate);
  for(let i=0;i<n;i++){
    const fade=.5-.5*Math.cos(Math.PI*i/n),j=a.length-1-i;
    a[i]*=fade;a[j]*=fade;b[i]*=fade;b[j]*=fade;
  }
  return {left:a,right:b,rate};
}

function equivalent(a,b){
  // Null test against one common positive gain for both channels. Ignore
  // float roundoff and 24-bit rounding, but preserve polarity and panning.
  let aa=0,bb=0,ab=0;
  for(const key of ['left','right']){
    const x=a[key],y=b[key];
    for(let i=0;i<x.length;i++){
      aa+=x[i]*x[i];bb+=y[i]*y[i];ab+=x[i]*y[i];
    }
  }
  return ab>0&&bb-ab*ab/aa<=Math.max(bb*1e-10,2*a.left.length/8388608**2);
}

export async function matchClips(kernel,pair,cancelled=()=>false){
  checkPair(pair);
  const clips=[],levels=[];
  async function reading(clip){
    const stats=await measure(clip,cancelled);
    if(!Number.isFinite(stats.lufs)||stats.lufs< -60||!Number.isFinite(stats.peak))
      throw Error('Choose a louder passage in both performances.');
    return stats;
  }
  for(const input of pair){
    if(cancelled())throw new DOMException('Matching cancelled','AbortError');
    const clip=loopCopy(input),stats=await reading(clip);
    clips.push(clip);
    levels.push({...stats,gain:0,matched:stats.lufs});
  }
  // Integrated loudness can change nonlinearly when a quiet block crosses
  // the absolute gate. Re-measure and attenuate only, or decline the test.
  const peaks=levels.map(s=>s.peak);
  for(let pass=0;pass<3;pass++){
    const target=kernel.target(levels[0].matched,peaks[0],levels[1].matched,peaks[1]);
    for(const [i,clip] of clips.entries()){
      const s=levels[i],db=Math.min(0,target-s.matched);
      if(db===0)continue;
      kernel.trim(clip.left,db);kernel.trim(clip.right,db);
      const result=await reading(clip);
      peaks[i]=result.peak;
      if(result.peak> -3)throw Error('Choose an excerpt with more monitor headroom.');
      s.matched=result.lufs;s.gain+=db;
    }
    if(Math.abs(levels[0].matched-levels[1].matched)<=.1){
      if(equivalent(...clips))throw Error('These excerpts are identical after matching. Choose a different pair or passage.');
      return {clips,levels};
    }
  }
  throw Error('Cannot match this passage within 0.10 LU. Choose another passage.');
}

function hold(param,now){
  // Anchor even a settled envelope. Otherwise a new ramp can start at
  // the last automation event, potentially several seconds in the past.
  const value=param.value;
  if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(now);
  else param.cancelScheduledValues(now);
  param.setValueAtTime(value,now);
}

export function blindPlayer(makeContext=()=>new AudioContext()){
  let ctx,active,elapsedAtStop=0,buffers=new WeakMap();
  async function ready(){
    const context=ctx??=makeContext();
    await context.resume();
    if(context!==ctx||context.state!=='running')throw Error('Resume audio to continue the test.');
  }
  function buffer(clip){
    let audio=buffers.get(clip);
    if(!audio){
      audio=ctx.createBuffer(2,clip.left.length,clip.rate);
      audio.copyToChannel(clip.left,0);audio.copyToChannel(clip.right,1);
      buffers.set(clip,audio);
    }
    return audio;
  }
  function play(clips,fadeMs){
    if(ctx?.state!=='running')throw Error('Resume audio to continue the test.');
    if(!Number.isInteger(fadeMs)||fadeMs<5||fadeMs>50)throw Error('Check the switch fade.');
    checkPair(clips);
    stop();
    const audio=clips.map(buffer);
    const gate=ctx.createGain();
    gate.gain.value=0;
    const decks=audio.map(clip=>{
      const source=ctx.createBufferSource(),selector=ctx.createGain();
      source.buffer=clip;source.loop=true;
      selector.gain.value=0;
      source.connect(selector).connect(gate);
      return {source,selector};
    });
    gate.connect(ctx.destination);
    let remaining=decks.length;
    const start=ctx.currentTime+.025;
    for(const {source,selector} of decks){
      source.onended=()=>{
        source.disconnect();selector.disconnect();
        if(!--remaining)gate.disconnect();
      };
      source.start(start);
    }
    active={decks,gate,start,fade:fadeMs/1000};
  }
  function elapsed(){
    return elapsedAtStop+(active?Math.max(0,ctx.currentTime-active.start):0);
  }
  function switchTo(index){
    if(!active||ctx.state!=='running')throw Error('Start the listening test first.');
    if(index!==0&&index!==1)throw Error('Unknown source.');
    const {decks,gate,start,fade}=active;
    const now=ctx.currentTime,at=Math.max(now,start),mute=at+fade,up=mute+.003,end=up+fade;
    // Both sources keep advancing on one clock. A shared dip masks every
    // selection equally, even when X points at the already selected deck.
    hold(gate.gain,now);
    gate.gain.linearRampToValueAtTime(0,mute);
    gate.gain.setValueAtTime(0,up);
    gate.gain.linearRampToValueAtTime(1,end);
    for(const [i,{selector}] of decks.entries()){
      selector.gain.cancelScheduledValues(now);
      selector.gain.setValueAtTime(i===index?1:0,mute+.0015);
    }
    return end-at;
  }
  function stop(){
    if(!active)return;
    elapsedAtStop=elapsed();
    const {gate,decks}=active;
    active=null;
    const now=ctx.currentTime,end=now+.005;
    hold(gate.gain,now);gate.gain.linearRampToValueAtTime(0,end);
    for(const {source} of decks)source.stop(end);
  }
  async function close(){
    stop();elapsedAtStop=0;buffers=new WeakMap();
    const context=ctx;
    ctx=null;
    // Give the final 5 ms release time to reach the output before teardown.
    if(context?.state==='running')await new Promise(resolve=>setTimeout(resolve,25));
    return context?.close();
  }
  return {ready,play,switchTo,elapsed,stop,close};
}
