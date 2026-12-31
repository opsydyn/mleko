// Local editing aids. The same checked text and undo stack drive the controls,
// the source pane and recovery. Only the Blood compiler decides validity.
export function installScoreAssist({read,replace,current,visual}){
  const el=id=>document.getElementById('ce-'+id);
  const dialog=document.getElementById('studio'),code=el('code'),ink=el('highlight');
  const stack=code.parentNode;
  const create=(tag,id,label)=>{
    const node=document.createElement(tag);
    node.id='ce-'+id;
    if(label)node.textContent=label;
    if(tag==='button')node.type='button';
    return node;
  };
  const row=create('div','assist');
  const suggest=create('button','suggest','Complete');
  suggest.title='Suggest a rule or value (Ctrl+Space)';
  const position=create('span','position');
  const jump=create('button','jump','Go to error');
  jump.title='Select the problem in the score (F8)';
  jump.hidden=true;
  const keep=create('input','retain');
  keep.type='checkbox';
  const label=create('label','privacy','Keep on device');
  label.prepend(keep);
  label.title='By default, drafts last for this tab. Check to keep this score on this device between visits. Audio is never stored.';
  const note=create('span','draft-state');
  note.setAttribute('role','status');
  row.append(position,suggest,jump,note,label);
  stack.after(row);
  const menu=create('div','choices');
  menu.setAttribute('role','listbox');
  menu.setAttribute('aria-label','Score completions');
  menu.hidden=true;
  stack.append(menu);
  code.setAttribute('aria-autocomplete','list');
  code.setAttribute('aria-controls',menu.id);
  code.setAttribute('aria-describedby','ce-message');
  code.setAttribute('aria-keyshortcuts','Control+Space F8');

  // Retain text only, never decoded recordings, filenames or transport data.
  // A tab snapshot survives reload. Device persistence requires an explicit
  // choice. Storage is optional, in particular for sandboxed file: URLs.
  const banner=create('div','recovery'),info=create('span','recovery-label');
  const restore=create('button','recover','Restore');
  const discard=create('button','discard','Discard');
  banner.hidden=true;
  banner.append(info,restore,discard);
  dialog.querySelector('.ce-bar').after(banner);
  let scope=0;
  for(const c of location.pathname)scope=(Math.imul(scope,31)+c.charCodeAt(0))>>>0;
  const slot='mleko.carbon.draft.v1.'+scope;
  let active=false,pending=null,snapshot=null;
  const access=(device,op)=>{
    try{return op(device?window.localStorage:window.sessionStorage);}
    catch{return null;}
  };
  // Large scores can exceed Web Storage quota. Device opt-in alone may
  // spill these drafts to IndexedDB. A tiny pointer in the same slot keeps
  // the existing recovery and discard flow. Tab-only drafts never spill.
  function deviceDraft(action,ref,text){
    return new Promise(resolve=>{
      const open=indexedDB.open('mleko.carbon.drafts',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('drafts');
      open.onerror=()=>resolve(null);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('drafts',action==='get'?'readonly':'readwrite');
        const drafts=tx.objectStore('drafts');
        const req=action==='put'?drafts.put(text,ref):drafts[action](ref);
        tx.oncomplete=()=>resolve(action==='get'?req.result:true);
        tx.onabort=()=>resolve(null);
        db.close();
      };
    }).catch(()=>null);
  }
  function load(device){
    return access(device,storage=>{
      const stored=storage.getItem(slot),value=JSON.parse(stored);
      if(!Number.isFinite(value?.time))return null;
      if(typeof value.text==='string')return {text:value.text,time:value.time,device,stored};
      if(device && typeof value.ref==='string' && value.ref.startsWith(slot+'.'))
        return {ref:value.ref,time:value.time,device,stored};
      return null;
    });
  }
  function erase(entry){
    if(entry?.stored)access(entry.device,storage=>{
      // Another tab may have replaced the persisted draft meanwhile.
      if(storage.getItem(slot)===entry.stored)storage.removeItem(slot);
    });
    if(entry?.ref)deviceDraft('delete',entry.ref);
  }
  function status(value){
    if(note.textContent!==value)note.textContent=value;
  }
  function save(){
    if(!active||pending)return;
    const {text}=read();
    if(text===current()){
      erase(snapshot);snapshot=null;status('');return;
    }
    if(snapshot?.text===text && snapshot.device===keep.checked)return;
    const time=Date.now(),device=keep.checked;
    const stored=text.length<=5*1024*1024?JSON.stringify({time,text}):null;
    const saved=stored && access(device,s=>{s.setItem(slot,stored);return true;});
    if(snapshot && (snapshot.device!==device || !saved || snapshot.ref))erase(snapshot);
    const entry=snapshot={text,time,device,stored:saved?stored:null};
    if(!saved && device){
      status('Saving…');
      const ref=entry.ref=slot+'.'+time+'.'+Math.random();
      deviceDraft('put',ref,text).then(ok=>{
        if(entry!==snapshot && entry!==pending){erase(entry);return;}
        const pointer=JSON.stringify({time,ref});
        if(ok && access(true,s=>{s.setItem(slot,pointer);return true;}))entry.stored=pointer;
        else{
          erase(entry);entry.ref=null;entry.device=false;
          if(active)keep.checked=false;
        }
        if(active && snapshot===entry)savedStatus(entry);
        if(active && pending===entry)offer();
      });
    }else savedStatus(entry);
  }
  function savedStatus({stored,device}){
    status(stored?(device?'On device':'In tab'):'In memory');
    note.title=stored?(device?'Draft saved locally until applied or discarded.':'Reload this tab to recover the draft.'):
      'Browser storage unavailable. Save a checked score before leaving this page.';
  }
  function offer(){
    keep.disabled=!!pending;
    banner.hidden=!pending;
    if(!pending)return;
    const when=new Date(pending.time).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'});
    info.textContent='Unapplied score · '+when+(pending.device?' · On device':' · This tab');
  }
  function open(){
    hide();
    // Never save the newly opened example over an unread recovery.
    const tab=load(false),device=load(true);
    pending=snapshot??tab??device;
    snapshot=null;
    keep.checked=!!pending?.device;
    status('');
    active=true;
    offer();
    cursor();
  }
  function close(){
    if(dialog.open)return;
    active=false;
    snapshot=pending??snapshot;
    pending=null;
    hide();
  }
  function applied(){
    active=false;
    erase(snapshot);
    snapshot=null;
    keep.checked=false;
  }
  keep.onchange=save;
  restore.onclick=async()=>{
    if(!pending)return;
    const entry=pending;
    if(entry.ref && typeof entry.text!=='string'){
      const text=await deviceDraft('get',entry.ref);
      if(pending!==entry)return;
      if(typeof text!=='string'){status('Draft unavailable');return;}
      entry.text=text;
    }
    snapshot=pending;pending=null;offer();
    if(matchMedia('(max-width:835px)').matches)dialog.querySelector('[data-view=source]').click();
    replace(snapshot.text);
    if(snapshot)savedStatus(snapshot);
    code.focus();
  };
  discard.onclick=()=>{
    erase(pending);pending=null;keep.checked=false;offer();save();
  };

  // The compiler indexes the original UTF-16 text, including CRLF. The
  // textarea exposes a single LF and the highlighted text retains both.
  const toField=(text,i)=>text.slice(0,i).replace(/\r\n?/g,'\n').length;
  function locate(index){
    const walk=document.createTreeWalker(ink,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walk.nextNode())){
      if(index<node.length)return {node,index};
      index-=node.length;
    }
  }
  let problem=null;
  function diagnose(){
    const {draft,text,syntax}=read();
    problem=null;
    jump.hidden=draft.ok;
    code.setAttribute('aria-invalid',String(!draft.ok));
    if(draft.ok)return;
    const start=Math.min(text.length,Math.max(0,draft.offset??0));
    const token=syntax.partsNear(start).find(t=>t.start<=start && t.end>start);
    const end=token && !/^\s/.test(token.text)?token.end:start;
    problem=[toField(text,start),toField(text,end)];
    const found=locate(start);
    if(!found)return;
    const {node,index}=found,range=document.createRange();
    range.setStart(node,index);
    range.setEnd(node,Math.min(node.length,index+end-start));
    const mark=create('mark','fault');
    mark.title=draft.message;
    range.surroundContents(mark);
    jump.setAttribute('aria-label','Go to error on line '+draft.line+', column '+draft.column);
  }
  function reveal(){
    if(!problem)return;
    hide();code.focus();code.setSelectionRange(...problem);
    const mark=el('fault');
    if(mark){
      const rect=mark.getBoundingClientRect(),box=code.getBoundingClientRect();
      code.scrollTop+=rect.top-box.top-code.clientHeight/3;
      code.scrollLeft+=rect.left-box.left-code.clientWidth/3;
      ink.scrollTop=code.scrollTop;ink.scrollLeft=code.scrollLeft;
    }
    cursor();
  }
  jump.onclick=reveal;
  function cursor(){
    const {syntax}=read();
    const before=code.value.slice(0,code.selectionStart);
    let column=1;
    for(const c of before.slice(before.lastIndexOf('\n')+1))column++;
    const value='Ln '+syntax.lineAt(syntax.sourceOffset(before.length))+' · '+column;
    if(position.textContent!==value)position.textContent=value;
  }

  const sections=['buildup','drop','breakdown'];
  const roles=['vocals','drums','bass','harmony'];
  const pitches=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  const notes=['auto','none',...pitches.flatMap(n=>[n+'_major',n+'_minor'])];
  const parameters={
    local:'ink trim tempo origin',carbon:'master cycle',lock:'to pitch offset enabled',
    pace:'speed',phrase:'length search confidence enabled',pair:'weight',cue:'at',
    harmony:'mode limit confidence change enabled',key:'at value',
    hotcue:'pad at',beatloop:'at length enabled',relay:'mode at window fade',
    transition:'to anticipate duration arrive harmony tension bass resolve enabled',
    timbre:'formants bass transients enabled',stem:'gain motion depth mute solo',
    sidechain:'by depth',counterpoint:'enabled',scene:'fade vocals drums bass harmony',
    conduct:'every fade confidence enabled',arrange:'priority vocals drums bass harmony',
    at:'mix pull scatter',duck:'by depth',echo:'by delay send',on:'pull scatter flash mix'
  };
  if(visual?.controlTargets)parameters.control='by';
  if(visual)parameters.project='by depth';
  function candidates(text,syntax,start,end){
    const prefix=syntax.partsNear(start).filter(t=>t.end<=start && t.kind!=='comment' && !/^\s/.test(t.text)).map(t=>t.text);
    const prev=prefix.at(-1),field=prefix.at(-2);
    const deckNames=syntax.decks.map(d=>d.name).filter(Boolean);
    const [a='dawn',b='dusk']=deckNames;
    const decks=[a,b];
    const open=prefix.lastIndexOf('('),brace=prefix.lastIndexOf('{');
    const inside=open>prefix.lastIndexOf(')');
    const cmd=inside?prefix[open-1]:brace>prefix.lastIndexOf('}')?
      (prefix[brace-4]==='on'?'on':prefix.slice(0,brace).lastIndexOf('transition')>prefix.slice(0,brace).lastIndexOf('carbon')?'transition':''):'';
    const arg=prefix[open+1];
    if(cmd==='gesture' && visual?.gestureTargets){
      const names=visual.gestureTargets({decks:decks.map(name=>({name}))})
        .filter(name=>syntax.stems.some(Boolean)||!decks.includes(name.split('.')[0])||visual.projectionTargets.includes(name));
      if(prev==='.')return names.filter(n=>n.startsWith(field+'.')).map(n=>n.split('.')[1]);
      if(prev==='(')return [...new Set(names.map(n=>n.split('.')[0]))];
      if(prev===','){
        const index=prefix.slice(open).filter(t=>t===',').length;
        if(index===1)return ['0beat','1beat','2beat','4beat','8beat','16beat'];
        if(index===2)return ['0','0.25','0.5','0.75','1'];
        if(index===3)return ['linear','smooth','hold','release'];
      }
      return [];
    }
    if(cmd==='control' && visual?.controlTargets){
      const names=visual.controlTargets({decks:decks.map(name=>({name}))});
      if(prev==='.')return names.filter(n=>n.startsWith(field+'.')).map(n=>n.split('.')[1]);
      if(prev==='(')return [...new Set(names.map(n=>n.split('.')[0]))];
      if(prev===':'&&field==='by')return ['cc(1, 16)','note(1, 36)','osc("/port/level")'];
    }
    if(cmd==='project' && visual){
      const sources=visual.projectionSources({decks:decks.map(name=>({name}))});
      const names=prefix.slice(open).includes('by')?sources:visual.projectionTargets;
      if(prev==='.')return names.filter(n=>n.startsWith(field+'.')).map(n=>n.split('.')[1]);
      if(prev==='('||prev===':'&&field==='by')return [...new Set(names.map(n=>n.split('.')[0]))];
    }
    if(prev==='.'){
      if(['sidechain','stem'].includes(cmd))return roles;
      if(['echo','duck'].includes(cmd))return ['energy','bass','air','hit'];
      return field==='transition'?[...sections,'tension','resolve']:sections;
    }
    if(prev==='on')return [...new Set([...decks,'transition'])];
    if(prev===':'){
      if((cmd==='scene'||cmd==='arrange')&&roles.includes(field))
        return [...decks,'both','rest',...(cmd==='arrange'?['auto','focus','other','scene']:[])];
      if(cmd==='hotcue'&&field==='pad')return ['1','2','3','4'];
      if(cmd==='beatloop'&&field==='length')return ['0.5beat','1beat','2beat','4beat','8beat','16beat'];
      if(cmd==='relay'&&field==='mode')return ['auto','space','impact','blend','fixed'];
      if(field==='by'||field==='to')return cmd==='sidechain'?decks:decks.filter(d=>d!==arg);
      const options={
        ink:['ice','peach','cream','rose','gold','lime','orange'],tempo:['auto'],origin:['auto'],
        master:decks,pitch:['preserve'],mode:['compatible','exact'],harmony:['compatible','exact'],
        arrive:sections,tension:['gradual','linear'],bass:['exchange','blend'],
        resolve:['native_key','matched_key'],value:notes,motion:['veil','sparks','rings','threads','none']
      };
      if(['mute','solo','enabled'].includes(field))return ['true','false'];
      return Object.hasOwn(options,field)?options[field]:[];
    }
    if(prev==='('){
      if(['duck','echo','cue','hotcue','beatloop','stem','key','sidechain','transition','lock'].includes(cmd))return decks;
      if(cmd==='pair')return sections;
      if(cmd==='relay')return roles;
      if(cmd==='arrange')return ['flow',...sections];
    }
    if(cmd && Object.hasOwn(parameters,cmd)){
      const fields=parameters[cmd].split(' ').filter(name=>!prefix.slice(Math.max(open,brace)).includes(name));
      return fields.map(f=>f+(/^\s*:/.test(text.slice(end))?'':': '));
    }
    // Offer complete templates for fresh statements and preserve the arguments
    // of an existing call when repairing just its name.
    const names={
      duck:'('+a+', by: '+b+'.bass, depth: 0.3)',
      echo:'('+a+', by: '+b+'.hit, delay: 0.5beat, send: 0.3)',
      on:' '+a+'.drop { pull: 0.8, scatter: 0.5, flash: 0.9 }',
      hotcue:'('+a+', pad: '+(syntax.hotcues[0].indexOf(null)+1||1)+', at: 0beat)',
      beatloop:'('+(syntax.beatloops[0]?b:a)+', at: 0beat, length: 4beat, enabled: false)',
      cue:'('+a+'.drop, at: 16beat)',pair:'(drop, weight: 1)',
      phrase:'(length: 16beat, search: 32beat, confidence: 0.65, enabled: true)',
      stem:'('+a+'.vocals, gain: 1, motion: veil, depth: 0.85, mute: false, solo: false)',
      sidechain:'('+a+'.harmony, by: '+b+'.vocals, depth: 0.35)',
      key:'('+a+', at: 0beat, value: C_major)',
      harmony:'(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)',
      timbre:'(formants: 0.85, bass: 0.9, transients: 0.8, enabled: true)',
      at:'(0beat, mix: 0.5, pull: 0.5, scatter: 0.1)',pace:'(0beat, speed: 1)',
      lock:'('+b+', to: '+a+', pitch: preserve, offset: 0beat, enabled: true)',
      scene:'(0beat, fade: 0.5beat, vocals: '+a+', drums: '+b+', bass: '+a+', harmony: '+b+')',
      counterpoint:'(enabled: true)',conduct:'(every: 2beat, fade: 0.5beat, confidence: 0.65, enabled: true)',
      arrange:'(drop, priority: 1, vocals: other, drums: focus, bass: focus, harmony: auto)',
      relay:'('+(roles.find((_,i)=>!syntax.relays[i])??'vocals')+', mode: auto, at: 0beat, window: 2beat, fade: 1beat)',
      transition:'('+a+', to: '+b+') { anticipate: 32beat duration: 8beat arrive: drop harmony: compatible tension: gradual bass: exchange resolve: native_key }',
      source:' '+a+' : Deck = local(ink: ice, trim: 1)',carbon:'(master: '+a+', cycle: 16beat) { }',
      local:'(ink: ice, trim: 1)',score:' "Carbon" { }'
    };
    const free=visual?.projectionTargets.find(t=>!syntax.projections.some(p=>p.target===t));
    if(free)names.project='('+free+', by: '+a+'.energy, depth: 0.8)';
    if(visual?.gestureTargets){
      const used=new Set();
      for(const point of syntax.gestures)if(point.target==='mix.position')used.add(+point.beat.text);
      let beat=0;
      while(used.has(beat))beat+=4;
      if(beat>1000000){
        beat=0;
        while(used.has(beat))beat+=0.25;
      }
      names.gesture='(mix.position, '+beat+'beat, 0.5, linear)';
    }
    if(visual?.controlTargets){
      const target=visual.controlTargets({decks:decks.map(name=>({name}))})
        .find(t=>!syntax.controls.some(b=>b.target===t && b.protocol==='midi'));
      if(target)names.control='('+target+', by: cc(1, 1))';
    }
    const existing=/^\s*\(/.test(text.slice(end));
    return Object.keys(names).map(name=>existing?name:name+names[name]);
  }

  let choices=[],activeIndex=0,edit;
  function hide(){
    choices=[];edit=null;menu.hidden=true;
    code.removeAttribute('aria-activedescendant');
  }
  function select(index){
    activeIndex=(index+choices.length)%choices.length;
    const target=menu.children[activeIndex];
    for(const el of menu.children)el.setAttribute('aria-selected',String(el===target));
    code.setAttribute('aria-activedescendant',target.id);
    if(target.offsetTop<menu.scrollTop)menu.scrollTop=target.offsetTop;
    if(target.offsetTop+target.offsetHeight>menu.scrollTop+menu.clientHeight)
      menu.scrollTop=target.offsetTop+target.offsetHeight-menu.clientHeight;
  }
  function commit(i){
    if(!edit || read().text!==edit.text)return hide();
    const {text,start,end}=edit;
    const value=choices[i];
    const next=text.slice(0,start)+value+text.slice(end);
    const at=toField(next,start+value.length);
    hide();
    replace(next);
    code.focus();code.setSelectionRange(at,at);
    cursor();
  }
  function complete(explicit=false){
    hide();
    const {syntax,text}=read();
    const caret=syntax.sourceOffset(code.selectionStart),right=syntax.sourceOffset(code.selectionEnd);
    const token=syntax.partsNear(caret).find(t=>t.start<caret && t.end>=caret);
    if(token && (token.kind==='comment'||token.text.startsWith('"')))return;
    const word=token && /^[A-Za-z_]\w*$/.test(token.text) && caret===right;
    const start=word?token.start:caret,end=word?token.end:right;
    const prefix=text.slice(start,caret).toLowerCase();
    if(!explicit&&!prefix&&text[caret-1]!=='.')return;
    const items=candidates(text,syntax,start,end);
    choices=items.filter(v=>v.toLowerCase().startsWith(prefix) && (explicit||v!==text.slice(start,end)));
    if(!choices.length){
      if(explicit)position.textContent='No matches';
      return;
    }
    edit={text,start,end};
    const descriptors={both:'Equal blend',rest:'Silence',auto:'Automatic',focus:'Winning deck',
      other:'Partner',scene:'Written scene',energy:'Overall level',bass:'Low end',air:'Highs',hit:'Transient'};
    menu.replaceChildren(...choices.map((value,i)=>{
      const item=create('div','option-'+i,value);
      item.setAttribute('role','option');item.title=value;
      const deck=syntax.decks.findIndex(d=>d.name===value);
      item.dataset.detail=deck>=0?'Deck '+(deck?'B':'A'):Object.hasOwn(descriptors,value)?descriptors[value]:'';
      item.onclick=()=>commit(i);
      return item;
    }));
    menu.hidden=false;
    // Scroll events can arrive after a completion keystroke.
    ink.scrollTop=code.scrollTop;ink.scrollLeft=code.scrollLeft;
    const box=stack.getBoundingClientRect(),found=locate(caret);
    let x=0,y=0;
    if(found){
      const range=document.createRange();
      range.setStart(found.node,found.index);range.collapse(true);
      const rect=range.getBoundingClientRect();
      x=rect.left-box.left;y=rect.top-box.top;
    }
    const below=y+parseFloat(getComputedStyle(code).lineHeight)+4;
    const top=below+menu.offsetHeight<box.height?below:y-menu.offsetHeight-3;
    menu.style.top=Math.max(0,Math.min(top,box.height-menu.offsetHeight))+'px';
    menu.style.left=Math.max(0,Math.min(x,box.width-menu.offsetWidth-8))+'px';
    select(0);
  }
  suggest.onclick=()=>{code.focus();complete(true);};
  menu.onmousedown=e=>e.preventDefault();
  // Listen on the parent so the editor has already checked the new text.
  stack.addEventListener('input',e=>{
    if(e.target===code && !e.isComposing && e.inputType==='insertText' && e.data?.length===1)
      complete();
  });
  code.addEventListener('blur',hide);
  code.addEventListener('pointerdown',hide);
  code.addEventListener('select',cursor);
  code.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if((e.ctrlKey||e.metaKey)&&e.code==='Space'){
      e.preventDefault();complete(true);return;
    }
    if(!choices.length)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();select(activeIndex+(e.key==='ArrowDown'?1:-1));
    }else if(e.key==='Enter'||(e.key==='Tab'&&!e.shiftKey)){
      e.preventDefault();commit(activeIndex);
    }else if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation();hide();
    }else if(!['Shift','Alt','Control','Meta'].includes(e.key))hide();
  });
  dialog.addEventListener('keydown',e=>{
    if(e.key==='F8' && problem){e.preventDefault();reveal();}
  });
  function refresh(){
    hide();diagnose();cursor();save();
  }
  return {refresh,open,close,applied};
}
