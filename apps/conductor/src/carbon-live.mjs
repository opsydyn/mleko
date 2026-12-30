// Each projector gets a private WASM instance. Only the measured scene
// crosses this boundary. The worker never owns the transport or the mix.
export function liveProjector(){
  let canvas,art,grids;
  self.onmessage=async({data})=>{
    try{
      if(data.binary){
        canvas=new OffscreenCanvas(1920,1080);
        art=await createCarbonStageArt(canvas,data.binary);
        art.resize({width:1920,height:1080});
        grids=data.grids.map(({duration,events})=>({duration,performance:events,beatAt:t=>t}));
        const a={playing:true,beat:0,bass:.2,energy:.3,hit:.25,air:.4};
        // Compile hot drawing loops before starting the stereo clock.
        for(let j=0;j<5;j++){
          a.beat=j*.03;
          art.draw({a,b:a,mix:.5});
          canvas.transferToImageBitmap().close();
        }
        self.postMessage({ready:true});
        return;
      }
      const {i,shot,point}=data,ts=performance.now();
      if(data.grid){
        const {duration,events}=data.grid;
        grids[shot.leader]={duration,performance:events,beatAt:t=>t};
      }
      // Reuse a still canvas only in this fixed-size, private worker. Every
      // submission still receives its own timestamp, duration and frame.
      if(!shot.reduced||!art.last?.reduced)
        art.draw(shot.sample,shot.params,shot.reduced,{leader:shot.leader,grid:grids[shot.leader]});
      const td=performance.now();
      const init={timestamp:point.us,duration:Math.max(1,point.duration)};
      const frame=art.surface?new VideoFrame(art.surface,{...init,format:'RGBX',codedWidth:1920,codedHeight:1080})
        :new VideoFrame(canvas,init);
      self.postMessage({i,frame,visual:art.last,draw:td-ts,send:performance.now()-td},[frame]);
    }catch(e){self.postMessage({error:e.message});}
  };
}

