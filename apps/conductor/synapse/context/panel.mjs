import {prepareTaste} from '../taste/panel.mjs';
import {el,stamp} from '../comp/sources.mjs';
import {contextKernel,genres,sections} from './kernel.mjs';
import {schema,passageMap,title,label,fixed} from './map.mjs';
import {refinement,recommend} from './advice.mjs';

const $=id=>document.getElementById('cx'+id);
const two=n=>String(n).padStart(2,'0');
const summary=tag=>['genre','section'].map(key=>{
  const score=tag[key+'Score'];
  return title(tag[key])+(score===100?' (chosen)':score?' '+score+'%':'');
}).join(' / ');

export async function prepareContext(bytes,discern){
  const kernel=await contextKernel(bytes);
  return prepareTaste(bytes,{schema:discern?.schema??schema,discern,mount:options=>editor(options,kernel,discern)});
}

// Listening evidence belongs to the actual dry interval. The highlighted
// passage only selects the scope of advice, never the identity of a ballot.
function editor({choosePassage,changed},kernel,discern){
  const spectrum=discern?.spectrum;
  let policy,mix,map,mode,selection=0,current,windows=[],cue,settings;
  function drawStrip(){
    $('Passage').replaceChildren();
    $('Strip').replaceChildren();
    if(!map)return;
    const buttons=document.createDocumentFragment(),options=document.createDocumentFragment();
    for(const {start,end,index} of map.spans){
      const n=two(index+1),time=stamp(start/map.rate);
      const button=el('button'),signal=el('span'),name=el('small');
      signal.className='cxSignal';signal.setAttribute('aria-hidden','true');
      const {shape}=(mix.spectrum?.track??mix.profiles[0])[index],peak=Math.max(...shape,.001);
      for(const value of shape){
        const bar=el('i');bar.style.height=Math.round(100*value/peak)+'%';signal.append(bar);
      }
      button.append(el('span',n+'　'+time),signal,name);
      button.onclick=()=>select(index,true);
      buttons.append(button);
      options.append(new Option(n+'　'+time+' – '+stamp(end/map.rate),String(index)));
    }
    $('Strip').append(buttons);$('Passage').append(options);
  }
  function selector(control,key,values){
    const span=map.spans[selection],input=$(control),preset=mode[key];
    const text=span.inferred[key]?title(span.inferred[key])+' '+span.inferred[key+'Score']+'%':'Unresolved';
    input.disabled=fixed(preset);
    const initial=preset==='audio'?'Auto · '+text:'Choose '+key;
    input.replaceChildren(new Option(initial,''),...values.map(v=>new Option(title(v)+(v===preset?' · score':''),v)));
    input.value=input.disabled?preset:span.manual[key]??'';
    input.onchange=()=>{
      map.set(selection,key,input.value);
      notify();
    };
  }
  function destination(){
    const node=$('Destination');
    if(discern){
      node.hidden=false;
      node.textContent='Render comparisons are for listening only. Use the isolated tests above to teach agents.';
      return;
    }
    node.hidden=!map||!cue;
    if(node.hidden){node.textContent='';return}
    const tag=map.resolve(cue);
    node.textContent=tag?'Test context · '+label(tag):
      'Listening only · select a single resolved context to save evidence.';
  }
  function paint(){
    current=map?.tag(selection);
    windows=current?map.windows(current):[];
    $('Panel').hidden=!current;
    destination();
    if(!current){spectrum?.reset();return}
    $('Passage').value=String(selection);
    selector('Genre','genre',genres);selector('Section','section',sections);
    $('All').disabled=fixed(mode.genre)||!map.spans[selection].manual.genre;
    $('Reset').disabled=!Object.values(map.spans[selection].manual).some(Boolean);
    $('Title').textContent=label(current)+(windows.length?'':' · unconfirmed');
    $('Policy').textContent='Exact match · '+mode.certainty+'% minimum audio score · metadata off';
    const needs=['genre','section'].filter(k=>!current[k]||current[k+'Score']<mode.certainty);
    $('State').textContent=needs.length?
      'Choose '+needs.join(' and ')+' for this passage. You can still listen without saving it.':
      windows.length+' matching passage'+(windows.length===1?'':'s')+' · '+summary(current)+
      ' · advice stays within these passages.';
    for(const [index,button] of [...$('Strip').children].entries()){
      const tag=map.tag(index),matched=map.matches(tag,current);
      button.setAttribute('aria-pressed',String(index===selection));
      button.toggleAttribute('data-match',matched);
      button.lastElementChild.textContent=label(tag)+(map.ready(tag)?'':' ?');
      button.title=summary(tag);
    }
    spectrum?.display(mix,map,selection,policy,i=>select(i,true));
    centreSelection();
  }
  function centreSelection(){
    const strip=$('Strip'),selected=strip.children[selection];
    if(!selected||!strip.clientWidth)return;
    const left=selected.getBoundingClientRect().left-strip.getBoundingClientRect().left;
    if(left<0||left+selected.offsetWidth>strip.clientWidth)
      strip.scrollLeft+=left-(strip.clientWidth-selected.offsetWidth)/2;
  }
  new ResizeObserver(centreSelection).observe($('Strip'));
  function notify(){
    paint();changed();
  }
  function select(index,align){
    if(!map?.spans[index])return;
    if(index!==selection){selection=index;notify()}
    if(align)choosePassage(map.spans[index]);
  }
  $('Passage').onchange=()=>select($('Passage').selectedIndex,true);
  $('All').onclick=()=>{
    map.set(selection,'genre',$('Genre').value,true);
    notify();
  };
  $('Reset').onclick=()=>{map.spans[selection].manual={};notify()};
  function sync(p,pair){
    policy=p;
    const stale=pair&&JSON.stringify(pair.analysisPolicy)!==JSON.stringify([p?.reference,p?.instruments,p?.phrases]);
    const next=!stale&&p?.taste?.consent==='explicit'?p.context:null;
    const key=JSON.stringify([next,p?.spectrum]);
    if(!next)pair=null;
    if(mix===pair&&settings===key)return false;
    const preserve=mix&&pair===mix&&JSON.stringify(mode)===JSON.stringify(next)?map:null;
    settings=key;mode=next;mix=pair;
    if(mix?.spectrum&&mode)mix.contexts=spectrum.resolve(mix.spectrum,p);
    map=mix&&mode?passageMap(mix,mode,kernel):null;
    if(preserve&&map){
      for(const span of map.spans)span.manual=preserve.spans[span.index].manual;
    }
    selection=preserve?selection:map&&cue?Math.max(0,map.find(cue.start)):0;
    drawStrip();paint();
    return true;
  }
  return {sync,isolated:!!discern,
    cue(next,focus){
      cue=next;destination();
      if(next&&focus&&map)select(map.find(next.start),false);
    },
    accept:row=>!!current&&map.matches(row,current)&&(!discern||discern.active(row,policy)),
    resolve:passage=>map?.resolve(passage),
    describe:tag=>summary(tag),
    label:tag=>discern?label(tag)+' · '+discern.setting(tag):label(tag),
    get target(){return windows.length?label(current):null},
    recommend:(results,weights,song)=>recommend(results,weights,song,windows,discern?.tested),
    refine:(take,weights,limits)=>refinement(take,weights,discern?policy.discern:limits,windows,discern?.adjust),
    reviewCue(results){
      const primary=map.spans[selection];
      const index=results.cues.findIndex(c=>c.start>=primary.start&&c.start+c.frames<=primary.end);
      return index>=0?index:results.cues.findIndex(c=>windows.some(s=>c.start>=s.start&&c.start+c.frames<=s.end));
    }
  };
}
