const $=id=>document.getElementById(id);
const letters=['A','B'];
const {min,max,floor,round}=Math;
const pad=n=>String(n).padStart(2,'0');
const fmt=t=>floor(t/60)+':'+pad(floor(t%60));
const put=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
const icon=(el,id)=>el.querySelector('use').setAttribute('href','#i-'+id);
let source=example,plan=engine.compile(source);
if(!plan.ok)throw Error(plan.message);
const context=new AudioContext();
const hasStage=typeof createCarbonStageArt==='function';
const art=hasStage?await createCarbonStageArt($('carbon'),binary):createCarbonArt($('carbon'),keyName);
let hardware,desk,takeControls,stageControls,portControls,traceControls;
const motionSetting=matchMedia('(prefers-reduced-motion:reduce)');
let manual=-1,reduced=motionSetting.matches,movieReduced=false;
let renderId=0,dirty=true,toast,forecast,keyPreview,bridgePreview,displayed,lastKeys;
const views=[],decks=[null,null],busy=[false,false];
const deckJobs=createCarbonImports(decks,busy,change);
let disposed=false;
const transport=matched ? createLockedTransport(context,evaluate,change,engine)
  : createCarbonTransport(context,evaluate,change);
function input(i,t,playing,rate){
  const d=decks[i];
  if(!d)return {beat:0,bpm:120,playing:false,section:'flow',energy:0,bass:0,air:0,hit:0};
  return d.scan.signals(d.grid,t,playing,rate);
}
function evaluate(ta,tb,pa,pb,ra,rb,row,gestures){
  const a=input(0,ta,pa,ra),b=input(1,tb,pb,rb);
  if(!gestures&&plan.gestures?.length)gestures=transport.gesturesAt?.(ta,tb);
  const fader=manual>=0?manual:(gestures?.values['mix.position']??-1);
  const position=transport.directMix?.(fader)??fader;
  const sampled=engine.carbon.frame({a,b,mix:position,handoff:row?.handoff},transport.runtimePlan??plan);
  return {...sampled,gestures,bpmA:a.bpm,bpmB:b.bpm,a,b};
}
function snapshot(row){
  if(matched){
    const r=row||transport.rowAt();
    const h=r.handoff??bridgePreview;
    const gestures=traceControls||plan.gestures?.length?transport.gesturesAt(r.timeA,r.timeB):undefined;
    return {...evaluate(r.timeA,r.timeB,r.playA,r.playB,r.rateA,r.rateB,h?{handoff:h}:r,gestures),
      harmony:transport.performanceKeys(r.harmony??keyPreview),handoff:h,
      stems:transport.stemSignals(r.timeA,r.timeB,r.playA,r.playB,h?.relay?{handoff:h}:r,gestures)};
  }
  const a=transport.state(0),b=transport.state(1);
  return evaluate(a.time,b.time,a.playing,b.playing,a.rate,b.rate);
}
const monitor=typeof createScoreMonitor==='function'?createScoreMonitor({transport,decks,busy,engine,prepareStems,notify}):undefined;
const performanceControls=typeof installCueSurface==='function'?installCueSurface():undefined;
if(typeof installTakeSurface==='function')takeControls=installTakeSurface();
window.mleko=Object.freeze({engine,transport,snapshot,performance:performanceControls,take:takeControls,
  get desk(){return desk;},get stage(){return stageControls;},get port(){return portControls;},get trace(){return traceControls;},
  get memory(){return deckJobs.memory(monitor?.splits);},
  get imports(){return deckJobs.stats;},
  get audition(){return monitor?.snapshot;},
  get auditionPlan(){return monitor?.activePlan;},
  // A silent read of both timelines for deterministic previews and export.
  frameAt:(timeA,timeB)=>({...evaluate(timeA,timeB,true,true,1,1,undefined,traceControls?transport.gesturesAt(timeA,timeB):undefined),
    stems:matched?transport.stemSignals(timeA,timeB,true,true):undefined}),
  get source(){return source;},
  get plan(){return plan;},get busy(){return busy.some(Boolean);},
  deck(i){return decks[i]&&{name:decks[i].name,grid:decks[i].grid,sections:decks[i].scan.sections,keys:decks[i].scan.keys,separated:!!decks[i].split,
    pages:decks[i].buffer.cacheInfo,tiles:decks[i].split?.cacheInfo};}
});
function notify(msg){
  clearTimeout(toast);put($('notice'),msg);
  toast=setTimeout(()=>put($('notice'),''),3350);
}
function refresh(){
  if(disposed)return;
  dirty=true;
  if(!renderId)renderId=requestAnimationFrame(draw);
}
function change(){
  if(disposed)return;
  const preview=matched && (plan.phrase?.enabled||plan.harmony||plan.conduct) && !transport.state(0).playing && !transport.state(1).playing
    ? transport.preview():undefined;
  if(conductView)conductView.preview=preview && transport.stemSignals(preview.timeA,preview.timeB,true,true,preview)?.conductor;
  forecast=preview?.phrase;
  keyPreview=preview?.harmony;
  bridgePreview=preview?.handoff;
  performanceControls?.transportChanged();
  traceControls?.panelChanged();
  takeControls?.transportChanged();
  const both=playingPair();
  $('together').disabled=!decks.every(Boolean);
  const map=$('sceneMap');
  if(map)map.disabled=$('together').disabled;
  syncStemRacks();
  icon($('together'),both?'pause':'play');
  put($('together').lastElementChild,both?'Pause both':'Play both');
  $('motion').setAttribute('aria-pressed',reduced);
  $('auto').setAttribute('aria-pressed',followsMix());
  for(const [i,v] of views.entries()){
    const d=decks[i], st=transport.state(i);
    for(const node of [v.play,v.cue,v.loop,v.seek,v.faster,v.slower,v.speed])node.disabled=!d;
    v.sync.disabled=!decks.every(Boolean);
    if(matched){
      put(v.sync,'Lead');
      v.sync.title='Make deck '+letters[i]+' the lead clock in the score';
      v.sync.setAttribute('aria-label',v.sync.title);
      v.sync.setAttribute('aria-pressed',(transport.runtimePlan??plan).master===i);
    }
    v.loop.setAttribute('aria-pressed',st.loop);
    icon(v.play,st.playing?'pause':'play');
    const label=(st.playing?'Pause':'Play')+' deck '+letters[i];
    v.play.title=label+' ('+letters[i]+')';v.play.setAttribute('aria-label',label);
    v.root.setAttribute('aria-busy',busy[i]);
    if(!busy[i])put(v.name,d?.name||'Load audio');
    v.name.title=d?.name||'';
    put(v.speed,st.rate.toFixed(2)+'×');
    v.speed.title=matched?'Reset tempo trim · Tempo changes preserve pitch':'Reset playback speed · changes pitch too';
    if(!d)continue;
    if(matched){
      const speed=transport.state(transport.trimDeck(i)).speed;
      v.faster.disabled=speed>=1.5;v.slower.disabled=speed<=.7;
    }else {v.faster.disabled=st.rate>=2;v.slower.disabled=st.rate<=.5;}
    v.seek.max=st.duration;put(v.duration,fmt(round(st.duration)));
  }
  hardware?.syncPanel();
  refresh();
}
function setPlan(){
  portControls?.onScore();traceControls?.onScore();
  const colors=plan.decks.map(d=>d.ink);
  for(const [i,d] of plan.decks.entries()){
    document.documentElement.style.setProperty(i?'--b':'--a',d.ink);
    views[i].letter.title='Deck '+letters[i]+' · '+d.name;
    views[i].root.setAttribute('aria-label','Deck '+letters[i]+' · '+d.name);
  }
  put($('title'),plan.title);
  document.title=plan.title+(matched?(plan.counterpoint?' · Carbon':plan.stems?' · Stems':plan.timbre?' · Timbre':plan.transition?' · Handoff':plan.harmony?' · Harmony':plan.phrase?' · Phrase lock':' · Beat lock'):'')+' · Mleko';
  if(matched){
    $('link').hidden=false;
    $('timbreTools').hidden=$('timbreLock').hidden=$('timbreEdit').hidden=!plan.timbre;
    document.body.classList.toggle('timbre',!!plan.timbre);
    const armed=!!(plan.lock?.enabled && plan.harmony?.enabled);
    $('timbreLock').disabled=!armed;
    $('timbreLock').setAttribute('aria-pressed',!!(armed && plan.timbre?.enabled));
    $('timbreLock').title=armed ? 'Toggle Timbre during playback (T)' : 'Enable beat and key lock for Timbre';
    if(plan.timbre){
      const pc=k=>round(1000*plan.timbre[k])/10+'%';
      $('timbreEdit').title='Formants '+pc('formants')+' · Bass '+pc('bass')+' · Transients '+pc('transients');
    }
    document.body.classList.toggle('harmonic',!!plan.harmony);
    document.body.classList.toggle('handoff',!!plan.transition);
    $('handoffLock').hidden=!plan.transition;
    $('handoffLock').disabled=!(plan.lock?.enabled&&plan.phrase?.enabled&&plan.harmony?.enabled);
    $('handoffLock').setAttribute('aria-pressed',!!engine.carbon.handoff.ready(plan));
    $('keyLock').hidden=$('keyDetails').hidden=!plan.harmony;
    $('keyLock').disabled=!plan.lock?.enabled;
    $('keyLock').setAttribute('aria-pressed',!!(plan.lock?.enabled&&plan.harmony?.enabled));
    if(plan.harmony)$('clock').append($('linkStatus'));
    else $('phaseRail').before($('linkStatus'));
    $('phraseLock').hidden=!plan.phrase;
    $('phraseLock').disabled=!plan.lock?.enabled;
    $('phraseLock').setAttribute('aria-pressed',!!(plan.lock?.enabled&&plan.phrase?.enabled));
    $('phraseBar').hidden=!plan.phrase;
    buildScenes();
    document.body.classList.toggle('phrasing',!!plan.phrase);
    $('beatLock').setAttribute('aria-pressed',!!plan.lock?.enabled);
  }
  $('steps').style.setProperty('--clockInk',colors[plan.master]);
  $('steps').replaceChildren(...Array.from({length:min(16,plan.cycle)},()=>document.createElement('i')));
  const links=plan.routes.slice().sort((a,b)=>a.by-b.by).map(route=>{
    const row=document.createElement('span');
    row.className='route';row.style.setProperty('--from',colors[route.by]);
    const left=document.createElement('b'),right=document.createElement('b');
    left.style.color=colors[route.by];right.style.color=colors[route.target];
    left.textContent=letters[route.by]+' '+route.signal;
    right.textContent=route.kind+' '+letters[route.target];
    row.append(left,document.createElement('i'),right);
    row.route=route;
    return row;
  });
  $('routes').replaceChildren(...links);
  change();
}
function apply(text,draft,live=false,strike){
  const next=engine.compile(text);
  if(!next.ok)throw Error(next.message);
  // Performance edits preserve grids and balance without interrupting
  // an adaptive handoff or retiring already scheduled audio.
  const performanceOnly=hasStage && !strike &&
    JSON.stringify({...plan,projections:undefined,controls:undefined,gestures:undefined})===JSON.stringify({...next,projections:undefined,controls:undefined,gestures:undefined});
  if(performanceOnly){
    source=text;plan=next;
    transport.configure(next,decks.map(d=>d?.grid));
    refresh();
    portControls?.onScore();traceControls?.onScore();
    if(!live)notify(portControls?'Performance patch applied':'Stage applied');
    return;
  }
  const clocks=decks.map((d,i)=>d?.scan.gridFor(draft.decks[i],draft));
  const justStems=plan.stems && next.stems &&
    JSON.stringify({...plan,stems:undefined,counterpoint:undefined,conduct:undefined,projections:undefined,controls:undefined,gestures:undefined})===
    JSON.stringify({...next,stems:undefined,counterpoint:undefined,conduct:undefined,projections:undefined,controls:undefined,gestures:undefined});
  source=text;plan=next;
  clocks.forEach((grid,i)=>{
    if(grid){decks[i].grid=grid;if(!matched)transport.setGrid(i,grid);}
  });
  if(!live && !justStems)manual=-1;
  if(matched)transport.configure(next,clocks,strike);
  else transport.refresh();
  setPlan();
  if(plan.stems)decks.forEach((d,i)=>{
    // A cancelled draft split must not strand an unsplit live recording.
    if(d && !d.split && (!busy[i] || deckJobs.kind(i)==='preview'))prepareStems(i,d);
  });
  if(!live && plan.counterpoint?.enabled)notify((plan.conduct?.enabled?'Rules':'Scenes')+' applied · Following deck '+letters[plan.master]);
  else if(!live && justStems)notify('Stem settings applied');
  else if(!live)notify('Score applied · Auto mix is following deck '+letters[plan.master]);
  if(!live && performanceControls)for(const i of [0,1])performanceControls.checkRegion(i);
}
function liveEdit(text){
  const draft=engine.carbon.check(text);
  if(!draft.ok)return notify(draft.message);
  apply(text,draft,true);
}
if(matched)$('beatLock').onclick=()=>liveEdit(carbonSyntax(source)
  .setLock(!plan.lock?.enabled,plan.decks[1-plan.master].name));