// Bound work in samples, pictures and encoder requests independently.
// A failing movie must never delay the worklet or invalidate a stereo take.
export function createLiveCapture({engine,rate,binary,library,projector,preview,muxer,open,env=globalThis}){
  const clock=engine.sync.live(rate);
  const slots=new Map(),workers=[];
  const stats={status:'arming',codec:'',workers:0,scheduled:0,encoded:0,written:0,
    peak:0,beforeStop:0,drainMs:0,error:''};
  let output,encoder,mux,url,reader,delivered=0,offset=0,tail=new Uint8Array();
  let dispatched=0,submitted=0,writes=Promise.resolve(),final,resolveDone,timer,done=false;
  let description,stopAt,endWarmup;
  const active=()=>!done&&stats.status!=='failed';
  const read=()=>({...stats,queued:stats.scheduled-stats.written,submitted,dispatched,
    samples:delivered,rate});
  function release(){
    // The encoder can fail asynchronously during worker initialization.
    // Resolve the wait even when terminated projectors never reply.
    endWarmup?.();endWarmup=null;
    clearTimeout(timer);
    for(const w of workers)w.terminate();
    workers.length=0;
    if(url)env.URL.revokeObjectURL(url);
    url=null;
    if(encoder&&encoder.state!=='closed')encoder.close();
    for(const slot of slots.values())slot.frame?.close();
    slots.clear();reader=null;tail=null;
  }
  function fail(reason){
    if(!active())return;
    stats.status='failed';
    stats.error=reason?.name==='QuotaExceededError'?'Movie storage full':reason.message||String(reason);
    release();
    void output?.abort().catch(()=>{});
    resolveDone?.(null);
  }
  function safe(fn){
    return (...args)=>{if(active())try{fn(...args);}catch(e){fail(e);}};
  }
  async function prepare(grids){
    try{
      if(!env.VideoFrame||!env.VideoEncoder||!env.Worker||!env.OffscreenCanvas)
        throw Error('Live needs WebCodecs and OffscreenCanvas');
      let config;
      for(const [type,codec] of [['avc','avc1.42002a'],['vp9','vp09.00.41.08'],['vp8','vp8']]){
        const candidate={codec,width:1920,height:1080,framerate:60,bitrate:20000000,
          latencyMode:'realtime',...(type==='avc'?{avc:{format:'avc'}}:{})};
        if((await env.VideoEncoder.isConfigSupported(candidate).catch(()=>null))?.supported){
          stats.codec=type;config=candidate;break;
        }
      }
      if(!config)throw Error('No compatible 1080p60 encoder');
      output=await open(false);
      if(!active()){await output.abort();return;}
      if(!output.patch)throw Error('Live needs seekable local storage');
      encoder=new env.VideoEncoder({output:safe(encoded),error:fail});
      encoder.configure(config);
      if(!active())return;
      encoder.ondequeue=safe(pump);
      const script=new Blob([library,'\n(',projector.toString(),')();'],{type:'text/javascript'});
      url=env.URL.createObjectURL(script);
      stats.workers=Math.min(3,Math.max(1,(env.navigator?.hardwareConcurrency||4)-1));
      const cancelled=new Promise(resolve=>{endWarmup=resolve;});
      await Promise.race([cancelled,Promise.all(Array.from({length:stats.workers},()=>new Promise((resolve,reject)=>{
        const w=new env.Worker(url);
        w.jobs=new Set();w.gridIndices=[];
        workers.push(w);
        w.onerror=e=>{const error=Error(e.message||'Live projector stopped');reject(error);fail(error);};
        w.onmessage=({data})=>{
          if(!active()){data.frame?.close();return;}
          if(data.error){const e=Error(data.error);reject(e);fail(e);return;}
          if(data.ready){resolve();return;}
          if(!w.jobs.delete(data.i)||!data.frame||!slots.has(data.i)){
            data.frame?.close();fail(Error('Unexpected live picture'));return;
          }
          stats.draw=(stats.draw||0)+(data.draw??0);
          stats.send=(stats.send||0)+(data.send??0);
          stats.painted=(stats.painted||0)+1;
          const slot=slots.get(data.i);
          slot.frame=data.frame;
          slot.visual=data.visual;
          safePump();
        };
        w.postMessage({binary,grids});
      }))),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Projector setup timed out')),10000);})]);
      clearTimeout(timer);endWarmup=null;
      if(active())stats.status='armed';
    }catch(e){fail(e);}
  }
  function start(sample){
    if(!active())return;
    if(stats.status!=='armed')throw Error('Live is not armed');
    reader=sample;stats.status='recording';
  }
  // Keep the single encoder ordered even when adjacent workers finish
  // backwards. Bound transferable GPU surfaces separately from scene data.
  function pump(){
    while(submitted<dispatched&&encoder.encodeQueueSize<5&&submitted-stats.encoded<10){
      const slot=slots.get(submitted);
      if(!slot.frame)break;
      const {frame}=slot;
      slot.frame=null;
      try{
        encoder.encode(frame,{keyFrame:submitted%120===0});
        try{preview?.(frame,slot.visual,submitted,stats.scheduled-stats.written);}
        catch(e){stats.monitorError=e.message;preview=null;}
      }
      finally{frame.close();}
      submitted++;
    }
    // Pre-position a few jobs per worker so a paint or a burst of
    // controller traffic need not serialize the workers on the UI thread.
    for(let depth=0;depth<3;depth++)for(const w of workers){
      if(dispatched===stats.scheduled||dispatched-submitted>=9)break;
      if(w.jobs.size>depth)continue;
      const i=dispatched++,slot=slots.get(i);
      w.jobs.add(i);
      // Each worker consumes jobs in dispatch order. Send a section map
      // only with its first picture on this worker. Already queued pictures
      // retain their old grid even if the deck is replaced during backlog.
      const {leader,gridIndex}=slot.shot;
      let grid;
      if(slot.grid&&w.gridIndices[leader]!==gridIndex){
        grid={duration:slot.grid.duration,events:slot.grid.performance};
        w.gridIndices[leader]=gridIndex;
      }
      w.postMessage({i,point:slot.point,shot:slot.shot,grid});
      slot.shot=slot.grid=null;
    }
    if(final&&submitted===stats.scheduled&&!final.flushing){
      final.flushing=true;
      void seal().catch(fail);
    }
  }
  const safePump=safe(pump);
  function encoded(chunk,metadata){
    const i=stats.encoded,slot=slots.get(i);
    if(!slot||chunk.timestamp!==slot.point.us||!chunk.byteLength||(!i&&chunk.type!=='key'))
      throw Error('Missing or out-of-order picture '+i);
    const config=metadata?.decoderConfig?.description;
    if(config){
      const bytes=new Uint8Array(config);
      if(description&&(description.length!==bytes.length||bytes.some((v,n)=>description[n]!==v)))
        throw Error('Live encoder changed format');
      description=bytes;
    }
    if(!i&&stats.codec==='avc'&&!description)throw Error('Missing AVC configuration');
    const data=new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    stats.encoded++;
    writes=writes.then(async()=>{
      if(!active())return;
      mux??=await muxer({live:true,write:output.write,patch:output.patch,codec:stats.codec,
        sampleRate:rate,avcC:stats.codec==='avc'?description:undefined});
      await mux.add(i,chunk.type==='key',data,slot.pcm,slot.point);
      slots.delete(i);stats.written++;
    }).catch(fail);
    pump();
  }
  function schedule(limit,bytes,shot){
    // Hold compact snapshots and PCM during short stalls, up to three
    // seconds of video backlog. Only nine jobs can turn into
    // unsubmitted video surfaces, even when the queue is full.
    if(limit-stats.written>180)throw Error('Live exceeded three seconds of backlog');
    let pos=0;
    while(stats.scheduled<limit){
      const i=stats.scheduled,point=(final?.clock??clock).at(i);
      const next=final&&i+1===limit?delivered:clock.at(i+1).sample;
      const end=pos+(next-offset)*6;
      if(offset!==point.sample||end<=pos||end>bytes.length)throw Error('Live PCM boundary mismatch');
      const {sample,leader,reduced,params,grid,gridIndex}=shot(point.sample);
      slots.set(i,{point,shot:{sample,leader,reduced,params,gridIndex},grid,pcm:bytes.slice(pos,end)});
      offset=next;pos=end;stats.scheduled++;
    }
    stats.peak=Math.max(stats.peak,stats.scheduled-stats.written);
    tail=bytes.slice(pos);
    pump();
  }
  const pcm=safe((bytes,total,position)=>{
    if(!reader||total!==delivered+bytes.length/6)throw Error('Discontinuous live audio');
    delivered=total;
    // Two pictures of lookahead for bracketing observations and control
    // callbacks. Take a copy before the recorder recycles its PCM slab.
    const joined=new Uint8Array(tail.length+bytes.length);
    joined.set(tail);joined.set(bytes,tail.length);
    schedule(Math.max(0,clock.ready(total)-2),joined,n=>reader(n,position).shot);
  });
  function stopping(){
    if(stats.status!=='recording')return;
    stats.status='draining';
    stats.beforeStop=stats.encoded;stats.samplesBeforeStop=delivered;
    stopAt=performance.now();
  }
  function finish(take,shot){
    if(!active())return Promise.resolve(null);
    stopping();
    return new Promise(resolve=>{
      resolveDone=resolve;
      try{
        const {frames,sampleRate,sync}=take;
        if(delivered!==frames||sampleRate!==rate||!sync?.cinema?.score)
          throw Error('Unpaired movie or score');
        final={frames,score:sync.cinema.score,clock:engine.sync.video(frames,rate)};
        timer=setTimeout(()=>fail(Error('Live encoder or disk stalled')),10000);
        schedule(final.clock.count,tail,shot);
        if(tail.length||offset!==frames)throw Error('Trailing stereo mismatch');
      }catch(e){fail(e);}
    });
  }
  async function seal(){
    await encoder.flush();
    await writes;
    if(!active())return;
    if(stats.written!==final.clock.count||stats.encoded!==stats.written)
      throw Error('Incomplete video stream');
    const toAudience=await mux.finish(final);
    if(!active())return;
    const file=await output.finish();
    if(!active()){await file.remove();return;}
    if(toAudience)file.audience=toAudience(file.blob);
    stats.drainMs=Math.round(performance.now()-stopAt);
    stats.status='ready';stats.bytes=file.bytes;
    done=true;release();
    resolveDone(file);
  }
  return {read,prepare,start,pcm,stopping,finish,get backlog(){return stats.scheduled-stats.written;},abort:(e)=>fail(e??Error('Live cancelled'))};
}
