// The score describes a performance. This player keeps its recordings,
// transport state and optional local device slot separate from the DSL.
function installTakeSurface(){
  const io=transport.takeIO();
  const longplay=typeof installLongplay==='function';
  const session=createCarbonSession(engine.carbon.check,undefined,longplay?'mleko.conductor.longplay':
    typeof installTrace==='function'?'mleko.conductor.trace':typeof installPort==='function'?'mleko.conductor.port':
    hasStage?'mleko.conductor.stage':undefined);
  let slot=null,storage=false,operation='',message='',error=null;
  let take=null,preview=null,closed=false,epoch=0;
  const sync=()=>{if(!closed)hardware?.syncTake();};
  const recorder=createCarbonRecorder(context,io.ceiling,result=>{
    if(closed)return;
    if(result){
      take=result;
      message='Recording limit reached · WAV ready';
      notify(message);
    }
    if(recorder.state.error && !error){
      error=recorder.state.error;message='';
      notify(error);
    }
    sync();
  });
  const capturing=()=>['starting','recording','stopping'].includes(recorder.state.status);
  const restoring=()=>operation==='open'||operation==='restore';
  function read(){
    const r=recorder.state,active=capturing();
    const status=active?r.status:take?'ready':r.status;
    return {
      status,playing:!!preview,hasTake:!!take,busy:!!operation||(!active&&(busy.some(Boolean)||!decks.every(Boolean))),
      files:decks.filter(d=>d?.file).length,slot:slot&&{...slot},storage,message,error,
      sampleRate:active?r.sampleRate:take?.sampleRate??r.sampleRate,
      seconds:preview?.audio.currentTime??(active?r.seconds:take?.seconds??0),
      frames:active?r.frames:take?.frames??0,mode:active?r.mode:take?.mode??r.mode,
      limitSeconds:r.limitSeconds
    };
  }
  async function updateSlot(){
    try{slot=await session.info();storage=true;}
    catch{slot=null;storage=false;}
    sync();
  }
  void updateSlot();
  const urls=new Set();
  function download(blob,name){
    const url=URL.createObjectURL(blob);
    urls.add(url);
    const link=document.createElement('a');
    link.href=url;link.download=name;
    link.click();
    setTimeout(()=>{if(urls.delete(url))URL.revokeObjectURL(url);},30000);
  }
  function stopPreview(){
    if(!preview)return;
    const {audio,node,url}=preview;
    preview=null;
    audio.onended=audio.ontimeupdate=audio.onerror=null;
    audio.pause();
    node.disconnect();
    audio.removeAttribute('src');audio.load();
    URL.revokeObjectURL(url);
    sync();
  }
  async function replay(){
    if(preview){stopPreview();return;}
    if(!take)throw Error('Record a take first');
    // Stream from the Blob. Never expand a second long stereo PCM copy or
    // send it directly to the speakers, bypassing master mute or routing.
    transport.pause();
    const audio=new Audio(),node=context.createMediaElementSource(audio);
    const url=URL.createObjectURL(take.blob);
    const player=preview={audio,node,url};
    node.connect(io.master);
    audio.onended=stopPreview;
    audio.ontimeupdate=()=>{sync();hardware?.syncMeter();};
    audio.onerror=()=>{
      if(preview!==player)return;
      stopPreview();error='Cannot preview this WAV in this browser';notify(error);sync();
    };
    audio.src=url;
    sync();
    try{await Promise.all([context.resume(),audio.play()]);}
    catch(e){
      if(preview!==player)return;
      stopPreview();throw e;
    }
  }
  function snapshotSession(){
    hardware?.flush();
    const state=io.snapshot();
    return {...state,source,manual,reduced,previous:previous/100,take:take?.blob??null,
      decks:decks.map(({name,file},i)=>({...state.decks[i],name,file}))};
  }
  async function restore(blob,token){
    if(!blob)throw Error('No session in this slot');
    const {data:saved,plan:draft}=await session.stage(blob);
    const current=()=>!closed && epoch===token;
    const prepared=[];
    // Stage one recording at a time without retiring either live deck.
    // A bad second file must leave the prior pair and saved take intact.
    for(const [i,track] of saved.decks.entries()){
      if(!current())return false;
      const old=decks[i];
      if(!track.file && old && !old.file && (!draft.stems || old.split)){
        prepared.push({...old,name:track.name,grid:old.scan.gridFor(draft.decks[i],draft)});
        continue;
      }
      message='Preparing deck '+letters[i]+'…';sync();
      const deck=await deckJobs.queue(i,valid=>readDeck(i,track.file,()=>valid()&&current(),draft,track.name),'restore');
      if(!current())return false;
      if(!deck)throw Error('Could not restore deck '+letters[i]);
      prepared.push(deck);
    }
    const playback=prepareCarbonRecall(engine,draft,prepared,saved);
    if(!current())return false;
    const checked=engine.compile(saved.source);
    if(!checked.ok)throw Error(checked.message);
    stopPreview();
    monitor?.stop(false);
    io.install(checked,playback);
    source=saved.source;plan=checked;
    stageControls?.reset();portControls?.reset();traceControls?.reset();
    manual=saved.manual;reduced=saved.reduced;previous=saved.previous*100;
    prepared.forEach((deck,i)=>{decks[i]=deck;hardware?.resetDeck(i);});
    if(manual>=0)$('mix').value=round(manual*1000);
    volume(saved.volume*100);
    // Output routing and PFL are device choices. No session can silently
    // reroute the outputs or start playback on the musician's behalf.
    transport.enablePerformance().meter.reset();
    take=saved.take?{...saved.takeInfo,blob:saved.take,mode:'session'}:null;
    recorder.clear();
    setPlan();
    hardware?.sync();
    hardware?.frame(reduced);
    message='Session restored · Both decks paused';
    notify(message);
    return true;
  }
  async function act(action,file){
    if(closed || operation || $('studio').open || (capturing()&&action!=='stop'))return false;
    if(action!=='stop' && (busy.some(Boolean)||!decks.every(Boolean)))return false;
    error=null;message='';
    try{
      if(action==='record'){
        if(preview)return false;
        await recorder.start();
        if(!closed && recorder.state.status==='recording'){
          message='Recording the stereo master';
          return true;
        }
        return false;
      }
      if(action==='stop'){
        if(preview){stopPreview();return true;}
        if(!capturing())return false;
        const result=await recorder.stop();
        if(closed||!result)return false;
        take=result;
        message='Take ready · 24-bit stereo WAV';
        notify(message);
        return true;
      }
      if(action==='play'){await replay();return true;}
      if(action==='wav'){
        if(!take)throw Error('Record a take first');
        download(take.blob,'Conductor-Take.wav');return true;
      }
      if(!['save','export','forget','restore','open'].includes(action))return false;
      if(traceControls && !traceControls.keep())throw Error('Keep or cancel your gesture pass first.');
      operation=action;
      const token=++epoch;
      if(restoring()){
        hardware?.flush();
        document.querySelector('main').inert=true;
        $('top').inert=true;
        message='Checking session…';sync();
        return await restore(action==='open'?file:await session.load(),token);
      }
      if(action==='forget'){
        await session.clear();
        await updateSlot();
        message='Saved session removed · Live decks unchanged';
        return true;
      }
      message='Collecting score and audio…';sync();
      const blob=await session.pack(snapshotSession());
      if(closed||token!==epoch)return false;
      if(action==='save'){
        await session.save(blob);
        await updateSlot();
        message='Session saved in this browser';
      }else{
        download(blob,longplay?'Conductor-Longplay.mleko-session':traceControls?'Conductor-Trace.mleko-session':
          portControls?'Conductor-Port.mleko-session':hasStage?'Conductor-Stage.mleko-session':'Conductor-Take.mleko-session');
        message='Exported the score, deck setup and audio';
      }
      return true;
    }catch(e){
      if(!closed){
        error=e.message||'Could not complete this operation';
        message='';
        notify(error);
      }
      return false;
    }finally{
      if(restoring()){
        document.querySelector('main').inert=false;
        $('top').inert=false;
      }
      operation='';sync();
    }
  }
  function transportChanged(){
    if(preview&&(transport.state(0).playing||transport.state(1).playing))stopPreview();
    sync();
  }
  function suspend(cached){
    epoch++;
    stopPreview();
    if(cached){
      if(capturing())void act('stop');
      return;
    }
    closed=true;
    for(const url of urls)URL.revokeObjectURL(url);
    urls.clear();recorder.dispose();take=null;
  }
  return Object.freeze({act,read,stopPreview,suspend,transportChanged,
    get restoring(){return restoring();}});
}
