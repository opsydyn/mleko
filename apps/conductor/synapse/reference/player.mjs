import {carbon,renderReference} from '../translation/stretch.mjs';
import {createMonitor} from '../translation/monitor.mjs';
// Cue only the selected excerpts. Both sources start on one audio clock.
// Irregular phrase lengths need the same pre-roll and tail on both decks.
export function cueRange(row){
  const pair=[row.mix,row.ref];
  if(row.mix.boundary===undefined)return {duration:Math.min(...pair.map(p=>p.duration)),lead:0};
  const lead=Math.min(...pair.map(p=>p.boundary-p.at));
  return {lead,duration:lead+Math.min(...pair.map(p=>p.at+p.duration-p.boundary))};
}
export function player(binary,studio){
  let position=null;
  let monitor,attach,selection,band='full',mono=false;
  function monitorMode(nextBand,fold){
    band=nextBand;mono=fold;monitor?.set(band,mono);
  }
  let context,active=[],generation=0;
  function stop(){
    generation++;position=null;
    for(const {source,gain} of active){
      gain.gain.setTargetAtTime(0,context.currentTime,.004);
      source.stop(context.currentTime+.03);
    }
    active=[];
  }
  function switchTo(side,matched){
    selection={side,matched};
    if(!active.length)return;
    const target=Math.min(...active.map(a=>a.level));
    // Never boost. Keep common sample headroom even in original mode.
    const trim=.75/Math.max(1,...active.map(a=>a.peak));
    active.forEach(({gain,level},i)=>{
      const factor=matched&&target> -70?10**((target-level)/20):1;
      gain.gain.setTargetAtTime(i===side?trim*factor:0,context.currentTime,.007);
    });
  }
  async function start(songs,row,side,matched,plan,patch,master){
    selection={side,matched};
    stop();
    const ticket=generation;
    context??=new AudioContext();
    await context.resume();
    if(ticket!==generation)return;
    const pair=[row.mix,row.ref];
    if(binary&&!monitor){
      monitor=createMonitor(context);
      monitor.set(band,mono);
    }
    const {lead,duration}=plan??cueRange(row);
    if(plan){
      attach??=carbon(binary);
      const rendered=await renderReference(await attach,songs[1],row,plan,()=>ticket!==generation);
      if(!rendered||ticket!==generation)return;
      songs=[songs[0],rendered];
    }
    let mixOffset;
    function excerpt({rate,left,right},i){
      // For a transition, centre the same amount of lead-in on both sides.
      const start=plan?(i?0:row.mix.at):pair[i].boundary===undefined?pair[i].at:pair[i].boundary-lead;
      const at=Math.max(0,Math.round(rate*start)),n=Math.min(left.length-at,Math.round(rate*duration));
      if(i===0)mixOffset=at;
      const buffer=context.createBuffer(2,n,rate);
      for(const [c,data] of [left,right].entries()){
        const dst=buffer.getChannelData(c);
        dst.set(data.subarray(at,at+n));
        const fade=Math.min(n>>1,Math.round(rate*.005));
        for(let j=0;j<fade;j++){dst[j]*=j/fade;dst[n-1-j]*=j/fade}
      }
      return buffer;
    }
    function deck(buffer,{level,peak}){
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=buffer;source.loop=true;source.loopEnd=duration;
      gain.gain.value=0;
      source.connect(gain).connect(monitor?.input??context.destination);
      return {source,gain,level,peak};
    }
    const next=songs.map((song,i)=>deck(excerpt(song,i),pair[i]));
    if(master){
      const buffer=excerpt(master,0);
      const {weighting}=await import('./compare.mjs');
      let energy=0,peak=0;
      for(let c=0;c<2;c++){
        const filter=weighting(buffer.sampleRate);
        for(const x of buffer.getChannelData(c)){
          energy+=filter(x);peak=Math.max(peak,Math.abs(x));
        }
      }
      if(ticket!==generation)return;
      next.push(deck(buffer,{level:Math.max(-120,10*Math.log10(energy/buffer.length)-.691),peak}));
    }else if(patch){
      const dry=next[0].source.buffer;
      const buffer=context.createBuffer(2,dry.length,dry.sampleRate);
      for(let c=0;c<2;c++)buffer.copyToChannel(dry.getChannelData(c),c);
      const {processCue}=await import('../correction/dsp.mjs');
      const stats=await processCue(buffer,patch,()=>ticket!==generation,mixOffset);
      if(!stats||ticket!==generation)return;
      next.push(deck(buffer,stats));
    }
    studio?.buffers(next.map(d=>d.source.buffer));
    active=next;
    const at=context.currentTime+.025;
    position=()=>mixOffset/songs[0].rate+Math.max(0,context.currentTime-at)%duration;
    for(const a of active)a.source.start(at);
    switchTo(selection.side,selection.matched);
  }
  return {start,switchTo,stop,monitorMode,time:()=>position?.()??null};
}
