import {lane} from '../adaptive/lane.mjs';
import {proposals} from './patch.mjs';
const $=id=>document.getElementById(id);
export function rack({open,listen,stop,changed,adaptive}){
  let current,timer;
  const bank=new Map(),heard=new Set();
  function restartReview(){
    stop();heard.clear();draw();
  }
  const editor=adaptive?lane({...adaptive,edit:restartReview,seek:row=>{
    heard.clear();draw();adaptive.seek(row);
  }}):null;
  const keys=['dry','compareB','wet'];
  function draw(){
    $('patchGuide').hidden=!!current;
    $('patchPanel').hidden=!current;
    $('patchBank').replaceChildren();
    for(const item of bank.values()){
      const b=document.createElement('button');
      b.textContent='Recall · '+item.row.name+' · '+item.author;
      b.onclick=()=>review(item);
      $('patchBank').append(b);
    }
    if(!current){
      $('patchSource').textContent='';$('patchValues').replaceChildren();
      $('patchState').textContent='';$('keepPatch').disabled=true;$('savePatch').hidden=true;
      return;
    }
    const {patch:p,row,author,key}=current,kept=bank.has(key);
    $('patchSource').textContent=author+' · '+row.name+' · '+p.id;
    $('patchValues').replaceChildren(...[
      'BELL / Q 1\n'+(p.gain?p.hz+' Hz · '+p.gain+' dB':'Bypass'),
      'COMP / 10·120 ms\n'+(p.ratio>1?p.threshold+' dBFS · '+p.ratio+':1':'Bypass'),
      'M/S WIDTH\n'+p.width+'%'
    ].map(label=>{const n=document.createElement('span');n.textContent=label;return n}));
    $('keepPatch').hidden=kept;
    $('keepPatch').disabled=heard.size!==3||!!editor?.dirty;
    $('savePatch').hidden=!kept;
    $('dropPatch').textContent=kept?'Revoke':'Discard';
    $('patchState').textContent=kept?'Approved for this pair · source unchanged':
      heard.size===3?'Previewed · awaiting your decision':'Preview each before approval · '+keys.filter((_,i)=>!heard.has(i)).map(id=>$(id).textContent).join(' / ');
  }
  function playing(i,ready){
    clearTimeout(timer);
    keys.forEach((id,j)=>$(id).setAttribute('aria-pressed',String(i===j)));
    if(current&&ready&&i>=0&&!heard.has(i))timer=setTimeout(()=>{heard.add(i);draw()},350);
  }
  function reset(){
    playing(-1,false);editor?.clear();current=null;heard.clear();draw();
  }
  function review(item){
    reset();current=bank.get(item.key)??{...item,patch:{...item.patch}};
    editor?.open(current,bank.has(current.key));draw();open(item.row);
    $('correctionRack').scrollIntoView({block:'nearest'});
  }
  keys.forEach((id,i)=>$(id).onclick=()=>listen(i));
  $('keepPatch').onclick=()=>{
    if(!current||heard.size!==3||editor?.dirty)return;
    editor?.lock();
    bank.set(current.key,current);draw();changed?.([...bank.values()]);
  };
  $('dropPatch').onclick=()=>{
    stop();if(bank.delete(current.key))changed?.([...bank.values()]);reset();
  };
  $('savePatch').onclick=()=>{
    if(!current||!bank.has(current.key))return;
    const {row,patch,author}=current;
    const recipe={version:1,author,finding:row.name,mixSeconds:row.mix.at,referenceSeconds:row.ref.at,
      ...patch,q:1,attackMs:10,releaseMs:120};
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(recipe,null,2)],{type:'application/json'}));
    a.download='Correction-'+patch.id+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  return {
    playing,
    select(row){if(current?.row!==row)reset()},
    reset,
    clear(){bank.clear();reset();changed?.([])},
    get patch(){return current?.patch},
    links(output,rows,p,author){
      return proposals(output,rows,p,adaptive?.limits()).map(patch=>{
        const row=rows.find(r=>r.id===patch.id);
        const b=document.createElement('button');
        b.className='patchLink';b.textContent='Audition correction · '+row.name+(patch.section?' · '+patch.section:'');
        b.onclick=()=>review({patch,row,author,key:JSON.stringify([author,patch])});
        return b;
      });
    }
  };
}
