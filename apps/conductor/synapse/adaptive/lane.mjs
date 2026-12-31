import {roles,source,automation,layoutFor} from './envelope.mjs';
const $=id=>document.getElementById(id);
export function lane({compile,pair,limits,edit,seek}){
  let layout,active,patch,locked,dirty,controls;
  const code=$('sectionCode');
  function paint(){
    const {levels}=patch.automation;
    code.value=source(levels);code.readOnly=locked;
    $('applyEnvelope').hidden=locked;
    $('resetEnvelope').hidden=true;
    $('exportEnvelope').hidden=!locked;
    $('sectionError').textContent='';
    dirty=false;
    for(const [key,{input,label}] of controls){
      input.disabled=locked||!Number(input.max);
      input.value=levels[key];
      label.textContent=key+' · '+levels[key]+(key==='fade'?' ms':'%');
    }
    const length=pair().lengths[0];
    const strip=$('sectionLane'),scroll=$('sectionScroll');
    const narrow=Math.min(...layout.map(w=>w.duration));
    strip.style.minWidth=Math.min(160000,Math.ceil(90*length/narrow))+'px';
    strip.replaceChildren(...layout.map(w=>{
      const b=document.createElement('button'),v=levels[w.role];
      b.style.left=100*w.at/length+'%';b.style.width=100*w.duration/length+'%';
      b.style.setProperty('--depth',v+'%');
      b.disabled=!v;
      b.textContent=w.role+' '+v+'%';
      b.title=b.textContent+' · '+w.at.toFixed(2)+' s';
      b.setAttribute('aria-pressed',String(w===active));
      b.onclick=()=>{active=w;paint();seek(w.row)};
      return b;
    }));
    const marker=strip.children[layout.indexOf(active)];
    if(marker.offsetLeft<scroll.scrollLeft||marker.offsetLeft+marker.offsetWidth>scroll.scrollLeft+scroll.clientWidth)
      scroll.scrollLeft=marker.offsetLeft-(scroll.clientWidth-marker.offsetWidth)/2;
    $('sectionHint').textContent=active.role==='cue'?'Timing fallback · cited window only':
      'Selected '+active.role+' at '+active.at.toFixed(2)+' s · '+patch.automation.spans.length+' active phrases · tap to audition';
  }
  function apply(text){
    edit();
    try{
      const levels=compile(text);
      const next=automation(levels,limits(),layout,patch.section);
      patch.automation=next;patch.amount=levels[patch.section];
      if(!levels[active.role]){
        active=layout.find(w=>w.role===patch.section);
        seek(active.row);
      }
      paint();
    }catch(e){dirty=true;$('sectionError').textContent=e.message}
  }
  code.oninput=()=>{
    edit();dirty=true;$('resetEnvelope').hidden=false;
    for(const {input} of controls.values())input.disabled=true;
    for(const button of $('sectionLane').children)button.disabled=true;
    $('sectionError').textContent='Apply the edit before approval.';
  };
  $('resetEnvelope').onclick=()=>{edit();paint()};
  $('exportEnvelope').onclick=()=>{
    if(!patch||!locked||dirty)return;
    const link=document.createElement('a');
    link.download='Automation-'+patch.id+'.mleko';
    link.href=URL.createObjectURL(new Blob([source(patch.automation.levels)+'\n'],{type:'text/plain'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  $('applyEnvelope').onclick=()=>apply(code.value);
  return {
    get dirty(){return dirty},
    open(item,kept){
      patch=item.patch;locked=kept;
      layout=layoutFor(pair(),item.row);
      active=layout.find(w=>w.at===item.row.mix.at);
      const caps=limits();
      if(!patch.automation){
        const raw=Object.fromEntries(roles.map(key=>[key,0]));
        raw[patch.section]=patch.amount;raw.fade=caps.fade;
        patch.automation=automation(compile(source(raw)),caps,layout,patch.section);
      }
      controls=new Map();
      $('sectionControls').replaceChildren();
      for(const key of [...new Set(layout.map(w=>w.role)),'fade']){
        const host=document.createElement('label'),input=document.createElement('input'),label=document.createElement('span');
        input.type='range';input.dataset.role=key;
        input.min=key==='fade'?10:key===patch.section?1:0;
        input.max=key==='fade'?2000:caps[key];
        input.oninput=()=>apply(source({...patch.automation.levels,[key]:Number(input.value)}));
        controls.set(key,{input,label});
        host.append(label,input);$('sectionControls').append(host);
      }
      paint();
    },
    lock(){locked=true;paint()},
    clear(){patch=layout=active=controls=null;dirty=false;code.value='';$('sectionLane').replaceChildren();$('sectionControls').replaceChildren()}
  };
}
