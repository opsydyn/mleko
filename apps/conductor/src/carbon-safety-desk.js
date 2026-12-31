// Device-only state stays outside the score and session. A saved project
// must never turn up a monitor, unmute a cue bus or opt into sharing source.
function installSafetyDesk({io,cinema,linked,read,act,sync}){
  const store=createSafeguardStore(globalThis,'mleko-perform-v1'),dialog=$('safeDialog'),storage=navigator.storage;
  const mib=1048576;
  let archive=false,items=[],available,notice='',estimate=null,timer,checking=false;
  let live=false,deferred=false,volatile=false,pending,closed=false,revision=0;
  const format=n=>n>=1024*mib?(n/1024/mib).toFixed(2)+' GiB':(n/mib).toFixed(1)+' MiB';
  const elapsed=t=>pad(floor(t/3600))+':'+pad(floor(t/60)%60)+':'+pad(floor(t)%60);
  const wantsLive=()=>!!(linked()&&cinema.read().enabled);
  const budget=()=>safeguardBudget(estimate,context.sampleRate,live?!deferred&&wantsLive():wantsLive());
  const status=msg=>put($('safeGuardStatus'),msg);
  const media=()=>archive?'Archive with score':'Public · no source';
  const motion=()=>movieReduced?'still':'full';
  function paint(row,capturing){
    const b=budget(),film=row.film;
    const saved=row.hasTake&&!capturing;
    const failed=film.live?.status==='failed';
    const protectedTime=row.committed>0&&row.media==='opfs'?elapsed(row.committed/context.sampleRate):'';
    const space=b.seconds==null?'Space unknown':b.seconds<60?'~'+b.seconds+'s left':'~'+floor(b.seconds/3600)+'h '+pad(floor(b.seconds/60)%60)+'m left';
    put($('safeClock'),(protectedTime?'Saved '+protectedTime+' · ':'')+space);
    const combined=saved?row.paired:linked(),mode=saved||film.recording?film.motion:motion();
    const movie=combined?(saved?(film.live?.status==='ready'?'Movie ready':'Render later'):
      failed||deferred||!film.enabled?'Render later':'Movie'):'';
    put($('safeTracks'),combined?'L/R + Score · '+movie+' · '+mode:'Stereo only');
    const risk=row.error||notice||(available===false?(volatile?'Temporary recording only. Export before closing.':'No recovery storage. Open Recovery before recording.'):
      b.low?'Low recording space. Free storage before the next take.':
      failed?'Live movie stopped. Keep recording and render the movie after STOP.':
      deferred&&capturing?'Movie deferred to reserve space for audio.':'');
    $('safeAlert').hidden=!risk;put($('safeAlert'),risk);
    $('safeRack').dataset.alert=String(!!risk);
    if(dialog.open){
      put($('safeQuota'),(b.free==null?'Storage estimate unavailable':format(b.free)+' estimated free · '+space)+
        ' · '+(b.defer?'Live video will defer for audio safety':wantsLive()?'Live video and stereo':'Stereo budget')+' · '+media());
      $('safeClean').disabled=capturing||row.busy;
      $('safeScore').hidden=!row.paired;
      $('safeUnload').hidden=!row.id;
      $('safeScore').disabled=$('safeUnload').disabled=capturing||row.busy;
    }
  }
  async function measure(){
    try{estimate=await storage.estimate();}catch{estimate=null;}
    if(!closed)sync();
  }
  async function check(){
    if(checking||closed)return;
    checking=true;
    try{
      await measure();
      if(!live||closed||read().status!=='recording')return;
      const b=budget();
      if(b.defer&&!deferred){deferred=true;cinema.protectAudio();}
      if(b.stop){
        notice='Stopped early to protect the take. Check recovery and free storage.';
        await act('stop');
      }
    }finally{checking=false;}
  }
  function finish(){
    live=false;
    clearInterval(timer);
    void refreshList();
  }
  async function preflight(monitor=true,current=()=>true,survey=true){
    notice='';deferred=false;
    if(survey)await Promise.all([measure(),refreshList()]);
    else await measure();
    if(!current())return false;
    if(!available&&!volatile)throw Error('Recovery unavailable. Open Recovery to enable temporary recording.');
    const b=budget();
    if(b.low)throw Error('Under 32 MiB available. Free storage before recording.');
    deferred=b.defer||!available;
    if(monitor){
      clearInterval(timer);
      live=true;
      timer=setInterval(check,2000);
    }
    return !deferred;
  }
  async function open(rate,info,snapshot){
    if(!available&&volatile)return null;
    return store.open(rate,info,snapshot);
  }
  const recover=id=>store.recover(id,engine.sync,info=>safeguardReader(info,engine,{
    makeMap:createDuplexMap,makeTape:createCinemaTape,makePass:createGesturePass,syntax:carbonSyntax
  }));
  function cancel(){
    pending=null;$('safeConfirm').hidden=true;$('safeList').inert=false;
  }
  function confirm(label,description,fn){
    pending=fn;
    put($('safeQuestion'),description);put($('safeAccept'),label);
    $('safeConfirm').hidden=false;$('safeList').inert=true;
    $('safeCancel').focus();
  }
  function showItems(){
    const list=$('safeList');
    list.replaceChildren();
    if(!items.length)put(list,available?'No local takes yet.':'No recovery storage here.');
    for(const entry of items){
      const line=document.createElement('div'),desc=document.createElement('b'),detail=document.createElement('span');
      desc.textContent=entry.date?new Date(entry.date).toLocaleString():'Incomplete metadata';
      const length=entry.frames?elapsed(entry.frames/entry.rate)+' · '+format(entry.bytes):'Interrupted or recording';
      detail.textContent=entry.broken?'No readable index':length+' · '+(entry.linked?'Linked':'Stereo')+(read().id===entry.id?' · Loaded':'');
      desc.append(detail);line.append(desc);
      function button(name,fn,disabled){
        const el=document.createElement('button');el.textContent=name;el.type='button';
        el.disabled=!!disabled;el.onclick=fn;line.append(el);
      }
      const busy=read().armed||read().busy||['starting','recording','stopping'].includes(read().status);
      button('Recover',()=>confirm('Recover','Replace the loaded take and movie? The decks and your current score stay in place. Save the finished movie first.',async()=>{
        status('Checking audio, timing and stage data…');
        if(await act('recover',entry.id))dialog.close();
        else status(read().error||'Stop recording before opening a take.');
      }),busy||entry.broken);
      button('Remove',()=>confirm('Remove','Permanently remove this local recovery copy? Your exported files stay intact.',async()=>{
        await store.erase(entry.id);await refreshList();await measure();status('Local copy removed.');
      }),busy||entry.id===read().id);
      list.append(line);
    }
  }
  async function refreshList(){
    const stamp=++revision;
    let next;
    try{next=await store.list();}
    catch{next=null;}
    if(closed||stamp!==revision)return;
    available=!!next;items=next??[];
    $('safeTemp').hidden=available;
    if(dialog.open&&!pending)showItems();
    sync();
  }
  async function persistence(){
    const held=await storage?.persisted?.().catch(()=>false);
    $('safePersist').disabled=held||!storage?.persist;
    put($('safePersistence'),held?'Persistent storage granted. Keep an exported copy as well.':
      'Browser storage can be evicted. Keep on device requests persistent storage. Clear unused movie files removes only abandoned Safeguard movie copies.');
  }
  $('safePersist').onclick=async()=>{
    try{status(await storage.persist()?'Persistent storage enabled.':'Persistence was not granted. Export important takes.');}
    catch(e){status(e.message);}
    await persistence();
  };
  $('safeTemp').onclick=()=>{
    volatile=!volatile;
    put($('safeTemp'),volatile?'Disable temporary recording':'Allow temporary recording');
    status(volatile?'Temporary takes have no recovery. Download the WAV before leaving.':'Recovery required.');
  };
  $('safeClean').onclick=()=>confirm('Clear files','Remove unused temporary movies left by closed Safeguard tabs? This keeps local take checkpoints and downloads.',async()=>{
    status('Cleared '+format(await cleanCinemaCache())+' of unused movie files.');await measure();
  });
  $('safeCancel').onclick=cancel;
  $('safeAccept').onclick=async()=>{
    const action=pending;cancel();
    try{await action?.();}catch(e){status(e.message);}
  };
  $('safeScore').onclick=()=>void act('score');
  $('safeUnload').onclick=()=>confirm('Unload','Unload the take and temporary movie? Save any finished movie first. The recovery copy stays on this device.',async()=>{
    if(await act('unload')){await refreshList();status('Take unloaded. The local copy is still available.');}
    else status(read().error||'Cannot unload during capture.');
  });
  $('safeClose').onclick=()=>dialog.close();
  dialog.onclose=cancel;
  $('safeLevel').oninput=e=>{io.monitorOutput.set({level:e.target.valueAsNumber/100});hardware?.sync();};
  function key(id){
    if(id==='safeLibrary'){
      status(read().error||notice);showItems();dialog.showModal();
      void measure();void refreshList();void persistence();
    }
    if(id==='safeMute')io.monitorOutput.set({muted:!io.monitorOutput.state.muted});
    if(id==='safeMotion'&&!read().safety.locked)movieReduced=!movieReduced;
    if(id==='safeShare'&&!read().busy)archive=!archive;
    sync();traceControls?.panelChanged();
  }
  void refreshList();void measure();
  return {key,paint,preflight,open,finish,recover,refreshList,
    get archive(){return archive;},
    get state(){return {archive,still:movieReduced,mute:io.monitorOutput.state.muted,
      available,recoveries:items.length,free:budget().free,deferred};},
    announce(text){notice=text;},
    dispose(){closed=true;clearInterval(timer);}
  };
}
