// The audience owns one fixed-size renderer. It can skip a late preview,
// never queue pictures behind the encoder or borrow an editor canvas.
function performProjector(){
  let art,canvas,grid;
  self.onmessage=async({data})=>{
    try{
      if(data.binary){
        canvas=new OffscreenCanvas(1920,1080);
        art=await createCarbonStageArt(canvas,data.binary);
        art.resize({width:1920,height:1080});
        self.postMessage({ready:true});
        return;
      }
      if(data.grid)grid={duration:data.grid.duration,performance:data.grid.events,beatAt:t=>t};
      art.draw(data.sample,data.params,data.still,{grid,leader:data.leader});
      const bitmap=canvas.transferToImageBitmap();
      self.postMessage({bitmap,version:data.version,visual:art.last},[bitmap]);
    }catch(error){self.postMessage({error:error.message});}
  };
}
function installAudience(){
  const signals=createStageSignals(engine.carbon);
  let popup,worker,url,timer,raf,still=motionSetting.matches,ready=false,rendering=false;
  let frames=0,last,version=0,painted=-1,previousGrid,lastSample=0;
  function close(){
    clearInterval(timer);
    worker?.terminate();worker=undefined;
    if(url)URL.revokeObjectURL(url);
    if(popup&&!popup.closed){
      popup.cancelAnimationFrame(raf);
      popup.close();
    }
    popup=null;url=null;ready=rendering=false;previousGrid=last=undefined;
    signals.reset();
  }
  function fail(message){close();notify(message);}
  function feed(ctx){
    if(!popup||popup.closed){close();return;}
    raf=popup.requestAnimationFrame(()=>feed(ctx));
    if(!ready||rendering||!decks.every(Boolean)||still&&painted===version)return;
    const now=performance.now(),run=takeControls.read();
    const row=transport.rowAt();
    if(!run.playing&&!row.playA&&!row.playB&&!signals.active&&painted===version&&now-lastSample<250)return;
    const recorded=run.playing&&takeControls.sample(run.playFrame);
    const shot=recorded&&takeControls.cinema.shot(recorded);
    const runtime=transport.runtimePlan??plan;
    const frame=shot?.sample??snapshot(row);
    const leader=shot?.leader??(frame.a.playing!==frame.b.playing?Number(frame.b.playing):frame.handoff?.leader??runtime.master);
    const source=shot?.grid??decks[leader].grid;
    let grid;
    if(source!==previousGrid){
      grid=createCinemaTape(engine,context.sampleRate,[source]).grids[0];
      previousGrid=source;
    }
    const params=shot?.params??signals.read(runtime,frame,now).params;
    if(!shot){
      const values=frame.gestures?.values??{};
      for(const key of engine.carbon.projectionTargets)if(key in values)params[key]=values[key];
      portControls?.project(params);
    }
    // Send only scalar visual inputs. Audio data and score text stay private.
    const lane=({playing,beat,bass,air,hit,energy})=>({playing,beat,bass,air,hit,energy});
    const sample={a:lane(frame.a),b:lane(frame.b),mix:frame.mix};
    rendering=true;lastSample=now;
    worker.postMessage({sample,params,leader,grid,still:still||!!shot?.reduced,version});
  }
  function toggle(){
    if(popup&&!popup.closed){close();return;}
    close();
    if(!window.Worker||!window.OffscreenCanvas)return notify('Audience needs OffscreenCanvas and workers.');
    popup=window.open('','_blank','popup,width=960,height=540');
    if(!popup)return notify('Allow a pop-up to open Audience. Your mix is unchanged.');
    try{
      const win=popup,doc=win.document;
      doc.title='Mleko · Audience';
      doc.body.style.cssText='margin:0;background:#000;overflow:hidden;cursor:none';
      const canvas=doc.createElement('canvas');
      canvas.width=1920;canvas.height=1080;
      canvas.style.cssText='display:block;width:100vw;height:100vh;object-fit:contain;background:#000';
      doc.body.append(canvas);
      const ctx=canvas.getContext('2d',{alpha:false});
      const full=()=>{
        if(doc.fullscreenElement)doc.exitFullscreen().catch(()=>{});
        else doc.documentElement.requestFullscreen?.().catch(()=>notify('Use the window controls for fullscreen.'));
      };
      canvas.ondblclick=full;
      doc.onkeydown=e=>{
        if(e.key.toLowerCase()==='f')full();
        if(e.key==='Escape'&&!doc.fullscreenElement)close();
      };
      const script=document.querySelector('script[type=module]').textContent;
      const library=script.slice(script.indexOf('/* Begin projector library */'),script.indexOf('/* End projector library */'));
      url=URL.createObjectURL(new Blob([library,'\n(',performProjector.toString(),')();'],{type:'text/javascript'}));
      const current=worker=new Worker(url);
      version++;frames=0;
      worker.onerror=()=>{if(current===worker)fail('Audience projector unavailable · Audio continues');};
      worker.onmessage=({data})=>{
        if(current!==worker||win.closed){data.bitmap?.close();return;}
        if(data.error)return fail('Audience projector · '+data.error);
        if(data.ready){ready=true;return;}
        rendering=false;
        try{
          if(data.version!==version)return;
          ctx.drawImage(data.bitmap,0,0);
          painted=version;frames++;last=data.visual;
        }finally{data.bitmap.close();}
      };
      worker.postMessage({binary});
      timer=setInterval(()=>{if(win.closed)close();},300);
      feed(ctx);
      notify('Audience open · Move the window to your display and double-click for fullscreen.');
    }catch{fail('Could not open the audience projector.');}
  }
  function motion(){still=!still;version++;}
  return Object.freeze({toggle,motion,close,strike(kind){if(popup)signals.strike(kind,performance.now());},
    read(){return {open:!!popup&&!popup.closed,ready,still,frames,last};}});
}
