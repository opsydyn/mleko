// Keep every filter warm. Changing monitor mode crossfades buses without
// restarting sources or changing the measurements sent to the agents.
export function createMonitor(ctx){
  const input=ctx.createGain(),sum=ctx.createGain();
  const branch=(...stages)=>{
    let node=input;
    for(const [type,hz] of stages)for(let i=0;i<2;i++){
      const filter=ctx.createBiquadFilter();
      filter.type=type;
      filter.frequency.value=hz;
      filter.Q.value=-3.01029995664; // Web Audio low/high pass Q is in dB.
      node=node.connect(filter);
    }
    const gain=ctx.createGain();
    gain.gain.value=0;
    node.connect(gain).connect(sum);
    return gain;
  };
  const bands={full:branch(),low:branch(['lowpass',160]),
    mid:branch(['highpass',160],['lowpass',3000]),high:branch(['highpass',3000])};
  const stereo=ctx.createGain(),mono=ctx.createGain();
  mono.channelCount=1;mono.channelCountMode='explicit';mono.channelInterpretation='speakers';
  sum.connect(stereo).connect(ctx.destination);
  sum.connect(mono).connect(ctx.destination);
  let first=true;
  function set(band,fold){
    if(!Object.hasOwn(bands,band))throw Error('Invalid band');
    const fade=(bus,value)=>{
      if(first)bus.gain.value=value;
      else bus.gain.setTargetAtTime(value,ctx.currentTime,.006);
    };
    for(const [key,bus] of Object.entries(bands))fade(bus,Number(key===band));
    fade(stereo,Number(!fold));fade(mono,Number(fold));first=false;
  }
  return {input,set};
}
