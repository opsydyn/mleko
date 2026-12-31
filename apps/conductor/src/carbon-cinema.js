// Live and deferred exports share the same scene tape and audio clock.
function installCinema(){
  const core=engine.carbon,display=$('filmStrip');
  const direct=typeof window.showSaveFilePicker==='function';
  const capable=!!(globalThis.VideoEncoder?.isConfigSupported&&globalThis.VideoFrame);
  let tape,timer,scene,controller,progress=0,total=0,detail='',last,error='';
  let lastSeen=-Infinity;
  const hasLive=typeof createLiveCapture==='function';
  let enabled=hasLive,capture,stored,report,stillMovie=false,recordedMotion;
  const motionMode=still=>still?'still':'full';
  function takeMotion(rows){
    if(!rows?.length)return;
    // Older v4 takes could switch motion midway through a performance.
    const first=rows[2]&4;
    for(let i=26;i<rows.length;i+=24)if((rows[i]&4)!==first)return 'mixed';
    return motionMode(first);
  }
  const name='Conductor-Live.mkv';
  function toggle(){if(hasLive&&!capture&&!tape&&!controller)enabled=!enabled;}
  function abortLive(){
    capture?.abort();capture=null;
  }
  // Keep the failure report until STOP, preserving stereo, the controller
  // map and scene tape for deferred Movie even when Live must surrender disk.
  function protectAudio(reason='Reserved space for stereo'){
    if(!capture||['failed','ready'].includes(capture.read().status))return false;
    capture.abort(reason instanceof Error?reason:Error(reason));
    refreshFilm();
    return true;
  }
  function retire(){
    stored?.release();stored=null;report=null;
  }
  function dispose(){abortLive();retire();}
  async function prepare(){
    const script=document.querySelector('script[type=module]').textContent;
    const library=script.slice(script.indexOf('/* Begin projector library */'),script.indexOf('/* End projector library */'));
    capture=createLiveCapture({engine,rate:context.sampleRate,binary,library,projector:liveProjector,
      preview:stageControls.preview,muxer:createCarbonMatroska,open:openCinemaOutput});
    refreshFilm();
    await capture.prepare(createCinemaTape(engine,context.sampleRate,decks.map(d=>d.grid)).grids);
  }
  function liveState(){return capture?.read()??report;}
  function stopping(){capture?.stopping();}
  async function finishLive(take,reader,scoreError){
    if(!capture)return;
    const pass=capture;
    if(scoreError)pass.abort(Error(scoreError));
    const file=await pass.finish(take,n=>scene(reader(n)));
    if(capture!==pass){await file?.remove();return;}
    report=pass.read();capture=null;
    if(!file){
      error=report.error+' · Take retained · Use Movie to render';
      return error;
    }
    // Pin temporary output through downloads, including across replacement.
    let pins=1;
    const release=()=>{if(!--pins)void file.remove();};
    stored={blob:file.blob,audience:file.audience,release,pin(){
      pins++;
      let held=true;
      return ()=>{if(held){held=false;release();}};
    }};
    progress=total;
    last={frames:report.written,bytes:file.bytes,storage:'opfs',codec:report.codec};
    detail=total+' frames · 0 dropped · '+(file.bytes/1048576).toFixed(1)+' MiB · Movie to save';
    return detail;
  }
  function arm(writing){
    // Lock the programme setting once per take. Monitor preferences are
    // local and may change at any time without altering the recorded flags.
    stillMovie=movieReduced;
    tape=createCinemaTape(engine,context.sampleRate,decks.map(d=>d.grid),decks.map(d=>d.name));
    if(capture?.read().status==='armed'){
      try{capture.start(writing.liveReader(engine,tape));}
      catch(e){capture.abort(e);}
    }
    lastSeen=-Infinity;
    error='';detail='';progress=0;
    // The projection can be folded, obscured or paused while audio runs.
    // Fill in measurements independently when no live paint has occurred.
    const tick=()=>{
      if(!tape||context.currentTime-lastSeen<.014)return;
      stageControls.measure();
    };
    tick();timer=setInterval(tick,16);
  }
  function replaceDeck(at,i,deck){
    if(!tape)return;
    const event=tape.replaceDeck(at,i,deck);
    // A source commit is a boundary even with the monitor folded or idle.
    stageControls.measure();
    return event;
  }
  function observe(sample,leader,params){
    if(!tape)return;
    const now=context.currentTime;
    const runtime=typeof transport==='undefined'?plan:transport.runtimePlan??plan;
    tape.capture(now,sample,leader,runtime.master,params,stillMovie,runtime!==plan);
    lastSeen=now;
  }
  function disarm(){
    clearInterval(timer);timer=null;
    const saved=tape;tape=null;
    return saved;
  }
  function set(take,linked=false){
    if(!linked)abortLive();
    retire();
    const data=take?.sync?.cinema;
    recordedMotion=takeMotion(data?.rows);
    scene=data?createCinemaScene(data,core.projectionTargets):null;
    total=data?engine.sync.video(take.frames,take.sampleRate).count:0;
    detail=error='';progress=0;last=null;
  }
  function status(){
    return {capable,direct,enabled,arming:capture?.read().status==='arming',live:liveState(),active:!!controller,recording:!!tape,ready:!!scene,frames:total,
      motion:tape?motionMode(stillMovie):recordedMotion??motionMode(movieReduced),
      progress,detail,error,last};
  }
  function refreshFilm(){
    traceControls?.panelChanged();
    takeControls?.rail();
  }
  function update(live,linked){
    const r=capture?.read();
    const line=r?.status==='armed'?'Encoder ready · Press REC to capture':
      r?.status==='arming'?'Preparing live video…':r?.status==='failed'?r.error+' · Recording take only':
      r?.status==='draining'?'Finishing live movie…':r?.status==='recording'?
        (r.codec==='avc'?'H.264':r.codec.toUpperCase())+' · '+r.encoded+' frames · '+r.queued+' queued':'';
    const label=r?.status==='armed'?'ARMED':r?.status==='draining'?'SEALING':r?.status==='arming'?'WARMUP':controller?'RENDER':tape?'CAPTURE':scene?'READY':live||!linked?'AUDIO':'ARMED';
    put($('filmState'),label);
    display.dataset.state=label;
    put($('filmProgress'),line||error||detail||(tape?'Capturing stage, stereo and gestures':
      !capable?'Movie export needs WebCodecs':scene?total.toLocaleString('en-US')+' frames · 24-bit stereo':
        linked&&enabled?'REC encodes live · Movie saves after STOP':linked?'Press REC to capture the stage':'Enable Link for video'));
    display.style.setProperty('--render',controller&&total?100*progress/total+'%':'0%');
  }
  async function movie(take,reader,toDisk,download,includeScore=true){
    if(!scene||!take?.sync?.cinema||!reader||controller)return false;
    if(typeof includeScore!=='boolean')throw Error('Choose Public or Archive before saving.');
    const edition=includeScore?'Archive with score':'Public movie';
    if(stored){
      const blob=includeScore?stored.blob:stored.audience;
      const suggestedName=includeScore?name:'Conductor-Live-Audience.mkv';
      if(!blob)throw Error('Public movie unavailable. No file exported.');
      const saved=()=>{
        last={...last,bytes:blob.size,includeScore};
        detail=edition+' · '+(toDisk?'Saved':'Download requested')+' · '+(blob.size/1048576).toFixed(1)+' MiB';
        notify(detail);refreshFilm();return true;
      };
      if(!toDisk){
        const release=stored.pin();
        try{download(blob,suggestedName,release);}
        catch(e){release();throw e;}
        return saved();
      }
      const job=controller=new AbortController();
      const release=stored.pin();
      try{
        const handle=await window.showSaveFilePicker({suggestedName,
          types:[{description:'Matroska video',accept:{'video/x-matroska':['.mkv']}}]});
        refreshFilm();
        const output=await handle.createWritable();
        await blob.stream().pipeTo(output,{signal:job.signal});
        return saved();
      }catch(e){
        notify(e.name==='AbortError'?'Save cancelled':e.message);return false;
      }finally{release();controller=null;refreshFilm();}
    }
    const job=controller=new AbortController();
    const {signal}=job;
    error='';detail='Preparing movie…';last=null;progress=0;
    let out,canvas;
    try{
      // Request the destination while the hardware key still has activation.
      const opening=openCinemaOutput(toDisk,globalThis,includeScore);
      refreshFilm();
      out=await opening;
      signal.throwIfAborted();
      const clock=engine.sync.video(take.frames,take.sampleRate);
      canvas=document.createElement('canvas');
      const visual=await createCarbonStageArt(canvas,binary);
      visual.resize({width:1920,height:1080});
      const info=await renderCarbonFilm({
        clock,take,includeScore,score:take.sync.cinema.score,write:out.write,patch:out.patch,signal,
        paint(i,sample){
          const shot=scene(reader(sample));
          visual.draw(shot.sample,shot.params,shot.reduced,shot);
          return canvas;
        },
        progress(n,codec){
          progress=n;
          detail=codec.toUpperCase()+' · '+Math.floor(100*n/clock.count)+'% · '+n+' / '+clock.count;
          update(false,true);
        }
      });
      signal.throwIfAborted();
      detail='Finalizing movie…';refreshFilm();
      const result=await out.finish();
      if(result.blob)download(result.blob,result.name,result.remove);
      last={...info,bytes:result.bytes,storage:out.mode,includeScore};
      detail=edition+' · '+(toDisk?'Saved':'Download requested')+' · '+info.frames+' frames · '+(result.bytes/1048576).toFixed(1)+' MiB';
      notify(detail);
      return true;
    }catch(e){
      await out?.abort();
      if(e.name==='AbortError')detail='Cancelled · Take retained';
      else error=e.name==='QuotaExceededError'?'Storage full · Take retained':e.message||'Movie export failed';
      notify(error||detail);
      return false;
    }finally{
      if(canvas)canvas.width=canvas.height=1;
      controller=null;
      refreshFilm();
    }
  }
  function cancel(){
    if(!controller||detail==='Finalizing movie…')return false;
    controller.abort();return true;
  }
  return {arm,prepare,replaceDeck,toggle,abortLive,protectAudio,dispose,finishLive,stopping,
    get tape(){return tape;},
    pcm:hasLive?(...args)=>capture?.pcm(...args):undefined,
    get backlog(){return capture?.backlog??0;},
    get monitoring(){return !stillMovie&&this.running;},
    get running(){return !!tape&&capture?.read().status==='recording';},observe,disarm,set,read:status,update,movie,cancel,shot:value=>scene?.(value)};
}
