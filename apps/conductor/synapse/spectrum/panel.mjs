import {title,fixed} from '../context/map.mjs';
import {resolveSpectrum} from './analysis.mjs';
import {extend} from './profile.mjs';

const $=id=>document.getElementById('sp'+id);
function node(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
function reading(key,span,policy){
  const name=title(key),host=$(name),mode=policy.context[key];
  const explicit=span.manual[key]||(fixed(mode)?mode:null);
  const result=span.inferred.details?.[key];
  const reason=explicit?'Chosen':mode==='manual'?'Choose a label':!result?'Analyse again':
    ({weak:'Weak signal',ambiguous:'Close match',excluded:'Outside score'})[result.reason]||
    (result.score<policy.context.certainty?'Below threshold':'Estimated');
  host.toggleAttribute('data-held',!explicit&&reason!=='Estimated');
  host.replaceChildren(node('b',name+' · '+reason+(explicit?' · '+title(explicit):'')));
  if(!result||explicit)return;
  for(const [label,score] of [[result.label,result.score],[result.runner,result.second]]){
    if(!label)continue;
    const bar=node('div',title(label)),meter=node('i','');
    bar.className='spMeter';
    meter.style.setProperty('--score',score+'%');
    bar.append(meter,node('span',score));
    host.append(bar);
  }
  host.append(node('small',result.cues.join(' · ')||'No reliable acoustic evidence'));
}

export async function prepareSpectrum(bytes){
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  let bus,ctx;
  function stop(){
    const old=ctx;ctx=null;
    if(old)old.close().catch(()=>{});
    $('Play').textContent='Hear passage';
  }
  function reset(){
    stop();
    $('Next').onclick=$('Play').onclick=null;
    for(const id of ['State','Note','Genre','Section'])$(id).replaceChildren();
  }
  function display(pair,map,i,p,choose){
    reset();
    const span=map.spans[i];
    for(const key of ['genre','section'])reading(key,span,p);
    const held=map.spans.filter(s=>!map.ready(map.tag(s.index)));
    $('State').textContent=(map.spans.length-held.length)+' / '+map.spans.length+
      ' resolved · minimum lead '+p.spectrum.margin+' points · '+(pair.spectrum.beats?'beat grid':'time windows');
    $('Next').disabled=!held.some(s=>s.index!==i);
    $('Next').onclick=()=>choose((held.find(s=>s.index>i)??held[0]).index);
    $('Play').onclick=async()=>{
      if(ctx)return stop();
      if(bus.pending()){$('Note').textContent='Finish the active recording or edit first.';return}
      bus.stop();
      const mix=pair.songs[0],n=Math.min(span.end-span.start,8*mix.rate);
      const current=ctx=new AudioContext();
      $('Play').textContent='Stop passage';
      try{
        await current.resume();
        if(ctx!==current)return;
        const buffer=current.createBuffer(2,n,mix.rate);
        const scale=.45/Math.max(1,pair.spectrum.track[i].peak);
        for(const [c,source] of [mix.left,mix.right].entries()){
          const samples=buffer.getChannelData(c);
          for(let j=0;j<n;j++)samples[j]=source[span.start+j]*scale*Math.min(1,j/(.01*mix.rate),(n-1-j)/(.01*mix.rate));
        }
        const voice=current.createBufferSource();
        voice.buffer=buffer;voice.connect(current.destination);
        voice.onended=()=>{if(ctx===current)stop()};
        voice.start();
      }catch(e){if(ctx===current){stop();$('Note').textContent=e.message}}
    };
  }
  return {extend,connect:actions=>bus=actions,stop,reset,display,resolve:(scan,p)=>resolveSpectrum(w,scan,p)};
}
