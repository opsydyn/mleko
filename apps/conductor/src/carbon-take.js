// The score describes a performance. This player keeps its recordings,
// transport state and optional local device slot separate from the DSL.
function installTakeSurface(){
  const io=transport.takeIO();
  const cinema=typeof installCinema==='function'?installCinema():null;
  const livePage=typeof createLiveCapture==='function';
  const duplex=typeof installDuplex==='function';
  const longplay=typeof installLongplay==='function';
  const session=createCarbonSession(engine.carbon.check,undefined,livePage?'mleko.conductor.perform':cinema?'mleko.conductor.cinema':duplex?'mleko.conductor.duplex':longplay?'mleko.conductor.longplay':
    typeof installTrace==='function'?'mleko.conductor.trace':typeof installPort==='function'?'mleko.conductor.port':
    hasStage?'mleko.conductor.stage':undefined);
  let slot=null,storage=false,operation='',message='',error=null;
  let take=null,preview=null,closed=false,epoch=0;
  let safety,baseline,continuous,sourceFiles=[];
  let armed=null,pending=null,bar=false;
  let writing,reader,cue=0,stopping=false,previewEpoch=0;
  const linked=()=>duplex&&traceControls?.linked;
  const tape=duplex?$('duplexRail'):null;
  const cursor=duplex?$('duplexCursor'):null;
  let scrubbing=false;
  const elapsed=t=>pad(floor(t/3600))+':'+pad(floor(t/60)%60)+':'+pad(floor(t)%60);
  function rail(){
    if(!tape)return;
    const r=recorder.state,live=capturing(),length=live?r.frames:take?.frames??0;
    const rate=live?r.sampleRate:take?.sampleRate??r.sampleRate;
    const offset=live?length:preview?.frame()??cue;
    const state=live?(writing?'L/R + SCORE':'STEREO'):take?.sync?'SYNCED':take?'STEREO':linked()?'L/R + SCORE':'STEREO';
    cinema?.update(live,linked());
    safety?.paint(read(),live);
    continuous?.paint(writing?cinema.tape:take?.sync?.cinema,!!writing,live);
    put($('duplexMode'),state);
    put($('duplexFormat'),live?(r.storage==='opfs'?'DISK':'BUFFER'):(take?.format??'24 BIT'));
    put($('duplexTime'),elapsed((scrubbing?cursor.valueAsNumber:offset)/rate));
    put($('duplexLength'),live?((length*6)/(1024*1024)).toFixed(1)+' MiB':elapsed(length/rate));
    tape.classList.toggle('rolling',live);
    cursor.disabled=live||!take;
    const last=String(max(1,length-1));
    if(cursor.max!==last)cursor.max=last;
    if(!scrubbing)cursor.value=offset;
    cursor.style.setProperty('--pos',100*cursor.valueAsNumber/Number(last)+'%');
  }
  if(cursor){
    cursor.oninput=()=>{scrubbing=true;rail();};
    cursor.onchange=()=>{
      const frame=cursor.valueAsNumber;
      scrubbing=false;
      seek(frame).catch(e=>{error=e.message;notify(error);});
    };
    cursor.onpointercancel=()=>{scrubbing=false;rail();};
  }
  const sync=()=>{if(!closed){rail();hardware?.syncTake();}};
  const recorder=createCarbonRecorder(context,io.ceiling,result=>{
    if(closed)return;
    if(result){
      void complete(result).then(sync).catch(e=>{abortLink();error=e.message;sync();});
    }
    if(recorder.state.error && !error){
      abortLink();safety?.finish();error=recorder.state.error+(safety?' Open Recovery to check for saved audio.':'');message='';
      notify(error);
    }
    sync();
  },{clock:engine.sync,onPCM:cinema?.pcm,openSink:livePage?rate=>safety.open(rate,
    {source,baseline:writing&&baseline!==source?baseline:undefined,linked:!!writing,grids:cinema.tape?.grids,names:cinema.tape?.names},
    safeguardCapture(writing,cinema.tape)):undefined});
  const capturing=()=>stopping||['starting','recording','stopping'].includes(recorder.state.status);
  const restoring=()=>operation==='open'||operation==='restore';
  function read(){
    const r=recorder.state,active=capturing();
    const waiting=!!pending?.waiting,arming=!!pending&&!waiting;
    const status=pending?'starting':stopping?'stopping':active?r.status:take?'ready':r.status;
    return {
      armed:!!armed,bar,arming,waiting,countdown:pending?.countdown??null,scheduledFrame:pending?.boundary?.frame??null,
      safety:safety?{...safety.state,locked:active||!!pending||!!armed}:undefined,id:take?.id,committed:r.committed,
      status,playing:!!preview,hasTake:!!take,busy:!!pending||!!operation||(!active&&(busy.some(Boolean)||!decks.every(Boolean))),
      files:decks.filter(d=>d?.file).length,slot:slot&&{...slot},storage,message,error,
      sampleRate:active?r.sampleRate:take?.sampleRate??r.sampleRate,
      seconds:preview?preview.frame()/take.sampleRate:(active?r.seconds:take?.seconds??0),
      startFrame:active?r.startFrame:take?.startFrame??null,
      linked:!!writing,paired:!!take?.sync,media:active?r.storage:take?.storage,
      clockAdjustments:active?r.corrections:take?.corrections?.length??0,
      format:active?r.format:take?.format,playFrame:preview?.frame()??cue,
      anchors:(take?.sync?.anchors.length??0)/3,moves:(take?.sync?.moves?.length??0)/3,
      queued:preview?.queued??0,
      frames:active?r.frames:take?.frames??0,mode:active?r.mode:take?.mode??r.mode,
      limitSeconds:r.limitSeconds,film:cinema?.read()
    };
  }
  async function updateSlot(){
    try{slot=await session.info();storage=true;}
    catch{slot=null;storage=false;}
    sync();
  }
  if(livePage)safety=installSafetyDesk({io,cinema,linked,read,act,sync});
  if(livePage)continuous=installContinuous(setList,act);
  void updateSlot();
  const urls=new Map();
  function revoke(url){
    URL.revokeObjectURL(url);
    urls.get(url)?.();urls.delete(url);
  }
  function download(blob,name,remove){
    const url=URL.createObjectURL(blob);
    urls.set(url,remove??take?.pin?.());
    const link=document.createElement('a');
    link.href=url;link.download=name;
    link.click();
    // An in-flight download may be reading from the previous temporary file.
    setTimeout(()=>{if(urls.has(url))revoke(url);},max(30000,blob.size/10000));
  }
  function abortLink(){
    cinema?.abortLive();
    sourceFiles=[];
    if(!writing)return;
    transport.observeTake(null);writing=null;
    cinema?.disarm();traceControls?.endLinked(false);
  }
  async function complete(result){
    const captured=writing;
    if(take?.mode==='recovered')take.release();
    take=result;cue=0;reader=null;
    if(captured){
      transport.observeTake(null);writing=null;
      try{
        take.sync=captured.finish(result,cinema?.disarm());
        const film=take.sync.cinema;
        if(film?.names)film.files=sourceFiles.slice(0,2+film.loads.length);
        reader=createDuplexReader(engine,take.sync,take.frames);
      }finally{
        sourceFiles=[];
        if(!traceControls.endLinked(true))error='Stereo saved. Use Parts to save the oversized score.';
      }
    }
    if(take.sync?.cinema)take.sync.cinema.score=source;
    cinema?.set(take,!!captured);
    const liveMessage=await cinema?.finishLive(take,reader,error);
    message=liveMessage||(take.sync?.cinema?'Stage, stereo and score ready · Movie exports 1080p60':take.sync?'Stereo and gestures ready · PLAY follows the take':'Take ready · 24-bit stereo WAV');
    notify(error||message);
  }
  function stopPreview(){
    previewEpoch++;
    if(!preview)return;
    const player=preview;
    preview=null;player.stop();cue=0;
    stageControls?.reset();sync();traceControls?.panelChanged();refresh();
  }
  async function replay(){
    if(preview){stopPreview();return;}
    if(!take)throw Error('Record a take first');
    if(traceControls?.read().writing&&!(take.sync&&traceControls.read().recovery))throw Error('Keep or cancel the gesture pass before replaying a take.');
    transport.pause();
    const ticket=++previewEpoch;
    const player=createDuplexPlayback(context,io.playback,engine.sync,take,e=>{
      if(ticket!==previewEpoch)return;
      stopPreview();
      if(e){error=e.message;notify(error);sync();}
    });
    preview=player;
    stageControls?.reset();sync();traceControls?.panelChanged();refresh();
    try{await player.play(cue);}
    catch(e){if(preview===player){stopPreview();throw e;}}
  }
  async function seek(frame){
    if(capturing()||!take||!Number.isFinite(frame))return false;
    const resume=!!preview;
    if(resume)stopPreview();
    cue=max(0,min(take.frames-1,round(frame)));
    if(resume)await replay();
    sync();refresh();return true;
  }
  function playback(){
    if(!preview)return;
    rail();
    if(!reader)return;
    const value=reader(preview.frame());
    if(cinema)value.cinema=cinema.shot(value);
    return value;
  }
  function snapshotSession(){
    hardware?.flush();
    const state=io.snapshot();
    return {...state,source,manual,reduced,previous:previous/100,take:take?.blob??null,sync:take?.sync??null,
      decks:decks.map(({name,file},i)=>({...state.decks[i],name,file}))};
  }
  async function restore(blob,token){
    if(!blob)throw Error('No session in this slot');
    const {data:saved,plan:draft}=await session.stage(blob);
    const restoredReader=saved.sync?createDuplexReader(engine,saved.sync,saved.takeInfo.frames):null;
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
    manual=saved.manual;previous=saved.previous*100;
    prepared.forEach((deck,i)=>{decks[i]=deck;hardware?.resetDeck(i);});
    if(manual>=0)$('mix').value=round(manual*1000);
    volume(saved.volume*100);
    // Output routing and PFL are device choices. No session can silently
    // reroute the outputs or start playback on the musician's behalf.
    transport.enablePerformance().meter.reset();
    reader=restoredReader;cue=0;
    if(take?.mode==='recovered')take.release();
    take=saved.take?{...saved.takeInfo,blob:saved.take,mode:'session',storage:'session',sync:saved.sync}:null;
    cinema?.set(take);
    recorder.clear();
    setPlan();
    hardware?.sync();
    hardware?.frame(reduced);
    safety?.announce('');
    message='Session restored · Both decks paused';
    notify(message);
    return true;
  }
  function setList(){
    const film=writing?cinema?.tape:take?.sync?.cinema;
    if(!film?.names)return [];
    const files=writing?sourceFiles:film.files,rate=writing?context.sampleRate:take.sampleRate;
    const row=(name,deck,frame,index)=>({name,deck,frame,seconds:frame/rate,file:files?.[index]?.name??null});
    return [...film.names.map((name,i)=>row(name,i,0,i)),...film.loads.map(({name,deck,frame},i)=>
      row(name,deck,writing?recorder.positionAt(frame):frame,i+2))];
  }
  function replaceDeck(at,i,deck){
    if(!writing||!cinema?.replaceDeck(at,i,deck))return false;
    sourceFiles.push(deck.file??null);
    return true;
  }
  // Read the same future clock rows used for the audio queue. Deck speed,
  // leader changes and tempo maps are already represented in these rows.
  function beatAtTime(at){
    const row=transport.rowAt(at);
    if(!row.playA&&!row.playB)return;
    const deck=row.playA!==row.playB?Number(row.playB):row.handoff?.leader??(transport.runtimePlan??plan).master;
    const grid=decks[deck].grid;
    if(grid.reliable===false)throw Error('Set a reliable deck tempo or turn off Bar before recording.');
    const beat=grid.beatAt(deck?row.timeB:row.timeA);
    if(!Number.isFinite(beat))throw Error('No musical clock for next-bar recording.');
    return {deck,beat};
  }
  function barBoundary(now){
    const here=beatAtTime(now);
    if(!here)return {countdown:null};
    const state=transport.state(here.deck),grid=decks[here.deck].grid;
    const rule=(transport.runtimePlan??plan).performance?.[here.deck]?.loop;
    const region=rule&&engine.carbon.loopFor(rule,{grid,duration:state.duration});
    const loop=region||(state.loop&&{at:grid.beatAt(0),length:grid.beatAt(state.duration)-grid.beatAt(0)});
    // The loop is half-open. A downbeat at its end is never played unless
    // the beginning is itself a downbeat. Keep any reachable pre-roll bar.
    let target=(floor(here.beat/4)+1)*4;
    if(loop&&target>=loop.at+loop.length-1e-8){
      const first=Math.ceil((loop.at-1e-8)/4)*4;
      if(first>=loop.at+loop.length-1e-8)
        throw Error('This loop has no downbeat. Release the loop or turn off Bar before recording.');
      target=first+loop.length;
    }
    const result={countdown:max(1,min(4,Math.ceil(target-here.beat)))};
    // Keep the tap detached during the count-in. Commit only a boundary
    // inside the current scheduler horizon. The worklet trims to the exact
    // sample, so a busy UI between this point and the bar cannot delay REC.
    let lo=now,prior=here.beat,offset=0;
    for(let i=1;i<=13;i++){
      let hi=now+.020*i;
      const next=beatAtTime(hi);
      if(!next||next.deck!==here.deck)return result;
      // Unwrap the actual scheduled beats, including half-beat loops.
      // Both sides of the binary search use the same local origin.
      const wrap=next.beat<prior-1e-8;
      if(wrap&&!loop)return result;
      const before=offset;
      if(wrap)offset+=loop.length;
      if(next.beat+offset>=target-1e-8){
        if(!wrap&&next.beat-prior>.3)return result;
        for(let k=0;k<16;k++){
          const mid=(lo+hi)/2,check=beatAtTime(mid);
          if(!check||check.deck!==here.deck)return result;
          const base=wrap&&check.beat>=prior-1e-8?before:offset;
          if(check.beat+base>=target-1e-8)hi=mid;
          else lo=mid;
        }
        // If REC arrived too close, leave this downbeat intact and
        // count in to the following complete bar.
        if(hi-now<.050){
          // A fast, short loop can repeat again inside this lookahead.
          // Waiting for another timer could miss the same seam every lap.
          if(!loop||loop.length>4||target-offset<loop.at-1e-8)return {countdown:4};
          target+=loop.length;
          prior=next.beat;lo=now+.020*i;
          continue;
        }
        return {countdown:1,deck:here.deck,at:hi,beat:beatAtTime(hi).beat,
          frame:engine.sync.offset(0,context.sampleRate,hi)};
      }
      prior=next.beat;lo=hi;
    }
    return result;
  }
  function countdown(job){
    job.waiting=true;
    return new Promise((resolve,reject)=>{
      job.cancel=()=>resolve(null);
      function tick(){
        if(job!==pending)return resolve(null);
        try{
          const step=barBoundary(context.currentTime);
          if(step.countdown!==job.countdown){
            job.countdown=step.countdown;
            message=step.countdown==null?'Waiting for a playing deck · STOP cancels':
              'Recording in '+step.countdown+(step.countdown===1?' beat':' beats')+' · STOP cancels';
            sync();refresh();
          }
          if(step.frame!=null){
            job.boundary=step;
            return resolve(step.frame);
          }
          job.timer=setTimeout(tick,step.countdown===1?20:50);
        }catch(e){reject(e);}
      }
      tick();
    });
  }
  function cancelStart(reason='Recording disarmed'){
    const job=pending;
    pending=null;armed=null;
    clearTimeout(job?.timer);job?.cancel?.();
    if(recorder.state.status==='starting')void recorder.stop();
    abortLink();safety?.finish();
    message=reason;error=null;
    sync();traceControls?.panelChanged();notify(message);refresh();
    return true;
  }
  async function beginCapture(standby){
    if(preview||linked()&&!traceControls.keep())return false;
    const warm=armed;
    armed=null;
    const job=pending={};
    const current=()=>!closed&&job===pending;
    try{
      message='Checking audio and storage…';sync();traceControls?.panelChanged();
      if(context.state==='suspended')await context.resume();
      if(!current())return false;
      await recorder.prepare();
      if(!current())return false;
      const videoAllowed=!safety||await safety.preflight(!standby&&!bar,current);
      if(!current())return false;
      const ready=warm&&warm.grids.every((g,i)=>decks[i].grid===g)&&
        cinema?.read().live?.status==='armed';
      const video=linked()&&cinema?.read().enabled&&videoAllowed;
      if(warm&&(!video||!ready))cinema?.abortLive();
      if(video&&!ready){
        message='Preparing live movie…';sync();
        await cinema.prepare();
        if(!current())return false;
      }
      if(standby){
        armed={grids:decks.map(d=>d.grid)};
        message=video&&cinema.read().live?.status==='armed'?'Stereo and movie armed · Press REC':
          linked()?'Stereo and score armed · Movie renders later':'Stereo armed · Press REC';
        notify(message);
        return true;
      }
      const gate=bar?await countdown(job):undefined;
      if(!current())return false;
      if(safety&&bar){
        // Check free space at punch-in without rescanning the entire
        // recovery library in the short window before the downbeat.
        const allowed=await safety.preflight(true,current,false);
        if(!current())return false;
        if(!allowed&&video)cinema.abortLive();
      }
      if(linked()){
        if(!traceControls.keep())throw Error('Finish the gesture pass before recording.');
        baseline=traceControls.read().reading?source:carbonSyntax(source).setGestures([]);
        writing=createDuplexMap(engine.sync,context.sampleRate,baseline);
        transport.observeTake(writing);
        traceControls.beginLinked(writing);
        sourceFiles=decks.map(d=>d.file??null);
        cinema?.arm(writing);
      }
      await recorder.start(gate);
      if(!current()||recorder.state.status!=='recording')return false;
      if(writing&&job.waiting)traceControls.seedLinked?.();
      message=cinema&&writing?'Recording stage, stereo and gestures':writing?'Recording stereo and gestures · STOP keeps both':'Recording the stereo master';
      return true;
    }catch(e){
      if(current()){
        abortLink();safety?.finish();
        error=e.message||'Recording could not start.';message='';notify(error);
      }
      return false;
    }finally{
      if(current()){
        pending=null;
        sync();traceControls?.panelChanged();refresh();
      }
    }
  }
  async function act(action,file){
    if(cinema&&action==='cancelMovie')return cinema.cancel();
    if(!closed&&(pending||armed)&&(action==='arm'||action==='stop'))return cancelStart();
    if(pending||(armed&&!['record','bar'].includes(action)))return false;
    if(closed || stopping || operation || ($('studio').open&&action!=='stop') || (capturing()&&action!=='stop'))return false;
    if(action!=='stop' && (busy.some(Boolean)||!decks.every(Boolean)))return false;
    if(action==='track'){
      const asset=Number.isSafeInteger(file)&&take?.sync?.cinema?.files?.[file];
      if(!asset)return false;
      download(asset,asset.name??'track');return true;
    }
    error=null;message='';
    if(action==='bar'){
      bar=!bar;message=bar?'REC starts on the next bar':'REC starts immediately';
      sync();notify(message);return true;
    }
    if(action==='arm'||action==='record')return beginCapture(action==='arm');
    try{
      if(cinema&&(action==='movie'||action==='disk')){
        if(!reader||!take?.sync?.cinema||preview)return false;
        operation=action;
        sync();
        return await cinema.movie(take,reader,action==='disk',download,safety?.archive??true);
      }
      if(safety&&action==='score'){
        const code=take?.sync?.cinema?.score??take?.sync?.source;
        if(!code)return false;
        download(new Blob([code],{type:'text/plain'}),'Safeguard-Take.mleko',()=>{});
        return true;
      }
      if(safety&&action==='unload'){
        if(!take?.id)return false;
        stopPreview();
        if(take.mode==='recovered')take.release();
        take=reader=null;cue=0;cinema.set(null);recorder.clear();
        safety.announce('');stageControls?.reset();refresh();
        return true;
      }
      if(safety&&action==='recover'){
        if(!traceControls.keep())return false;
        operation='recover';sync();
        const restored=await safety.recover(file);
        let sample;
        try{
          if(closed){restored.release();return false;}
          sample=restored.sync?createDuplexReader(engine,restored.sync,restored.frames):null;
        }catch(e){restored.release();throw e;}
        stopPreview();transport.pause();
        if(take?.mode==='recovered')take.release();
        recorder.clear();
        take=restored;reader=sample;cue=0;
        cinema.set(take);stageControls?.reset();
        message=(take.complete?'Recovered complete take':'Recovered saved portion · The unsaved tail may be missing')+' · '+take.seconds.toFixed(2)+' s';
        safety.announce(message);notify(message);refresh();
        return true;
      }
      if(action==='stop'){
        if(preview){stopPreview();return true;}
        if(!capturing())return false;
        stopping=true;cinema?.stopping();
        if(writing){hardware?.flush();portControls?.flush();traceControls.sealLinked();}
        const result=await recorder.stop();
        if(closed||!result){abortLink();return false;}
        await complete(result);
        return true;
      }
      if(action==='play'){await replay();return true;}
      if(action==='wav'){
        if(!take)throw Error('Record a take first');
        download(take.blob,livePage?'Conductor-Live.wav':cinema?'Conductor-Cinema.wav':duplex?'Conductor-Duplex.wav':'Conductor-Take.wav');return true;
      }
      if(!['save','export','forget','restore','open'].includes(action))return false;
      const held=take?.sync&&traceControls?.read().recovery&&['save','export'].includes(action);
      if(traceControls && !held && !traceControls.keep())throw Error('Keep or cancel your gesture pass first.');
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
        download(blob,livePage?'Conductor-Perform.mleko-session':cinema?'Conductor-Cinema.mleko-session':duplex?'Conductor-Duplex.mleko-session':longplay?'Conductor-Longplay.mleko-session':traceControls?'Conductor-Trace.mleko-session':
          portControls?'Conductor-Port.mleko-session':hasStage?'Conductor-Stage.mleko-session':'Conductor-Take.mleko-session');
        message='Exported the score, deck setup and audio';
      }
      return true;
    }catch(e){
      if(action==='stop')abortLink();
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
      if(action==='stop')safety?.finish();
      operation='';stopping=false;sync();traceControls?.panelChanged();
    }
  }
  function transportChanged(){
    const gate=pending?.boundary;
    if(gate&&context.currentTime<gate.at){
      let next;
      try{next=beatAtTime(gate.at);}catch{}
      if(!next||gate.deck!==next.deck||Math.abs(next.beat-gate.beat)>.05)
        cancelStart('Count-in cancelled · Musical clock changed');
    }
    if(preview&&(transport.state(0).playing||transport.state(1).playing))stopPreview();
    sync();
  }
  function suspend(cached){
    epoch++;
    if(pending||armed)cancelStart();
    stopPreview();
    if(cached){
      if(capturing())void act('stop');
      return;
    }
    cinema?.disarm();cinema?.cancel();cinema?.dispose();closed=true;safety?.dispose();
    if(take?.mode==='recovered')take.release();
    for(const url of urls.keys())revoke(url);
    urls.clear();transport.observeTake(null);writing=null;recorder.dispose();take=reader=null;
  }
  return Object.freeze({act,read,cinema,safety,setList,replaceDeck,
    get captureToken(){return !stopping&&writing&&recorder.state.status==='recording'?writing:null;},stopPreview,seek,playback,rail,
    sample:frame=>reader?.(frame),
    get passes(){return reader?.passes;},
    passChanged(){
      if(!reader||capturing()||armed||pending||preview||read().busy||cinema?.read().active)return false;
      cinema?.set(take);sync();refresh();return true;
    },
    get waiting(){return !!pending?.waiting;},
    get playing(){return !!preview;},get capturing(){return capturing()||!!armed||!!pending;},suspend,transportChanged,
    get restoring(){return restoring();}});
}
