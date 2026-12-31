// Observe the protected stereo programme on a parallel branch. The tap has
// no return path to the speakers. All state is local to this AudioContext.
export function createCarbonMeter(context,source,offlinePublish){
  // This kernel also runs in the offline file's inline AudioWorklet. It
  // never transfers PCM to the UI and retains only 60 short summaries.
  function meterKernel(rate,publish){
    const floor=-120,db=x=>x>1e-6?20*Math.log10(x):floor;
    const loud=x=>x>0?Math.max(floor,-.691+10*Math.log10(x)):floor;

    // K-weighting. Bilinear transforms preserve the two BS.1770 stages
    // across Web Audio sample rates, including 44.1, 48 and 96 kHz.
    const shelf=Math.tan(Math.PI*1681.974450955533/rate),q=.7071752369554196;
    const a=1+shelf/q+shelf*shelf,vh=10**(3.999843853973347/20),vb=vh**.4996667741545416;
    const b0=(vh+vb*shelf/q+shelf*shelf)/a,b1=2*(shelf*shelf-vh)/a,b2=(vh-vb*shelf/q+shelf*shelf)/a;
    const a1=2*(shelf*shelf-1)/a,a2=(1-shelf/q+shelf*shelf)/a;
    const hp=Math.tan(Math.PI*38.13547087602444/rate),d=hp/.5003270373238773,den=1+d+hp*hp;
    const h1=2*(hp*hp-1)/den,h2=(1-d+hp*hp)/den;
    // BS.1770 Annex 2, four interpolation phases of a 48-tap FIR.
    // The other two phases are mirror images. Preserve history across
    // quanta and across meter report boundaries.
    const p=[.001708984375,.010986328125,-.0196533203125,.033203125,-.0594482421875,
      .1373291015625,.97216796875,-.102294921875,.047607421875,-.026611328125,
      .014892578125,-.00830078125];
    const q2=[-.0291748046875,.029296875,-.0517578125,.089111328125,-.16650390625,
      .465087890625,.77978515625,-.2003173828125,.1015625,-.0582275390625,
      .0330810546875,-.0189208984375];
    let clips=0;
    function channel(){
      const delay=new Float64Array(24);
      let pos=0,s0=0,s1=0,t0=0,t1=0,held=0,over=false,peak=0,tp=0;
      function push(x){
        const abs=Math.abs(x);
        peak=Math.max(peak,abs);
        delay[pos]=delay[pos+12]=x;
        let u=0,v=0,w=0,z=0;
        for(let i=0;i<12;i++){
          const f=delay[pos+i],r=delay[pos+11-i];
          u+=p[i]*f;v+=q2[i]*f;w+=q2[i]*r;z+=p[i]*r;
        }
        pos=pos===0?11:pos-1;
        // Align the original peak with the centre of the delayed FIR.
        const high=Math.max(Math.abs(u),Math.abs(v),Math.abs(w),Math.abs(z),Math.abs(delay[pos+6]));
        if(!over&&high>=1)clips++;
        over=high>=1;
        tp=Math.max(tp,abs,high);
        held=Math.max(held,abs,high);
        const y=b0*x+s0;
        s0=b1*x-a1*y+s1;s1=b2*x-a2*y;
        const k=y+t0;
        t0=-2*y-h1*k+t1;t1=y-h2*k;
        return k*k;
      }
      return {push,reset(){held=0;over=false;},
        flush(){
          const result={peak,tp,held};
          peak=tp=0;
          return result;
        }};
    }
    const left=channel(),right=channel();
    const history=new Array(60);
    let index=0,bins=0,n=0,samples=0,next=Math.round(rate/20);
    let l=0,r=0,cross=0,energy=0;
    function commit(){
      const L=left.flush(),R=right.flush();
      history[index]={n,l,r,cross,energy,L,R};
      bins=Math.min(60,bins+1);
      const prior=history[(index+59)%60]??history[index];
      let ll=0,rr=0,lr=0,m=0,s=0,mc=0,sc=0;
      for(let j=0;j<bins;j++){
        const b=history[(index+60-j)%60];
        s+=b.energy;sc+=b.n;
        if(j<8){
          ll+=b.l;rr+=b.r;lr+=b.cross;
          m+=b.energy;mc+=b.n;
        }
      }
      publish({
        peak:[db(Math.max(prior.L.peak,L.peak)),db(Math.max(prior.R.peak,R.peak))],
        rms:[db(Math.sqrt(ll/mc)),db(Math.sqrt(rr/mc))],
        truePeak:[db(Math.max(prior.L.tp,L.tp)),db(Math.max(prior.R.tp,R.tp))],
        hold:[db(L.held),db(R.held)],clips,
        correlation:Math.min(ll,rr)>mc*1e-12?Math.max(-1,Math.min(1,lr/Math.sqrt(ll*rr))):0,
        momentary:loud(m/mc),shortTerm:loud(s/sc)
      });
      n=l=r=cross=energy=0;
      index=(index+1)%60;
      if(!index)samples=0;
      next=Math.round((index+1)*rate/20);
    }
    function process(a,b,offset,length){
      for(let j=offset;j<offset+length;j++){
        const x=Number.isFinite(a[j])?a[j]:0,y=Number.isFinite(b[j])?b[j]:0;
        l+=x*x;r+=y*y;cross+=x*y;
        energy+=left.push(x)+right.push(y);
        n++;
        if(++samples>=next)commit();
      }
    }
    return {process,reset(){clips=0;left.reset();right.reset();}};
  }

  // Offline consumers drive the same kernel without an audio graph.
  if(offlinePublish)return meterKernel(context.sampleRate,offlinePublish);

  function registerMeter(){
    class ProgrammeMeter extends AudioWorkletProcessor {
      constructor(options){
        super();
        this.sequence=0;
        this.closed=false;
        this.silence=new Float32Array(128);
        this.live=options.processorOptions.live;
        this.waiting=false;
        this.latest=null;
        this.kernel=meterKernel(sampleRate,reading=>{
          // Bound the live queue to one in-flight update plus the newest
          // summary. Even a blocked UI cannot stop audio-thread detection.
          if(this.waiting)this.latest=reading;
          else this.send(reading);
        });
        this.port.onmessage=({data})=>{
          if(data==='dispose'){this.closed=true;this.port.close();return;}
          if(data==='ack'){
            this.waiting=false;
            if(this.latest)this.send(this.latest);
            return;
          }
          this.sequence=data;
          this.latest=null;
          this.kernel.reset();
        };
      }
      send(reading){
        this.port.postMessage({sequence:this.sequence,reading});
        this.latest=null;
        this.waiting=this.live;
      }
      process(inputs){
        if(this.closed)return false;
        // A stopped upstream source supplies no channels. Let all rolling
        // windows decay through silence while retaining held peaks.
        const a=inputs[0][0]??this.silence,b=inputs[0][1]??a;
        this.kernel.process(a,b,0,a.length);
        return true;
      }
    }
    registerProcessor('carbon-programme-meter',ProgrammeMeter);
  }

  const silent=()=>[-120,-120];
  let reading={peak:silent(),rms:silent(),truePeak:silent(),hold:silent(),clips:0,correlation:0,
    momentary:-120,shortTerm:-120,mode:'starting'};
  let disposed=false,sequence=0,node,tap,poll,timer,kernel;
  function release(){
    if(tap){
      try{source.disconnect(tap);}
      catch(error){if(error.name!=='InvalidAccessError')throw error;}
      tap.disconnect();
      tap=null;
    }
    if(node){
      node.onprocessorerror=null;
      node.port.onmessage=null;
      node.port.postMessage('dispose');
      node.port.close();
      node=null;
    }
    if(timer!=null)clearInterval(timer);
    poll=kernel=timer=null;
  }
  // AnalyserNode is a snapshot fallback for browsers without a worklet
  // context. Copy only new samples. After a long UI stall the retained
  // window may not cover all intervening peaks, so expose this mode.
  function fallback(){
    release();
    if(disposed)return;
    const rate=context.sampleRate;
    const size=Math.min(32768,2**Math.ceil(Math.log2(rate*.25)));
    const frame=()=>Math.round(context.currentTime*rate);
    let last=frame();
    const split=context.createChannelSplitter(2);
    const channels=[0,1].map(i=>{
      const analyser=context.createAnalyser();
      analyser.fftSize=size;
      split.connect(analyser,i);
      return {analyser,pcm:new Float32Array(size)};
    });
    source.connect(split);
    tap=split;
    reading={...reading,mode:'analyser'};
    kernel=meterKernel(rate,r=>{reading={...r,mode:'analyser'};});
    poll=()=>{
      const end=frame(),count=end-last;
      if(count<1)return;
      last=end;
      for(const {analyser,pcm} of channels)analyser.getFloatTimeDomainData(pcm);
      const take=Math.min(size,count);
      kernel.process(channels[0].pcm,channels[1].pcm,size-take,take);
    };
    timer=setInterval(poll,50);
  }
  async function start(){
    if(!context.audioWorklet||typeof AudioWorkletNode==='undefined'){fallback();return;}
    try{
      // Each context needs only one registration even if the meter is
      // re-mounted. The weak cache never owns the lifetime of a context.
      const registry=createCarbonMeter.modules??=new WeakMap();
      if(!registry.has(context)){
        const module=meterKernel.toString()+'\n('+registerMeter.toString()+')();';
        // Chromium can reject blob:null worklet imports from a standalone file.
        const url=globalThis.location?.protocol==='file:'?
          'data:text/javascript;charset=utf-8,'+encodeURIComponent(module):
          URL.createObjectURL(new Blob([module],{type:'text/javascript'}));
        registry.set(context,context.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url)));
      }
      await registry.get(context);
      if(disposed)return;
      // Offline renders terminate before the UI can acknowledge the final
      // quantum. Deliver all summaries in this non-real-time case.
      const live=typeof context.startRendering!=='function';
      node=new AudioWorkletNode(context,'carbon-programme-meter',{
        numberOfInputs:1,numberOfOutputs:0,channelCount:2,channelCountMode:'explicit',
        processorOptions:{live}
      });
      node.port.onmessage=({data})=>{
        if(disposed||!node)return;
        if(data.sequence===sequence)reading={...data.reading,mode:'worklet'};
        if(live)node.port.postMessage('ack');
      };
      node.onprocessorerror=fallback;
      if(sequence)node.port.postMessage(sequence);
      source.connect(node);
      tap=node;
      reading={...reading,mode:'worklet'};
    }catch{fallback();}
  }
  return {
    ready:start(),
    read(){poll?.();return reading;},
    reset(){
      if(disposed)return;
      poll?.();
      kernel?.reset();
      node?.port.postMessage(++sequence);
      reading={...reading,hold:silent(),clips:0};
    },
    dispose(){if(disposed)return;disposed=true;release();}
  };
}
