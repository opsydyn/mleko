// Capture stage measurements at performance time. Encoder work starts
// after STOP, so an overloaded encoder cannot clock the live audio.
function installCinema(){
  const core=engine.carbon,display=$('filmStrip');
  const direct=typeof window.showSaveFilePicker==='function';
  const capable=!!(globalThis.VideoEncoder?.isConfigSupported&&globalThis.VideoFrame);
  let tape,timer,scene,controller,progress=0,total=0,detail='',last,error='';
  let lastSeen=-Infinity;
  function arm(){
    tape=createCinemaTape(engine,context.sampleRate,decks.map(d=>d.grid));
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
  function observe(sample,leader,params){
    if(!tape)return;
    const now=context.currentTime;
    tape.capture(now,sample,leader,plan.master,params,reduced);
    lastSeen=now;
  }
  function disarm(){
    clearInterval(timer);timer=null;
    const saved=tape;tape=null;
    return saved;
  }
  function set(take){
    const data=take?.sync?.cinema;
    scene=data?createCinemaScene(data,core.projectionTargets):null;
    total=data?engine.sync.video(take.frames,take.sampleRate).count:0;
    detail=error='';progress=0;last=null;
  }
  function status(){
    return {capable,direct,active:!!controller,recording:!!tape,ready:!!scene,frames:total,
      progress,detail,error,last};
  }
  function refreshFilm(){
    traceControls?.panelChanged();
    takeControls?.rail();
  }
  function update(live,linked){
    const label=controller?'RENDER':tape?'CAPTURE':scene?'READY':live||!linked?'AUDIO':'ARMED';
    put($('filmState'),label);
    display.dataset.state=label;
    put($('filmProgress'),error||detail||(tape?'Capturing stage, stereo and gestures':
      !capable?'Movie export needs WebCodecs':scene?total.toLocaleString('en-US')+' frames · 24-bit stereo':
        linked?'Press REC to capture the stage':'Enable Link for video'));
    display.style.setProperty('--render',controller&&total?100*progress/total+'%':'0%');
  }
  async function movie(take,reader,toDisk,download){
    if(!scene||!take?.sync?.cinema||!reader||controller)return false;
    const job=controller=new AbortController();
    const {signal}=job;
    error='';detail='Preparing movie…';last=null;progress=0;
    let out,canvas;
    try{
      // Request the destination while the hardware key still has activation.
      const opening=openCinemaOutput(toDisk);
      refreshFilm();
      out=await opening;
      signal.throwIfAborted();
      const clock=engine.sync.video(take.frames,take.sampleRate);
      canvas=document.createElement('canvas');
      const visual=await createCarbonStageArt(canvas,binary);
      visual.resize({width:1920,height:1080});
      const info=await renderCarbonFilm({
        clock,take,score:take.sync.cinema.score,write:out.write,patch:out.patch,signal,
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
      last={...info,bytes:result.bytes,storage:out.mode};
      detail=(toDisk?'Saved':'Exported')+' · '+info.frames+' frames · '+(result.bytes/1048576).toFixed(1)+' MiB';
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
  return {arm,observe,disarm,set,read:status,update,movie,cancel,shot:value=>scene?.(value)};
}
