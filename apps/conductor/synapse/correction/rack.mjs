import {proposedCurve} from '../precision/curves.mjs';
import {precisionEditor} from '../precision/editor.mjs';
import {lane} from '../adaptive/lane.mjs';
import {proposals} from './patch.mjs';
const $=id=>document.getElementById(id);
export function rack({open,listen,stop,changed,adaptive}){
  let current,timer;
  const bank=new Map(),heard=new Set();
  function restartReview(){
    stop();heard.clear();draw();
  }
  const editor=adaptive?.curve?precisionEditor({...adaptive,review,edit:phrase=>{
    stop();
    if(phrase)for(let i=0;i<3;i++)heard.delete(phrase*3+i);
    else heard.clear();
    draw();
  },seek:row=>{draw();adaptive.seek(row)}}):adaptive?lane({...adaptive,edit:restartReview,seek:row=>{
    heard.clear();draw();adaptive.seek(row);
  }}):null;
  const keys=['dry','compareB','wet'];
  const listenKey=i=>(editor?.selected??0)*3+i;
  const pending=()=> (editor?.ids??[0]).filter(n=>[0,1,2].some(i=>!heard.has(n*3+i)));
  function draw(){
    $('patchGuide').hidden=!!current;
    if(adaptive?.curve)$('phraseAdvisor').hidden=!!current;
    $('patchPanel').hidden=!current;
    $('patchBank').replaceChildren();
    for(const item of bank.values()){
      const b=document.createElement('button');
      b.textContent='Recall · '+(item.row.phrase?'P'+item.row.phrase+' · ':'')+item.row.name+' · '+item.author;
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
    const remaining=pending();
    $('keepPatch').disabled=remaining.length>0||!!editor?.dirty;
    $('savePatch').hidden=!kept;
    $('dropPatch').textContent=kept?'Revoke':'Discard';
    $('patchState').textContent=kept?'Approved for this pair · source unchanged':
      editor?.dirty?'Resolve the edit before approval.':!remaining.length?'Previewed · awaiting your decision':
      'Preview '+(editor?.ids?remaining.map(n=>'P'+n).join(', ')+' · ':'')+
      (keys.filter((_,i)=>!heard.has(listenKey(i))).map(id=>$(id).textContent).join(' / ')||'select pending phrase');
  }
  function playing(i,ready){
    clearTimeout(timer);
    keys.forEach((id,j)=>$(id).setAttribute('aria-pressed',String(i===j)));
    if(current&&ready&&i>=0&&!heard.has(listenKey(i))&&!editor?.dirty){
      const key=listenKey(i);timer=setTimeout(()=>{heard.add(key);draw()},350);
    }
  }
  function reset(){
    playing(-1,false);editor?.clear();current=null;heard.clear();draw();
  }
  function review(item){
    reset();current=bank.get(item.key)??{...item,patch:{...item.patch}};
    current.preview=editor?.open(current,bank.has(current.key))??item.row;draw();open(current.preview);
    $('correctionRack').scrollIntoView({block:'nearest'});
  }
  keys.forEach((id,i)=>$(id).onclick=()=>listen(i));
  $('keepPatch').onclick=()=>{
    if(!current||pending().length||editor?.dirty)return;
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
    jump(id){editor?.jump(id)},
    advise(){editor?.advise?.()},
    select(row){if(current?.preview!==row)reset()},
    reset,
    clear(){bank.clear();reset();changed?.([])},
    get patch(){return current?.patch},
    links(output,rows,p,author){
      return proposals(output,rows,p,adaptive?.limits()).map(patch=>{
        const row=rows.find(r=>r.id===patch.id);
        if(adaptive?.curve){
          try{patch.suggested=proposedCurve(output,row,adaptive.curve,adaptive.policy())}
          catch{return null}
        }
        const b=document.createElement('button');
        b.className='patchLink';b.textContent='Audition correction · '+row.name+(row.phrase?' · P'+row.phrase:'')+(patch.section?' · '+patch.section:'');
        b.onclick=()=>review({patch,row,author,key:JSON.stringify([author,patch])});
        return b;
      }).filter(Boolean);
    }
  };
}
