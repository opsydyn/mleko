// The set list follows the recording. The two load controls always target
// physical decks, even after the musical leader has changed.
function installContinuous(setList,act){
  const strip=$('setRack'),dialog=$('setDialog'),rows=$('setRows');
  const keys=[$('setA'),$('setB')];
  let previous,revision='',nextUpdate=0;
  function show(){
    const items=setList(),active=takeControls.capturing;
    put($('setHint'),active?'Recording · Times mark when each source became ready. Stop recording to download originals.':
      'Load times follow the recorded stereo clock. The first two tracks were mounted at the start.');
    const saved=items.filter(item=>item.file).length;
    put($('setSources'),saved?
      'Save a session to keep all '+saved+' original file'+(saved===1?'':'s')+'. Recovery keeps the mix, stage, gestures and set list.':
      'No original files attached. Replay uses the recorded stereo mix and stage.');
    rows.replaceChildren();
    for(const [index,item] of items.entries()){
      const li=document.createElement('li'),time=document.createElement('b'),title=document.createElement('span');
      const detail=document.createElement('small'),s=item.seconds;
      time.className=item.deck?'setDeckB':'setDeckA';
      time.textContent=letters[item.deck]+'  '+pad(floor(s/3600))+':'+pad(floor(s/60)%60)+':'+pad(floor(s%60))+'.'+String(floor(s*1000)%1000).padStart(3,'0');
      title.textContent=item.name;
      detail.textContent='Frame '+item.frame.toLocaleString()+(item.file?' · '+item.file:'');
      title.append(detail);li.append(time,title);
      if(!active){
        const cue=document.createElement('button');
        cue.textContent='Cue';cue.title='Move the take to '+item.name;
        cue.onclick=()=>{
          dialog.close();
          takeControls.seek(item.frame).catch(e=>notify(e.message));
        };
        li.append(cue);
      }
      if(item.file&&!active){
        const get=document.createElement('button');
        get.textContent='Original';get.title='Download '+item.file;
        get.onclick=()=>act('track',index);li.append(get);
      }
      rows.append(li);
    }
  }
  $('setOpen').onclick=()=>{show();dialog.showModal();};
  $('setClose').onclick=()=>dialog.close();
  keys.forEach((key,i)=>key.onclick=()=>views[i].local.click());
  function paint(film,linked,live){
    const visible=!!film?.names&&(!live||linked);
    strip.hidden=!visible;
    if(!visible){
      if(dialog.open)dialog.close();
      if(previous){
        previous=null;
        rows.replaceChildren();
        put($('setStatus'),'');
      }
      return;
    }
    const now=performance.now(),signature=[film.loads.length,linked,live,...busy].join('/');
    if(film===previous&&signature===revision&&now<nextUpdate)return;
    if(dialog.open&&(film!==previous||signature!==revision))show();
    previous=film;revision=signature;nextUpdate=now+120;
    put($('setCount'),pad(2+film.loads.length));
    const idle=[];
    keys.forEach((key,i)=>{
      key.hidden=!linked;
      key.disabled=!linked||!takeControls?.captureToken||busy[i]||!transport.canReplaceIdle(i);
      if(!key.disabled)idle.push(letters[i]);
      put(key,busy[i]?'Reading '+letters[i]:key.disabled?'Hold '+letters[i]:'Load '+letters[i]);
      key.title=key.disabled?'Keep this deck in place':'Choose the next track for '+letters[i];
    });
    const last=film.loads.at(-1),summary=last?last.name+' loaded on '+letters[last.deck]:film.names.join('  /  ');
    const ready=last&&idle.includes(letters[last.deck]);
    const status=busy.some(Boolean)?'Preparing track · Current sources stay in place':
      !linked?'Recorded  /  '+summary:
      ready?letters[last.deck]+' · '+last.name+'   /   Ready to play':
      idle.length?'Drop the next track on '+idle.join(' or ')+'   /   '+summary:
      'Both decks held · Finish the handoff or pause a deck and release cue';
    put($('setStatus'),status);$('setStatus').title=status;
  }
  return {paint};
}
