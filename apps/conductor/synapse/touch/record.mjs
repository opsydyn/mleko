import {capture,proposals} from './take.mjs';
import {advise} from '../precision/advice.mjs';
const $=id=>document.getElementById(id);
export function recorder(refresh){
  const button=$('recordTake'),list=$('takes'),ideas=$('takeIdeas'),note=$('takeStatus');
  const banks=new WeakMap();
  let state,pass,ctx,module,bank,selected,undo;
  function controls(){
    const busy=!!pass,locked=state.disabled;
    button.disabled=locked&&!busy;
    $('playTake').disabled=busy||!selected;
    button.textContent=pass?.raw?'■ Stop raw':busy?'■ Finish pass':'● Record pass';
    button.setAttribute('aria-pressed',String(busy));
    list.disabled=busy||!selected;
    $('restoreTake').disabled=$('askTake').disabled=busy||locked||!selected;
    $('saveTake').disabled=busy||!selected;
    $('undoIdea').hidden=!undo;
    $('undoIdea').disabled=busy||locked;
  }
  function select(){
    selected=bank[list.selectedIndex];
    ideas.replaceChildren();
    note.textContent=selected?selected.events.length+' events · '+selected.rate+' Hz · Original saved in this session':'One phrase · turn any dial to latch · check wet levels first';
    controls();
  }
  function update(next){
    if(pass)finish(false);
    if(state?.patch!==next?.patch)undo=null;
    state=next;
    ideas.replaceChildren();
    if(!state)return;
    const {pair,clip}=state;
    if(!banks.has(pair))banks.set(pair,new Map());
    const map=banks.get(pair);
    if(!map.has(clip.phrase))map.set(clip.phrase,[]);
    if(bank!==map.get(clip.phrase)){
      bank=map.get(clip.phrase);undo=null;
      list.replaceChildren(...bank.map((_,i)=>new Option('Take '+(i+1))));
      list.selectedIndex=bank.length-1;
    }
    select();
  }
  list.onchange=select;
  $('restoreTake').onclick=()=>{undo=null;state.apply(selected.original)};
  $('undoIdea').onclick=()=>{const text=undo;undo=null;state.apply(text)};
  $('saveTake').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(selected)],{type:'application/json'}));
    a.download='P'+state.clip.phrase+'-Take-'+(list.selectedIndex+1)+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $('askTake').onclick=()=>{
    const {clip,policy,window}=state;
    ideas.replaceChildren();
    const options=proposals(clip,selected,advise(window,policy));
    note.textContent=options.length?'Local agents · try an edit, then audition Corrected':'No distinct refinement for this curve.';
    for(const {name,reason,text} of options){
      const row=document.createElement('div'),why=document.createElement('span'),tryIt=document.createElement('button');
      why.textContent=name+' · '+reason;tryIt.textContent='Try '+name;
      tryIt.onclick=()=>{undo=$('sectionCode').value;state.apply(text)};
      row.append(why,tryIt);ideas.append(row);
    }
  };
  // Keep the active stage and source stable during a pass.
  function isolate(){
    const muted=[];
    for(let el=$('strip');el!==$('reference');el=el.parentElement)
      for(const child of el.parentElement.children)if(child!==el&&!child.inert)muted.push(child);
    muted.push($('writeBar'),$('paramPlot'));
    for(const el of muted)el.inert=true;
    return ()=>{for(const el of muted)el.inert=false};
  }
  function finish(save=true){
    if(!pass)return;
    const p=pass;pass=null;
    cancelAnimationFrame(p.frame);
    if(p.source){p.source.onended=null;p.source.stop();p.source.disconnect()}
    p.node?.disconnect();p.node?.port.close();p.trim?.disconnect();
    p.unlock();controls();refresh();
    if(p.raw){select();return}
    if(!save||!p.events.length){note.textContent=save?'No movements · phrase unchanged':'Pass cancelled';return}
    const {clip,patch,policy}=state;
    const take=capture(clip,patch,p.events,p.frames,ctx.sampleRate,policy.precision.points);
    bank.push(take);list.add(new Option('Take '+bank.length));list.selectedIndex=bank.length-1;
    undo=null;state.apply(take.original);
  }
  const frame=p=>Math.max(0,Math.round(ctx.currentTime*ctx.sampleRate)-p.start);
  button.onclick=()=>startPass(null);
  $('playTake').onclick=()=>startPass(selected);
  async function startPass(raw){
    if(pass){finish();return}
    state.stop();
    const p=pass={raw,events:raw?.events??[],cursor:0,held:{},unlock:isolate()};
    ideas.replaceChildren();controls();note.textContent='Preparing live monitor…';
    try{
      ctx??=new AudioContext();
      await ctx.resume();
      module??=ctx.audioWorklet.addModule($('sessionPanel')?'/session-worklet.js':'/touch-worklet.js');
      await module;
      if(pass!==p)return;
      const {clip,patch,pair}=state;
      const {left,right,rate}=pair.songs[0],at=Math.round(clip.at*rate);
      const n=Math.min(left.length-at,Math.round(clip.duration*rate));
      const buffer=ctx.createBuffer(2,n,rate);
      buffer.copyToChannel(left.subarray(at,at+n),0);buffer.copyToChannel(right.subarray(at,at+n),1);
      p.frames=Math.round(buffer.duration*ctx.sampleRate);
      const {hz,gain,threshold,ratio,width}=patch;
      const original=raw?{...state.curve(raw.before),duration:clip.duration}:clip;
      const stage=raw?{...raw.base,width:raw.base.spread}:{hz,gain,threshold,ratio,width};
      p.node=new AudioWorkletNode(ctx,'synapse-touch',{outputChannelCount:[2],
        processorOptions:{clip:original,patch:stage,events:raw?.events,fade:raw?.fade??patch.precision.fade}});
      p.node.onprocessorerror=()=>{if(pass===p){finish();note.textContent='Monitor failed · check EQ frequency and sample rate'}};
      p.source=ctx.createBufferSource();p.source.buffer=buffer;p.trim=ctx.createGain();
      p.source.connect(p.node).connect(p.trim).connect(ctx.destination);
      p.start=Math.ceil((ctx.currentTime+.05)*ctx.sampleRate);
      const start=p.start/ctx.sampleRate,end=start+buffer.duration;
      p.trim.gain.setValueAtTime(0,start).linearRampToValueAtTime(.35,start+.005)
        .setValueAtTime(.35,end-.005).linearRampToValueAtTime(0,end);
      p.node.port.postMessage({start:p.start});
      p.source.onended=()=>{if(pass===p)finish()};
      p.source.start(start);
      function tick(){
        if(pass!==p)return;
        const pct=Math.min(100,Math.round(100*frame(p)/p.frames));
        $('paramTime').value=pct;
        if(raw)while(p.cursor<p.events.length&&p.events[p.cursor].frame<=frame(p)){
          const event=p.events[p.cursor++];p.held[event.key]=event.value;
        }
        note.textContent=(raw?'RAW':'REC')+' · P'+clip.phrase+' · '+pct+'% · '+p.events.length+' events · stereo';
        refresh();p.frame=requestAnimationFrame(tick);
      }
      tick();
    }catch(e){
      if(pass===p){finish(false);note.textContent=e.message}
    }
  };
  return {update,cancel:()=>finish(false),value:k=>pass?.held[k],
    move(key,value){
      if(!pass)return false;
      if(!pass.raw&&pass.start!==undefined&&frame(pass)<pass.frames){
        const event={key,value,frame:frame(pass)};
        pass.events.push(event);pass.held[key]=value;pass.node.port.postMessage(event);
      }
      return true;
    }};
}
