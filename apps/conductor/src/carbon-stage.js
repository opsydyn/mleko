// A single projection surface follows the audible transport. The editor
// borrows it on the Stage page, and the expanded view borrows it on demand.
function installCarbonStage(visual){
  const signals=createStageSignals(engine.carbon);
  const canvas=$('carbon'),home=$('stage'),keys=$('stageExpand'),studio=$('studio');
  const screen=$('projector'),back=$('projectorBack'),patch=$('stageCaption');
  let last,draws=0,hideTimer,focus,previewing=false,failed=false,clock=0;
  const isPanel=()=>studio.open&&studio.dataset.panel==='stage';
  const expanded=()=>!screen.hidden;
  function move(){
    const host=expanded()?screen:isPanel()?$('stageMonitor'):home;
    if(host && canvas.parentElement!==host){
      host.prepend(canvas);
      visual.resize();
    }
    refresh();
  }
  function showKey(){
    clearTimeout(hideTimer);
    screen.classList.remove('quiet');
    hideTimer=setTimeout(()=>{
      if(expanded()&&!back.matches(':focus-visible'))screen.classList.add('quiet');
    },1900);
  }
  function close(){
    if(!expanded())return;
    clearTimeout(hideTimer);
    if(document.fullscreenElement===screen)document.exitFullscreen().catch(()=>{});
    screen.hidden=true;
    document.body.classList.remove('projecting');
    $('top').inert=home.parentElement.inert=false;
    move();
    focus?.focus({preventScroll:true});
  }
  function expand(){
    if(expanded()||takeControls?.restoring||document.querySelector('dialog[open]'))return;
    focus=document.activeElement;
    screen.hidden=false;
    document.body.classList.add('projecting');
    $('top').inert=home.parentElement.inert=true;
    move();
    screen.focus({preventScroll:true});
    showKey();
    // Some offline viewers prohibit immersive mode. The overlay remains
    // usable at the viewport size and Escape works in either case.
    screen.requestFullscreen?.().catch(()=>{});
  }
  keys.addEventListener('mleko:expand',expand);
  keys.addEventListener('mleko:patch',()=>editor.open('stage'));
  back.onclick=close;
  screen.onpointermove=screen.onpointerdown=showKey;
  screen.ondblclick=close;
  document.addEventListener('fullscreenchange',()=>{
    if(!document.fullscreenElement)close();
  });
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
    if(expanded()){
      if(e.key==='Escape'||e.key.toLowerCase()==='f'){e.preventDefault();close();}
      else if(e.key===' ' && e.target!==back){e.preventDefault();toggle();}
      else if(e.key==='Tab')showKey();
    }else if(e.key.toLowerCase()==='f'&&!e.target.closest('input,select,textarea,dialog,[contenteditable]')){
      e.preventDefault();expand();
    }
  },true);
  for(const event of ['mleko:projection','mleko:monitor','close'])studio.addEventListener(event,move);
  const observer=new ResizeObserver(()=>{visual.resize();refresh();});
  observer.observe(canvas);
  function strike(kind){
    signals.strike(kind,performance.now());
    if(typeof desk!=='undefined')desk?.audience.strike(kind);
    refresh();
  }
  function measure(){
    const sample=snapshot(),runtime=transport.runtimePlan??plan;
    const leader=sample.a.playing!==sample.b.playing?Number(sample.b.playing):(sample.handoff?.leader??runtime.master);
    const {params}=signals.read(runtime,sample,performance.now());
    portControls?.project(params);
    takeControls.cinema.observe(sample,leader,params);
  }
  let monitorTime=-Infinity;
  function preview(frame,visual,i,backlog){
    // Monitor the encoded picture, with the same aspect as the master.
    // Reading the frame for display is optional, and never gates encoding.
    // Encoded frames may be moving even while this monitor must be still.
    // Test the current preference at presentation time, including the tail
    // of queued frames arriving after a toggle or STOP.
    if(reduced||visual?.reduced||failed||studio.open||!canvas.width||!canvas.height)return;
    const now=performance.now();
    const interval=backlog>48?220:backlog>20?120:expanded()?30:63;
    if(i&&now-monitorTime<interval)return;
    monitorTime=now;
    const ctx=canvas.getContext('2d');
    const w=canvas.width,h=canvas.height,scale=min(w/1920,h/1080);
    ctx.save();
    try{
      ctx.resetTransform();
      ctx.fillStyle='#070c18';ctx.fillRect(0,0,w,h);
      ctx.drawImage(frame,(w-1920*scale)/2,(h-1080*scale)/2,1920*scale,1080*scale);
      last={...last,visual,params:visual.params,takeFrame:i};
      draws++;
    }finally{ctx.restore();}
  }
  function draw(frame,master){
    if(failed)return;
    const panel=isPanel(),draft=panel?editor.surface()?.plan:undefined;
    const audition=studio.open&&monitor?.snapshot;
    if(previewing!==!!audition){signals.reset();previewing=!!audition;}
    const sample=audition||frame;
    // A single running deck owns the visual beat, even when the paused
    // side is still the leader in the two-deck arrangement.
    const shot=sample.cinema;
    const leader=shot?.leader??(sample.a.playing!==sample.b.playing?Number(sample.b.playing):
      (audition?sample.leader:sample.handoff?.leader??transport.runtimePlan?.master??master));
    const score=draft??monitor?.activePlan??sample.takePlan??transport.runtimePlan??plan;
    const grid=shot?.grid??(audition?monitor.grids?.[leader]:decks[leader]?.grid);
    const now=performance.now();
    const visible=expanded()||panel||audition||!studio.open;
    if(!visible || !canvas.clientWidth || !canvas.clientHeight)return;
    // Keep the output quiet when the user requests reduced motion.
    // The audio meter continues to run independently.
    if(reduced&&!dirty&&last&&!shot)return;
    // For still movies keep the live deck monitor moving if requested.
    // The movie workers can reuse their static picture independently.
    if(!reduced&&takeControls?.cinema?.monitoring&&!panel&&!audition)return;
    if(!dirty&&now-clock<1000/(panel?30:60)-1)return;
    clock=now;
    try{
      const {values,params}=shot?{values:sample.gestures.values,params:shot.params}:signals.read(score,sample,now);
      const automation=draft&&!audition?engine.carbon.gestureFrame(score,frame.gestures?.beat??0):sample.gestures?.values;
      if(automation)for(const name of engine.carbon.projectionTargets)if(name in automation)params[name]=automation[name];
      if(!draft&&!audition&&!sample.takePlan)portControls?.project(params);
      if(!shot)takeControls?.cinema?.observe(sample,leader,params);
      visual.draw(shot?.sample??sample,params,reduced||shot?.reduced,{grid,leader});
      draws++;
      last={values,params,takeFrame:sample.takeFrame,gestureBeat:sample.gestures?.beat,visual:visual.last,preview:!!draft,audition:!!audition};
      const count=plan.projections?.length??0;
      put(patch,count+(count===1?' PATCH':' PATCHES'));
    }catch(error){
      failed=true;
      console.error(error);
      notify('Stage drawing stopped · Audio is still running');
    }
  }
  // Preserve the original transport object and all of its getters. Only
  // jog wheel commits enter here. Automatic seeks cannot trigger a jog.
  const performanceTransport=Object.create(transport);
  for(const name of ['seek','nudge'])performanceTransport[name]=(...args)=>{
    transport[name](...args);
    strike('jog');
  };
  return Object.freeze({draw,measure,preview,strike,expand,close,reset:signals.reset,performanceTransport,
    get expanded(){return expanded();},get info(){return visual.info;},
    get draws(){return draws;},get last(){return last;},
    get active(){
      if(failed||reduced)return false;
      if(studio.open&&monitor?.activePlan)return true;
      return signals.active&&(!studio.open||isPanel());
    },
    dispose(){observer.disconnect();clearTimeout(hideTimer);visual.dispose?.();}});
}
