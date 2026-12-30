import {history,kinds,validLink} from './model.mjs';
const $=id=>document.getElementById(id);
const button=(label,action)=>{
  const b=document.createElement('button');
  b.type='button';b.textContent=label;b.onclick=action;
  return b;
};
export function setup(records,focus,policy,onChange){
  const roots=records.filter(n=>n.kind==='conclusion');
  $('kind').replaceChildren(...kinds(policy.reasoning).filter(k=>roots.length||validLink(k,null,policy.reasoning))
    .map(k=>new Option(k[0].toUpperCase()+k.slice(1),k)));
  $('target').replaceChildren(new Option('Standalone',''),...roots.map(n=>new Option(n.title,n.id)));
  $('target').value=focus?.target||focus?.id||'';
  $('kind').onchange=()=>{
    const k=$('kind').value;
    $('target').disabled=k==='conclusion';
    $('target').parentElement.hidden=k==='conclusion';
    $('target').options[0].disabled=!validLink(k,null,policy.reasoning);
    if(!$('target').value&&$('target').options[0].disabled)$('target').selectedIndex=1;
    $('share').disabled=!policy.approved||k!=='conclusion';
    if($('share').disabled)$('share').checked=false;
    onChange();
  };
  $('kind').onchange();
}
export function fields(){
  const kind=$('kind').value;
  return {kind,target:kind==='conclusion'?null:$('target').value||null};
}
export function renderTrail(focus,notes,policy,inspect){
  const host=$('trail');
  host.replaceChildren();
  const root=focus.target?notes.find(n=>n.id===focus.target):focus;
  if(root?.kind!=='conclusion')return false;
  const {points,status,balance,held}=history(root,notes,policy);
  const title=document.createElement('div');
  title.className='micro';
  title.textContent='Evidence · '+status+' · '+(balance>0?'+':'')+balance+' / '+policy.evidence+(held?' · recall held':'');
  host.append(title);
  if(root!==focus)host.append(button('↖ '+root.title,()=>inspect(root.id)));
  if(!points.length){
    host.append(' Add a question, challenge, test plan or observation with New note.');
    return held;
  }
  const limit=Math.max(1,...points.map(p=>Math.abs(p.balance)));
  const list=document.createElement('div');
  list.className='steps';
  for(const {note,balance} of points){
    const row=button('',()=>inspect(note.id));
    row.className=note.kind;
    row.setAttribute('aria-pressed',String(focus.id===note.id));
    const mark=document.createElement('span'),caption=document.createElement('span');
    mark.className='mark';
    mark.style.setProperty('--point',(50+balance/limit*42)+'%');
    caption.textContent=note.title;
    const meta=document.createElement('small');
    meta.textContent=note.kind+' · '+new Date(note.created).toLocaleDateString()+' · '+(balance>0?'+':'')+balance;
    caption.prepend(meta);
    row.append(mark,caption);
    list.append(row);
  }
  host.append(list);
  return held;
}
