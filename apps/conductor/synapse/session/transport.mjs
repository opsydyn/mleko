import {stage} from './timeline.mjs';

// Keep one context and one pair of PCM channels for successive passes.
// A source-rate clock lets scores travel between different output devices.
export function transport(song){
  let ctx,buffer,module,active;
  function stop(){
    const p=active;
    if(!p)return;
    active=null;
    p.source.onended=null;
    p.source.stop();p.source.disconnect();
    p.node.port.postMessage({stop:true});
    p.node.disconnect();p.trim.disconnect();
    cancelAnimationFrame(p.animation);
  }
  async function ready(){
    ctx??=new AudioContext({sampleRate:song.rate});
    await ctx.resume();
    module??=ctx.audioWorklet.addModule('/session-worklet.js');
    await module;
    if(ctx.sampleRate!==song.rate)throw Error('Device clock does not match this mix.');
    if(!buffer){
      buffer=ctx.createBuffer(2,song.frames,song.rate);
      buffer.copyToChannel(song.left,0);buffer.copyToChannel(song.right,1);
    }
  }
  function frame(){
    return active?Math.min(song.frames,Math.max(active.from,Math.round(ctx.currentTime*song.rate)-active.start)):null;
  }
  function play(take,sections,from,tick,end,to=song.frames){
    // Materialize a seek on the main thread. Long prefixes never need
    // to be walked by the worklet inside its first 128-frame quantum.
    let cursor=0;
    const base={...take.base};
    while(cursor<take.events.length&&take.events[cursor].frame<from){
      const e=take.events[cursor++];base[e.key]=e.value;
    }
    const pending={...take,base,events:take.events.slice(cursor)};
    const node=new AudioWorkletNode(ctx,'synapse-session',{outputChannelCount:[2],processorOptions:stage(pending,sections)});
    const source=ctx.createBufferSource(),trim=ctx.createGain();
    source.buffer=buffer;
    source.connect(node).connect(trim).connect(ctx.destination);
    const rate=song.rate,first=Math.ceil((ctx.currentTime+.055)*rate),start=first-from;
    const p=active={node,source,trim,from,start};
    const a=first/rate,b=(start+to)/rate,ramp=Math.min(.006,(b-a)/2);
    trim.gain.setValueAtTime(0,a).linearRampToValueAtTime(.35,a+ramp)
      .setValueAtTime(.35,b-ramp).linearRampToValueAtTime(0,b);
    node.port.postMessage({start});
    node.onprocessorerror=()=>{if(active===p)end('Live monitor interrupted')};
    source.onended=()=>{if(active===p)end()};
    source.start(a,from/rate,(to-from)/rate);
    function draw(){
      if(active!==p)return;
      tick(frame());
      p.animation=requestAnimationFrame(draw);
    }
    draw();
  }
  return {ready,play,frame,stop,move:event=>active.node.port.postMessage(event),
    close(){stop();buffer=null;ctx?.close()}};
}
