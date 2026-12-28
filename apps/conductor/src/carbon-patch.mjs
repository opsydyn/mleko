// Keep the jacks stable during a performance. The checked score is the only
// source of connected cables and parameter values, even after text edits.
export function installPatchBay({syntax,commit,focus,read}){
  const panel=document.getElementById('ce-patch');
  if(!panel)return ()=>{};
  const signals=['energy','bass','air','hit'], effects=['duck','echo'];
  const sections=['flow','buildup','drop','breakdown'];
  const presets={flow:[.45,.14,0],buildup:[.8,.4,.1],drop:[.92,.76,.8],breakdown:[.28,.08,0]};
  const names=['A','B'];
  const title=s=>s[0].toUpperCase()+s.slice(1);
  const add=(parent,tag,cls,text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    parent.append(node);
    return node;
  };
  const div=(parent,cls)=>add(parent,'div',cls);
  const key=(parent,id,caption,press)=>{
    const slot=div(parent,'patchKey');
    slot.dataset.patchKey=id;
    const button=add(slot,'button','patchProxy',caption);
    button.type='button';
    button.onclick=()=>{if(ready()&&!button.disabled)press();};
    return button;
  };
  const mark=(key,on)=>key.setAttribute('aria-pressed',String(on));
  const ready=()=>!panel.hidden&&!panel.disabled&&panel.closest('dialog').open&&read();
  let sender=0,selected='duck',cueDeck=0,pending=null,drag;
  const route=(s,kind)=>s.routes.find(r=>r.by.text===s.decks[sender].name&&r.kind===kind);
  const cue=(s,i,section)=>s.reactions.find(r=>r.deck===s.decks[i].name&&r.section.text===section);
  const visual=()=>sections.includes(selected);
  const current=s=>visual()?cue(s,cueDeck,selected):route(s,selected);
  function reveal(){
    const rule=current(syntax());
    if(rule)focus(rule);
  }
  function update(text){
    pending=null;
    if(commit(text))reveal();
    refresh();
  }
  function connect(signal,kind){
    const s=syntax(),old=route(s,kind);
    selected=kind;
    pending=null;
    if(old){
      if(old.signal.text!==signal)update(s.replace([[old.signal,signal]]));
      else {refresh();reveal();}
    }else{
      const values=kind==='duck'?'depth: 0.35':'delay: 0.5beat, send: 0.3';
      const line=kind+'('+s.decks[1-sender].name+', by: '+s.decks[sender].name+'.'+signal+', '+values+')';
      update(s.insertAfter(s.routes.at(-1)??s.keys.at(-1),line));
    }
  }
  function reaction(deck,section){
    pending=null;selected=section;cueDeck=deck;
    const s=syntax();
    if(cue(s,deck,section)){refresh();reveal();return;}
    const [pull,scatter,flash]=presets[section];
    const line='on '+s.decks[deck].name+'.'+section+' { pull: '+pull+', scatter: '+scatter+', flash: '+flash+' }';
    update(s.insertAfter(s.reactions.at(-1)??s.routes.at(-1)??s.keys.at(-1),line));
  }
  function toggleMix(){
    const s=syntax(),r=current(s);
    if(!r||!visual())return;
    if(!r.mix){
      update(s.replace([[r.flash,r.flash.text+', mix: 0.5']]));
      return;
    }
    // Keep comments (including commented-out examples) between fields.
    const tokens=s.parts.filter(t=>t.start>=r.flash.end&&t.end<=r.mix.end);
    const changes=tokens.some(t=>t.kind==='comment')
      ?tokens.filter(t=>t.kind!=='comment'&&t.text.trim()).map(t=>[t,''])
      :[[{start:r.flash.end,end:r.mix.end},'']];
    update(s.replace(changes));
  }

  const top=div(panel,'patchBar');
  add(top,'strong','stTitle','Signal patch');
  const direction=names.map((n,i)=>key(top,'from-'+i,n+' → '+names[1-i],()=>{
    sender=i;pending=null;
    if(visual())selected='duck';
    refresh();reveal();
  }));
  const plugs=div(panel,'patchPlugs');
  const left=div(plugs,'patchPorts patchSignals');
  const cable=div(plugs,'patchCables');
  const right=div(plugs,'patchPorts patchTargets');
  cable.innerHTML='<svg viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true"></svg>';
  const svg=cable.firstChild;
  const paths=[...effects,'pending'].map(name=>{
    const p=document.createElementNS(svg.namespaceURI,'g');
    p.setAttribute('class','patchWire '+name);
    for(let i=0;i<3;i++){
      const path=document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('vector-effect','non-scaling-stroke');
      p.append(path);
    }
    svg.append(p);
    return p;
  });
  function wire(p,x1,y1,x2,y2){
    const bend=Math.max(48,(x2-x1)*.52);
    const d='M'+x1+' '+y1+' C'+(x1+bend)+' '+y1+' '+(x2-bend)+' '+y2+' '+x2+' '+y2;
    p.style.display='';
    for(const path of p.children)path.setAttribute('d',d);
  }
  const y=port=>signals.includes(port)?20+40*signals.indexOf(port):40+80*effects.indexOf(port);
  const port=(name,isSource)=>{
    const b=add(isSource?left:right,'button','patchJack');
    b.type='button';
    b.dataset.jack=name;
    add(b,'b','',title(name));
    if(!isSource)add(b,'small');
    add(b,'i').setAttribute('aria-hidden','true');
    b.onclick=e=>{
      if(!ready()||e.detail!==0)return; // Pointer taps are handled on release.
      choose(name);
    };
    b.onpointerdown=e=>{
      if(!ready()||drag||e.button!==0||!e.isPrimary)return;
      b.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,name,active:false};
    };
    return b;
  };
  const ports=Object.fromEntries([...signals,...effects].map(name=>[name,port(name,signals.includes(name))]));
  function choose(name){
    if(pending&&signals.includes(pending)!==signals.includes(name)){
      if(signals.includes(name))connect(name,pending);
      else connect(pending,name);
      return;
    }
    pending=name===pending?null:name;
    if(effects.includes(name)){selected=name;reveal();}
    refresh();
  }
  function hit(e){
    const jack=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-jack]');
    return plugs.contains(jack)?jack.dataset.jack:null;
  }
  function cancel(){
    drag=null;
    paths[2].style.display='none';
    plugs.querySelector('.landing')?.classList.remove('landing');
  }
  plugs.onpointermove=e=>{
    if(drag?.id!==e.pointerId||!ready())return;
    if(!drag.active&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    drag.active=true;
    const rect=svg.getBoundingClientRect();
    const x=(e.clientX-rect.left)*400/rect.width, py=(e.clientY-rect.top)*160/rect.height;
    const source=signals.includes(drag.name),other=hit(e);
    const ok=other&&source!==signals.includes(other);
    plugs.querySelector('.landing')?.classList.remove('landing');
    if(ok)ports[other].classList.add('landing');
    if(source)wire(paths[2],0,y(drag.name),ok?400:x,ok?y(other):py);
    else wire(paths[2],ok?0:x,ok?y(other):py,400,y(drag.name));
  };
  plugs.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const {name,active}=drag,to=hit(e);
    cancel();
    if(!ready())return;
    if(!active&&to===name)choose(name);
    else if(to&&signals.includes(to)!==signals.includes(name)){
      if(signals.includes(name))connect(name,to);else connect(to,name);
    }
  };
  plugs.onpointercancel=plugs.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel();};
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(pending||drag)){
      e.preventDefault();pending=null;cancel();refresh();return;
    }
    const name=e.target.dataset.jack;
    if(!name||!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return;
    e.preventDefault();
    const bank=signals.includes(name)?signals:effects;
    const target=e.key==='ArrowLeft'?signals[0]:e.key==='ArrowRight'?effects[0]:
      bank[(bank.indexOf(name)+(e.key==='ArrowUp'?-1:1)+bank.length)%bank.length];
    ports[target].focus();
  });
  const hint=add(panel,'p','patchHint');
  hint.setAttribute('role','status');

  const detail=div(panel,'patchInspector');
  const bar=div(detail,'patchBar');
  const address=add(bar,'strong','patchAddress');
  const mix=key(bar,'mix','Mix',toggleMix);
  const remove=key(bar,'remove','Remove',()=>{
    const s=syntax(),r=current(s);
    if(r)update(s.removeStatement(r));
  });
  const knobs=div(detail,'patchKnobs');
  const fields={};
  for(const name of ['depth','delay','send','pull','scatter','flash','mix']){
    const field=div(knobs,'patchField');
    const label=add(field,'label','',name==='delay'?'Delay · bt':title(name));
    const dial=div(field,'hw panelPart patchKnob');
    dial.dataset.patchKnob=name;
    const input=add(field,'input');
    input.type='number';input.min=name==='delay'?'0.125':'0';input.max=name==='delay'?'2':'1';
    input.step='any';
    input.id=label.htmlFor='ce-patch-'+name;
    input.onchange=()=>{
      if(!ready())return;
      const s=syntax(),token=current(s)?.[name];
      const num=input.valueAsNumber;
      if(!token||!Number.isFinite(num)||!input.validity.valid||num===Number(token.text)){refresh();return;}
      update(s.replace([[token,String(+num.toFixed(8))]]));
    };
    fields[name]=input;
  }
  const empty=add(detail,'p','patchHint','Choose a signal and a destination to connect them.');
  const bottom=div(panel,'patchBar patchBottom');
  add(bottom,'strong','stTitle','Section cues');
  add(bottom,'span','patchCaption','Tap an unlit key to add a cue.');
  const cues=div(panel,'patchCues');
  const triggers=names.map((n,i)=>{
    add(cues,'b','',n);
    return sections.map((section,k)=>key(cues,i+'-'+section,['Flow','Build','Drop','Break'][k],()=>reaction(i,section)));
  });
  const mixHelp=add(panel,'p','patchHint');
  function refresh(){
    const ok=ready();
    if(!ok){cancel();pending=null;return;}
    const s=syntax();
    if(!s.decks[1])return;
    const deck=s.decks[sender].name,target=s.decks[1-sender].name;
    const r=current(s);
    panel.style.setProperty('--patch-source',ok.decks[sender].ink);
    direction.forEach((el,i)=>{
      mark(el,i===sender);
      el.title='Send '+s.decks[i].name+' to '+s.decks[1-i].name;
    });
    for(const name of signals){
      const port=ports[name];
      port.classList.toggle('connected',s.routes.some(t=>t.by.text===deck&&t.signal.text===name));
      mark(port,name===pending);
      port.setAttribute('aria-label',deck+' '+name+' source');
    }
    effects.forEach((name,index)=>{
      const port=ports[name],rule=route(s,name);
      const readout=!rule?'Open':name==='duck'?Math.round(+rule.depth.text*100)+'%':
        rule.delay.text+' bt · '+Math.round(+rule.send.text*100)+'%';
      port.classList.toggle('connected',!!rule);
      port.classList.toggle('inspected',selected===name);
      mark(port,name===pending);
      port.querySelector('small').textContent=readout;
      port.setAttribute('aria-label',target+' '+name+' · '+(rule?rule.signal.text+' · ':'')+readout);
      if(rule)wire(paths[index],0,y(rule.signal.text),400,y(name));
      else paths[index].style.display='none';
    });
    hint.textContent=pending?(signals.includes(pending)?title(pending)+' ready. Choose Duck or Echo.':
      title(pending)+' selected. Choose a signal to connect it.')+' Esc cancels.':
      'Drag a cable or tap two jacks. Select Duck or Echo to edit.';
    triggers.forEach((slots,i)=>slots.forEach((button,k)=>{
      const section=sections[k],present=!!cue(s,i,section);
      mark(button,present);
      button.title=(present?'Edit ':'Add ')+s.decks[i].name+' '+section;
      button.parentNode.classList.toggle('inspected',visual()&&i===cueDeck&&selected===section);
    }));
    address.textContent=visual()?names[cueDeck]+' · '+title(selected):
      names[sender]+' '+(r?title(r.signal.text):'—')+' → '+names[1-sender]+' '+title(selected);
    detail.dataset.patchBinding=(visual()?cueDeck:sender)+'-'+selected;
    remove.disabled=!r;
    remove.title=visual()?'Remove this section cue':'Disconnect this route';
    mix.parentNode.hidden=!(visual()&&r);
    mark(mix,!!r?.mix);
    mix.title='Override the automatic mix during this section';
    knobs.hidden=!r;empty.hidden=!!r;
    for(const [name,input] of Object.entries(fields)){
      const enabled=!!r?.[name];
      input.parentElement.hidden=!enabled;
      if(enabled)input.value=r[name].text;
    }
    mixHelp.hidden=!visual()||!r?.mix;
    mixHelp.textContent=ok.counterpoint?.enabled?'The Mix override takes effect when Counterpoint is off.':'Set Auto mix to hear the section override.';
    panel.dispatchEvent(new Event('mleko:patch'));
  }
  return refresh;
}