$('timbreLock').onclick=()=>liveEdit(carbonSyntax(source).setTimbre(!plan.timbre.enabled));
$('timbreEdit').onclick=()=>editor.open('timbre');
$('handoffLock').onclick=()=>liveEdit(carbonSyntax(source).setTransition(!plan.transition.enabled));
$('keyLock').onclick=()=>liveEdit(carbonSyntax(source).setHarmony(!plan.harmony?.enabled));
$('phraseLock').onclick=()=>liveEdit(carbonSyntax(source).setPhrase(!plan.phrase?.enabled));
function adjustTimbre(values){
  const syntax=carbonSyntax(source);
  if(!syntax.timbre)return;
  const changes=Object.entries(values).filter(([key,n])=>syntax.timbre[key] && n!==plan.timbre[key])
    .map(([key,n])=>[syntax.timbre[key],String(n)]);
  if(!changes.length)return;
  editStripScore(syntax.replace(changes));
  const pc=k=>round(1000*plan.timbre[k])/10+'%';
  $('timbreEdit').title='Formants '+pc('formants')+' · Bass '+pc('bass')+' · Transients '+pc('transients');
  hardware?.syncPanel();
}
// Run before the editor closes an audition. Teardown must not wake the
// previous transport. Cached pages can be shown again without a reload.
window.addEventListener('pagehide',event=>{
  if(!event.persisted)disposed=true;
  monitor?.stop(false);
  takeControls?.suspend(event.persisted);
  transport.pause();
  if(event.persisted){desk?.audience.close();portControls?.suspend();return;}
  traceControls?.dispose();
  portControls?.dispose();
  desk?.dispose();
  stageControls?.dispose();
  deckJobs.dispose();
  cancelAnimationFrame(renderId);
  clearTimeout(toast);
  layoutObserver.disconnect();
  transport.dispose?.();
  decks.fill(null);
  context.close().catch(()=>{});
});
const editor=installCarbonEditor(engine.carbon,example,()=>{hardware?.flush();return source;},apply,()=>{
  const frame=snapshot();
  return ((transport.runtimePlan??plan).master?frame.b:frame.a).beat<0?0:frame.phase;
},monitor,()=>traceControls?.keep()??true);
if(hasStage)stageControls=installCarbonStage(art);
if(typeof installPort==='function')portControls=installPort();
if(typeof installLongplay==='function')traceControls=installLongplay();
else if(typeof installTrace==='function')traceControls=installTrace();
async function measure(buffer,current){
  const a=buffer.getChannelData(0),b=buffer.numberOfChannels>1?buffer.getChannelData(1):a;
  const n=min(3600,a.length), bars=new Float32Array(n);
  let deadline=performance.now()+8,prepared=0;
  for(let i=0;i<n;i++){
    let peak=0;
    const start=floor(i*a.length/n),stop=floor((i+1)*a.length/n);
    if(buffer.prefetch&&stop>prepared){
      prepared=stop+96000;
      await buffer.prefetch(start,prepared-start);
      if(!current())return;
    }
    const l=a.subarray(start,stop),r=b===a?l:b.subarray(start,stop);
    for(let j=0;j<l.length;j++)peak=max(peak,Math.abs(l[j]),Math.abs(r[j]));
    bars[i]=min(1,Math.pow(peak,.82));
    if(!(i%8) && performance.now()>deadline){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(!current())return;
      deadline=performance.now()+8;
    }
  }
  return bars;
}
// Chromium returns the decoded channel count even with a two-channel
// destination. Feed the same stereo recording to analysis, playback,
// waveforms and exported stems. Keep ordinary mono and stereo untouched.
async function stereoRecording(buffer,current){
  const n=buffer.numberOfChannels;
  if(n<=2)return buffer;
  const h=Math.SQRT1_2;
  // AudioBuffer exposes no speaker labels. Assume the conventional order
  // L R C [LFE] surrounds, except for quad (L R SL SR). As in Web Audio's
  // 5.1 fold, omit the dedicated effects channel. Preserve the full-range
  // bass. For larger discrete layouts sum alternating channels on each side.
  const layout={
    3:[[1,0,h],[0,1,h]],
    4:[[.5,0,.5,0],[0,.5,0,.5]],
    5:[[1,0,h,h,0],[0,1,h,0,h]],
    6:[[1,0,h,0,h,0],[0,1,h,0,0,h]],
    7:[[1,0,h,0,.5,h,0],[0,1,h,0,.5,0,h]],
    8:[[1,0,h,0,.5,0,.5,0],[0,1,h,0,0,.5,0,.5]]
  }[n]??[0,1].map(side=>Array.from({length:n},(_,k)=>Number(k%2===side)));
  const out=new AudioBuffer({length:buffer.length,numberOfChannels:2,sampleRate:buffer.sampleRate});
  const channels=Array.from({length:n},(_,k)=>buffer.getChannelData(k));
  const pair=[out.getChannelData(0),out.getChannelData(1)];
  let peak=1,deadline=performance.now()+12;
  // Apply a single linked trim only if the summed PCM exceeds full scale.
  for(let pass=0;pass<2;pass++){
    for(let start=0;start<buffer.length;start+=32768){
      const end=min(buffer.length,start+32768);
      for(const [side,dst] of pair.entries()){
        if(pass===0){
          for(const [k,gain] of layout[side].entries()){
            if(!gain)continue;
            const src=channels[k];
            for(let j=start;j<end;j++)dst[j]+=src[j]*gain;
          }
          for(let j=start;j<end;j++)peak=max(peak,Math.abs(dst[j]));
        }else for(let j=start;j<end;j++)dst[j]/=peak;
      }
      if(performance.now()>deadline){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(!current())return;
        deadline=performance.now()+12;
      }
    }
    if(peak===1)break;
  }
  return out;
}
// Keep the raw bytes and multichannel decode out of scope during analysis
// and separation. The prior playable recording stays live until commit.
async function decodeRecording(file,i,current){
  if(file&&typeof openCarbonPages==='function'){
    const pages=await openCarbonPages(file);
    if(!current()||pages)return pages;
  }
  const raw=file ? await file.arrayBuffer() : bytes(audioExamples[i]).buffer;
  if(!current())return;
  const decoded=await new OfflineAudioContext(2,1,48000).decodeAudioData(raw);
  if(!current())return;
  return stereoRecording(decoded,current);
}
async function readDeck(i,file,current,draft,savedName){
  const v=views[i];
  const buffer=await decodeRecording(file,i,current);
  if(!buffer || !current())return;
  const scan=await engine.scanDeck(i,buffer,progress=>{
    if(!current())return false;
    put(v.name,'Analysing '+round(progress*100)+'%');
    return true;
  });
  if(!current() || !scan)return;
  const name=savedName??(file?file.name.replace(/\.[^.]+$/,'')||file.name:['Night Current','Last Ride'][i]);
  const bars=await measure(buffer,current);
  if(!bars || !current())return;
  const deck={scan,name,bars,buffer,file:takeControls?file??null:null};
  if((draft??plan).stems){
    deck.split=await splitTrack(i,deck,current);
    if(!deck.split || !current())return;
  }
  if(buffer.prefetch)await buffer.prefetch(0,144000);
  if(deck.split?.warm)await deck.split.warm(0);
  if(!current())return;
  const target=draft??plan;
  deck.grid=scan.gridFor(target.decks[i],target);
  return deck;
}
function load(i,file){
  if(takeControls?.restoring)return;
  const pass=takeControls?.captureToken;
  if(pass){
    if(!transport.canReplaceIdle(i))return notify('Deck '+letters[i]+' is in use · Pause it or finish the handoff and release cue.');
  }else{
    if(takeControls?.read().safety?.locked)return notify('Wait for the recorder or enable Link before recording to change tracks.');
    if(traceControls&&!traceControls.keep())return;
  }
  const v=views[i];
  monitor?.stop();
  put(v.name,'Reading audio…');
  return deckJobs.queue(i,async valid=>{
    const current=()=>valid()&&(!pass||takeControls.captureToken===pass);
    const deck=await readDeck(i,file,current);
    if(!deck || !current())return;
    // The operator may have started playback while the incoming file
    // was analysing. Make the final eligibility check inside the commit.
    if(pass){
      const swap=transport.replaceIdle(i,deck.buffer,deck.grid,deck.split);
      if(!swap){notify('Deck '+letters[i]+' is now in use · Kept the previous track.');return;}
      decks[i]=deck;
      takeControls.replaceDeck(swap.at,i,deck);
      transport.refreshGestures();
      notify('Deck '+letters[i]+' ready · '+letters[swap.leader]+' leads the next handoff');
    }else{
      decks[i]=deck;
      transport.load(i,deck.buffer,deck.grid,deck.split);
    }
    hardware?.resetDeck(i);
    performanceControls?.checkRegion(i);
    return true;
  }).catch(()=>{
    if(!disposed)notify('Deck '+letters[i]+' could not read this track. Try WAV, MP3 or FLAC.');
  }).then(loaded=>{
    // A new score may have enabled stems while a failed replacement
    // prevented apply() from preparing the previous recording.
    if(!loaded && !disposed && !busy[i] && plan.stems && decks[i] && !decks[i].split)
      return prepareStems(i,decks[i]);
    return loaded;
  });
}
function drawStrip(i,st){
  const d=decks[i],v=views[i],canvas=v.canvas;
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const pos=st.time/st.duration*w,n=max(1,round(w/6)),bars=d.bars;
  const ink=plan.decks[i].ink;
  c.clearRect(0,0,w,h);
  c.fillStyle=ink;
  for(let j=0;j<n;j++){
    let p=0;
    const lo=floor(j*bars.length/n),hi=max(lo+1,floor((j+1)*bars.length/n));
    for(let k=lo;k<hi;k++)p=max(p,bars[k]);
    const height=max(4,(h-18)*p);
    c.globalAlpha=j/n*w<pos?1:.61;
    c.fillRect(j*w/n,(h-height)/2,w/n*.53,height);
  }
  c.globalAlpha=1;
  for(const event of d.grid.performance??d.scan.sections){
    const px=event.time/st.duration*w;
    c.fillStyle='#f9edd7';c.beginPath();c.moveTo(px-4,0);c.lineTo(px+4,0);c.lineTo(px,6);c.fill();
  }
  if(performanceControls)paintCues(c,w,h,i,d,st.duration);
  c.fillStyle='#fff3e4';c.fillRect(min(w-3,pos),0,3,h);
  v.seek.value=st.time;
  put(v.elapsed,fmt(st.time>=st.duration?round(st.duration):st.time));
}
// A centrelined ruler shows the score's grid phase, not an acoustic estimate.
function drawPhase(frame,row){
  const canvas=$('phaseRail');
  canvas.hidden=reduced||!row.playA||!row.playB||!decks.every(d=>d?.grid.reliable);
  if(canvas.hidden)return;
  const c=canvas.getContext('2d');
  c.clearRect(0,0,384,48);
  for(const [i,signal] of [frame.a,frame.b].entries()){
    const phase=signal.beat-Math.floor(signal.beat);
    c.fillStyle=plan.decks[i].ink;
    for(let j=-8;j<=12;j++){
      const x=192+(j/4-phase)*112, main=j%4===0;
      if(x<=0||x>=384)continue;
      c.globalAlpha=Math.min(1,x/72,(384-x)/72)*(main?.98:.38);
      c.fillRect(Math.round(x)-(main?2:1),main?4+22*i:10+22*i,main?5:2,main?17:6);
    }
  }
  c.globalAlpha=.8;
  c.fillStyle='#fff2df';
  c.fillRect(191,0,2,48);
}
// Only the visual compositor and its gesture readbacks follow a take.
// Never feed the frozen score back into the live mixer or deck transports.
function takeFrame({plan:score,beat,values,frame,cinema}){
  const pair=decks.map((d,i)=>{
    const at=max(0,min(d.buffer.duration,d.grid.secondsAt(beat)));
    return {...input(i,at,true,1),beat};
  });
  const [a,b]=pair;
  const mixed=engine.carbon.frame({a,b,mix:cinema?.sample.mix??values['mix.position']??-1},score);
  const levels=decks.flatMap(d=>Array.from(d.split?.at(max(0,min(d.buffer.duration,d.grid.secondsAt(beat))))??[0,0,0,0]));
  const stems=score.stems?{levels,...engine.carbon.stemFrame(levels,score,beat,true,undefined,values)}:undefined;
  return {...mixed,a,b,stems,gestures:{beat,values},takePlan:score,takeFrame:frame,cinema};
}
let lastMonitor=0;
function draw(){
  renderId=0;
  if(takeControls?.cinema?.running){
    const now=performance.now();
    const backlog=takeControls.cinema.backlog;
    const interval=backlog>48?175:backlog>20?120:80;
    if(now-lastMonitor<interval){renderId=requestAnimationFrame(draw);return;}
    lastMonitor=now;
  }
  const row=matched&&transport.rowAt();
  const frame=snapshot(row);
  const master=frame.handoff?.leader??transport.runtimePlan?.master??plan.master;
  if(matched){
    drawPhase(frame,row);
    if(!frame.handoff)$('paths').classList.remove('relayChart');
    if(frame.handoff)showHandoff(frame.handoff,row);
    else if(plan.phrase)showMatches(frame,row);
    if(plan.counterpoint)drawScenes(frame,row);
    if(plan.transition){
      for(const [i,v] of views.entries())v.sync.setAttribute('aria-pressed',master===i);
      $('steps').style.setProperty('--clockInk',plan.decks[master].ink);
    }
    const lead=master?frame.b:frame.a;
    const pitch=plan.harmony?'':' · Pitch held';
    const status={locked:lead.bpm.toFixed(1)+' BPM'+pitch,pulse:'Set tempo in score',
      range:'Outside 0.5–2× range',short:'No matching beat',free:'Free'+pitch,
      armed:decks.every(Boolean)?'Ready'+pitch:'Reading tracks…'};
    put($('linkStatus'),status[row.reason]);
    if(plan.harmony)showKeys(frame.harmony,row);
    $('link').dataset.state=row.reason;
  }
  const keys=frame.harmony;
  if(keys?.outputA!==lastKeys?.outputA||keys?.outputB!==lastKeys?.outputB)dirty=true;
  lastKeys=keys;
  if(stageControls){
    const recorded=takeControls?.playback();
    if(recorded){
      const tapeFrame=takeFrame(recorded);
      stageControls.draw(tapeFrame,recorded.plan.master);traceControls?.frame(tapeFrame);
    }else{stageControls.draw(frame,master);traceControls?.frame(frame);}
  }
  else if(dirty||(!reduced&&!$('studio').open&&!$('alignment').open&&!$('tonality').open)){
    const pose=reduced?{...frame,stems:undefined,...(keys?{mix:.5}:{}),merge:0,flash:0,scatter:.1,pull:.5,a:{...frame.a,beat:0,bass:0,energy:0,hit:0,air:0},b:{...frame.b,beat:0,bass:0,energy:0,hit:0,air:0}}:frame;
    art.draw(pose,plan.decks.map(d=>d.ink),plan.stems,stemInk);
  }
  dirty=false;
  if(manual<0||transport.directMix?.(-1)>=0)$('mix').value=round(frame.mix*1000);
  desk?.paint();
  hardware?.balance();
  hardware?.frame(reduced);
  const amount=round(frame.mix*100);
  $('mix').setAttribute('aria-valuetext',(plan.counterpoint?.enabled||frame.handoff?.relay?'Balance ':'Fader ')+amount+'% toward B');
  const steps=$('steps').children;
  const before=(master?frame.b:frame.a).beat<0;
  const label=before ? plan.cycle+(plan.cycle===1?' beat':' beats') : 'Beat '+pad(floor(frame.cycleBeat)+1)+' / '+pad(plan.cycle);
  if(hardware){
    const bpm=master?frame.bpmB:frame.bpmA;
    hardware.clock({lead:letters[master],beat:before?'--':pad(floor(frame.cycleBeat)+1),cycle:pad(plan.cycle),
      bpm:decks[master]?.grid.reliable && bpm>0?bpm.toFixed(1):'---.-',
      reason:decks.every(Boolean)?row.reason:'empty'});
  }
  put($('clockLabel'),'Clock '+letters[master]+'  ·  '+label);
  for(let i=0;i<steps.length;i++)steps[i].classList.toggle('active',i<=(before?0:floor(frame.phase*steps.length)));
  for(const row of $('routes').children){
    const {kind,target}=row.route;
    const amt=kind==='duck'?(target?frame.duckB:frame.duckA):(target?frame.wetB:frame.wetA);
    row.style.setProperty('--amount',min(100,amt*310)+'%');
  }
  for(const [i,v] of views.entries()){
    if(!decks[i])continue;
    const s=i?frame.b:frame.a;
    const measured=matched?decks[i].grid.reliable:decks[i].grid.confidence>0 || plan.decks[i].tempo!=='auto';
    if(matched){
      const native=decks[i].grid.tempoAt(i?row.timeB:row.timeA);
      v.tempo.title=measured?(decks[i].grid.pinned?'Pinned':decks[i].grid.adaptive?'Tracked':'Source')+' · '+native.toFixed(1)+' BPM':'Set a known tempo and origin in Edit score';
      put(v.original,measured && s.playing ? native.toFixed(1)+' → ' : '');
      put(v.speed,(i?row.rateB:row.rateA).toFixed(2)+'×');
    }
    put(v.tempo,measured?Number(s.bpm.toFixed(1))+' BPM':'Free time');
    put(v.section,s.section==='flow'?'':s.section);
    drawStrip(i,transport.state(i));
    if(plan.stems && !v.rack.hidden)drawStemRack(i,frame);
  }
  if((frame.a.playing||frame.b.playing||stageControls?.active||takeControls?.playing)&&!renderId)renderId=requestAnimationFrame(draw);
}
function resize(){
  art.resize();
  for(const v of views){
    v.canvas.width=2*v.canvas.clientWidth;v.canvas.height=2*v.canvas.clientHeight;
  }
  refresh();
}
function playingPair(){
  const h=matched&&transport.rowAt().handoff;
  if(h?.phase==='landed')return transport.state(h.leader).playing;
  return transport.state(0).playing && transport.state(1).playing;
}
function toggle(i=null){
  const pause=i===null ? playingPair() : transport.state(i).playing;
  if(pause)transport.pause(i);
  else transport.play(i).catch(()=>notify('Audio could not start. Check your output device.'));
}
for(let i=0;i<2;i++){
  const root=$('deck'+i),letter=letters[i];
  root.append($('deckMarkup').content.cloneNode(true));
  const v={root,canvas:root.querySelector('canvas')};
  for(const key of ['name','letter','tempo','original','section','load','local','seek','elapsed','duration','play','cue','loop','slower','speed','faster','sync'])
    v[key]=root.querySelector('.'+key);
  buildStemRack(v,i);
  views.push(v);
  put(v.letter,letter);
  for(const [key,label] of Object.entries({seek:'Seek',cue:'Back to start of',loop:'Loop',load:'Load audio on',speed:'Reset speed for',slower:'Slow down',faster:'Speed up',sync:'Sync'}))
    v[key].setAttribute('aria-label',label+' deck '+letter);
  v.local.onchange=e=>{if(e.target.files[0])load(i,e.target.files[0]);e.target.value='';};
  v.load.onclick=()=>v.local.click();
  v.cue.onclick=()=>{transport.seek(i,0);stageControls?.strike('cue');};
  v.play.onclick=()=>toggle(i);
  v.seek.oninput=()=>{transport.seek(i,Number(v.seek.value));stageControls?.strike('jog');};
  v.loop.onclick=()=>{transport.setLoop(i,!transport.state(i).loop);stageControls?.strike('loop');};
  const trim=()=>matched?transport.state(transport.trimDeck(i)).speed:transport.state(i).rate;
  v.slower.onclick=()=>transport.setRate(i,trim()-.01);
  v.faster.onclick=()=>transport.setRate(i,trim()+.01);
  v.speed.onclick=()=>transport.setRate(i,1);
  v.sync.onclick=()=>{
    if(matched){
      if(plan.transition&&snapshot().handoff?.leader===i)return;
      if(plan.transition?.enabled&&plan.master===i){
        transport.restartPair();return;
      }
      if(plan.master!==i)liveEdit(carbonSyntax(source).setMaster(plan.decks[i].name,plan.decks[1-i].name));
      return;
    }
    const reliable=decks.every((d,k)=>d.grid.confidence || plan.decks[k].tempo!=='auto');
    if(!reliable){notify('No reliable pulse. Set the missing tempo in Edit score before syncing.');return;}
    if(!transport.sync(i)){notify('Cannot match this beat within the available speed range.');return;}
    notify('Matched '+letter+' to '+letters[1-i]+' · Speed and pitch changed together');
  };
}
$('edit').onclick=editor.open;
motionSetting.addEventListener('change',e=>{reduced=e.matches;change();});
if($('safeRack')){
  document.title='Mleko · Conductor Live · Perform';
  $('motion').title='Reduce monitor motion only. Set movie motion separately before recording.';
  $('motion').querySelector('span').textContent='Still monitor';
}
$('motion').onclick=()=>{reduced=!reduced;change();};
$('studio').addEventListener('beforetoggle',e=>{
  if(e.newState==='open')takeControls?.stopPreview();
  transport.editReserve?.(e.newState==='open');
});
$('studio').addEventListener('close',()=>{transport.editReserve?.(false);refresh();});
$('ce-code').addEventListener('beforeinput',e=>{
  if(e.inputType==='insertFromPaste' || e.data?.length>512)transport.editReserve?.(true);
});
$('together').onclick=()=>toggle();
function mix(value){
  transport.directTouch?.(value);
  manual=value;
  transport.refresh();change();
}
$('mix').oninput=event=>{
  const value=Number($('mix').value)/1000;
  if(!traceControls?.touch('mix.position',value,'panel',event.timeStamp))mix(value);
  stageControls?.strike('fader');
};
function followsMix(){
  return manual<0&&(transport.directMix?.(-1)??-1)===-1&&!traceControls?.mixOverride;
}
$('auto').onclick=()=>{
  if(followsMix())mix(Number($('mix').value)/1000);
  else if(desk)desk.press('return');
  else mix(-1);
};
let previous=72;
function volume(n){
  transport.volume=n/100;
  $('volume').value=n;
  hardware?.sync();
  $('volume').style.setProperty('--v',n+'%');
  $('mute').title=n?'Mute':'Unmute';
  $('mute').setAttribute('aria-label',$('mute').title);
  icon($('mute'),n?'volume':'mute');
  hardware?.syncPanel();
}
$('volume').oninput=e=>volume(+e.target.value);
$('mute').onclick=()=>{if(transport.volume){previous=+$('volume').value;volume(0);}else volume(previous);};
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.target.closest('dialog')||takeControls?.restoring||$('studio').open||$('alignment').open||$('tonality').open||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,textarea,select')||e.target.closest('.hw'))return;
  if(e.key===' ' && e.target.closest('button'))return;
  const button={' ':$('together'),a:views[0].play,b:views[1].play,m:$('auto'),c:matched&&plan.counterpoint&&$('sceneLock'),t:matched&&plan.timbre&&$('timbreLock'),h:matched&&plan.transition&&$('handoffLock'),k:matched&&plan.harmony&&$('keyLock'),l:matched&&$('beatLock'),p:matched&&plan.phrase&&$('phraseLock')}[e.key.toLowerCase()];
  if(button){e.preventDefault();hardware?.flush();button.click();}
});
let dragDepth=0;
const fileEvent=e=>e.dataTransfer?.types.includes('Files');
const side=e=>Number(e.clientX>=innerWidth/2);
document.addEventListener('dragenter',e=>{
  if(!fileEvent(e))return;
  dragDepth++;if(!$('studio').open)$('drop').hidden=false;
});
document.addEventListener('dragover',e=>{
  if(!fileEvent(e))return;
  e.preventDefault();
  Array.from($('drop').children).forEach((el,i)=>el.classList.toggle('hot',i===side(e)));
});
document.addEventListener('dragleave',e=>{
  if(fileEvent(e)&&--dragDepth<=0){dragDepth=0;$('drop').hidden=true;}
});
document.addEventListener('drop',e=>{
  if(!fileEvent(e))return;
  e.preventDefault();dragDepth=0;$('drop').hidden=true;
  if($('alignment').open)$('alignment').close();
  if($('tonality').open)$('tonality').close();
  const [file,second]=e.dataTransfer.files;
  if(!file||takeControls?.restoring)return;
  if($('portPanel')?.open)$('portPanel').close();
  if(takeControls?.captureToken&&/\.mleko(?:-session)?$/i.test(file.name))
    return notify('Stop the recording before opening a score or session.');
  if(takeControls && /\.mleko-session$/i.test(file.name)){
    if($('studio').open)return put($('ce-message'),'Close the editor before restoring a session.');
    return hardware?.openSessionFile(file);
  }
  if(/\.mleko$/i.test(file.name)){editor.openFile(file);return;}
  if($('studio').open){put($('ce-message'),'Close the editor before dropping audio.');return;}
  if(second&&takeControls?.captureToken)return notify('During a set, drop one track on the idle deck.');
  if(second){load(0,file);load(1,second);}else load(side(e),file);
});
setPlan();
if(typeof installPerform==='function')desk=installPerform();
if(typeof ConductorHardware!=='undefined')hardware=ConductorHardware.install(stageControls?.performanceTransport??transport,{
  take:takeControls,performance:performanceControls,draft:editor.surface,timbre:()=>plan.timbre,edit:adjustTimbre,playing:()=>transport.state(0).playing||transport.state(1).playing
});
resize();
const layoutObserver=new ResizeObserver(resize);
layoutObserver.observe($('stage'));
layoutObserver.observe(views[0].canvas);
await Promise.all([load(0),load(1)]);
