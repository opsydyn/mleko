const $=id=>document.getElementById(id);
const {min,max,abs,floor,round}=Math;
const pad=n=>String(n).padStart(2,'0');
const when=(time,precise=false)=>{
  const ticks=Math.round(time*(precise?100:1));
  const seconds=precise?floor(ticks/100):ticks;
  return floor(seconds/60)+':'+pad(seconds%60)+(precise?'.'+pad(ticks%100):'');
};
const cap=s=>s[0].toUpperCase()+s.slice(1);
const icon=(id,name)=>$(id).querySelector('use').setAttribute('href','#i-'+name);
const art=createRestArt($('field'),$('heart'));
const engine=restEngine;
let source=restDemo, plan=engine.compile(source);
if(!plan.ok)throw Error(plan.message);
const context=new AudioContext();
const player=createRestTransport(context,{
  onHit(gap,kind,time){
    if(kind==='armed' && focusIndex===null)select(gap.index);
    response={gap,kind,time,wall:context.currentTime};
    pulse();
  },
  onEnded(){focusIndex=null;response=null;pulse();}
});
let loading=0,busy=false,grid,map,track,choices=[],gaps=[],index=-1,response;
let reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
let dirty=false,frame=0,toast,mirrored=-1,focusIndex=null;
const gapNow=()=>choices[index];
const settings=()=>plan.rest;
const app=window.mleko=Object.freeze({
  engine,player,get source(){return source;},get gaps(){return gaps;},
  get selected(){return gapNow();},get busy(){return busy;},
});
function notify(text,ms=3300){
  clearTimeout(toast);
  $('notice').textContent=text;
  if(ms)toast=setTimeout(()=>$('notice').textContent='',ms);
}
function syncUi(){
  $('play').disabled=busy||!track;
  $('edit').disabled=busy;
  const gap=gapNow(), has=!!gap, armed=player.armed(gap);
  $('title').textContent=plan.title;
  $('selection').hidden=!has;
  $('memory').hidden=$('answers').hidden=!has;
  $('prev').disabled=$('next').disabled=busy||gaps.length<2;
  $('heart').disabled=$('arm').disabled=busy||!has||!settings().gain;
  $('cue').disabled=busy||!has;
  $('motion').setAttribute('aria-pressed',reduced);
  if(!track)return;
  $('hint').textContent=has && !settings().gain ? 'Raise Gain in Edit score\nto play remembered hits.' : has ? 'Tap the centre to play\nthe missing hit.' :
    'No gaps detected. Try a shorter\ncycle or a lower threshold.';
  if(!has){$('imprints').replaceChildren();return;}
  $('counter').textContent='Gap '+pad(index+1)+' / '+pad(gaps.length);
  $('detail').textContent=cap(gap.band)+'  ·  '+when(gap.time,true);
  $('confidence').textContent=round(gap.confidence*100)+'% confidence';
  $('confidence').title='Pattern consistency in the mix. Band labels are estimates.';
  $('heart').dataset.filled=armed;
  $('heart').title='Play '+cap(gap.band)+' from '+when(gap.sourceTime,true)+' now (F)';
  $('arm').setAttribute('aria-pressed',armed);
  $('arm').lastElementChild.textContent=armed?'Filled':'Fill gap';
  icon('arm',armed?'yes':'add');
  $('armCount').textContent=!settings().gain?'Answers muted in score':
    !player.count?'Fill to replay the hit on time.':player.count+(player.count===1?' fill':' fills')+' armed';
  $('clear').hidden=!player.count;
  $('historyLabel').textContent='Choose a hit · '+settings().cycle+(settings().cycle===1?' beat':' beats')+' apart';
  $('historyLabel').title='Choose a previous hit to use as your answer.';
  const list=$('imprints');
  list.classList.toggle('long',gap.history.length>5);
  list.replaceChildren();
  for(const [j,time] of gap.historyTimes.entries()){
    const button=document.createElement('button');
    const thumb=document.createElement('canvas');
    thumb.width=92;thumb.height=54;
    button.title='Use hit '+(j+1)+' from '+when(time,true);
    button.setAttribute('aria-label',button.title);
    button.disabled=busy||gap.history[j]<.3||!settings().gain;
    const chosen=gap.sourceTime===time;
    button.classList.toggle('selected',chosen);
    button.setAttribute('aria-pressed',chosen);
    button.onclick=()=>chooseHit(j);
    thumb.setAttribute('aria-hidden','true');
    button.append(thumb);list.append(button);
    renderGrain(thumb,time,chosen?'#8aede4':'#a0b2c6',.4+.6*gap.history[j]);
  }
  const empty=document.createElement('span');
  empty.className='miss'+(armed?' filled':'');
  empty.title=armed?'Fill scheduled':'Expected hit is missing';
  list.append(empty);
  renderGrain($('grain'),gap.sourceTime,armed?'#8df1dd':'#ffad83',1);
}
function select(i){
  if(!gaps.length)i=-1;
  else i=(i+choices.length)%choices.length;
  if(index===i)return;
  index=i;
  syncUi();markers();pulse();
}
// During a requested lead-in, keep the chosen gap under the controls even
// if another gap occurs before it. Free play and scrubbing follow the clock.
function seek(second,focus=null){
  if(!track||busy)return;
  response=null;
  focusIndex=focus;
  player.seek(second);
  pulse();
}
function jump(i){
  if(busy||!choices.length)return;
  if(player.previewing)player.pause();
  select(i);
  const g=gapNow();
  seek(player.playing ? lead(g) : g.time, player.playing?index:null);
}
function lead(g){return max(0,grid.secondsAt(g.beat-max(2,settings().over+.5)));}
async function cue(){
  if(busy||!gapNow())return;
  const g=gapNow();
  response=null;
  focusIndex=index;
  const tail=max(1.25,settings().release,settings().length+.25);
  await player.preview(g,lead(g),grid.secondsAt(g.beat+tail));
  pulse();
}
function chooseHit(j){
  const old=gapNow(), time=old.historyTimes[j];
  const next=Object.freeze({...old,sourceTime:time,sourceBeat:grid.beatAt(time),
    sourceGridBeat:old.gridBeat-(old.history.length-j)*settings().cycle});
  const active=player.armed(old);
  if(active)player.arm(old,false);
  choices[index]=next;
  if(active)player.arm(next,true);
  syncUi();
  $('imprints').children[j]?.focus({preventScroll:true});
  player.audition(next).catch(()=>notify('Audio is unavailable.'));
  notify('Using the hit at '+when(time,true),1650);
  pulse();
}
function toggleArm(){
  const g=gapNow();if(!g||busy||!settings().gain)return;
  const arm=!player.armed(g);
  if(player.arm(g,arm)!==arm){notify('Clear a fill first. Up to '+player.maxArmed+' can play.');return;}
  if(!arm && response?.gap===g)response=null;
  if(arm && player.time>=g.time-.03)notify('Filled at '+when(g.time,true)+'. Choose Hear lead-in to replay it.');
  syncUi();markers();pulse();
}
function resetArms(){
  response=null;player.clear();syncUi();markers();pulse();
}
function makeChoices(){
  focusIndex=null;
  choices=gaps.map((g,i)=>Object.freeze({...g,index:i}));
  index=gaps.length?0:-1;
}
function applyScore(text,draft){
  if(busy)throw Error('Wait for the recording to finish loading.');
  const next=engine.rests(draft);
  const same=next===gaps;
  const live=engine.compile(text);
  if(!live.ok)throw Error(live.message);
  source=text;plan=live;
  grid=engine.styleTimeline();
  const armed=choices.filter(g=>player.armed(g));
  player.configure(grid,settings());
  response=null;
  gaps=next;
  if(!same){if(player.previewing)player.pause();makeChoices();}
  else if(settings().gain)for(const g of armed)player.arm(g);
  syncUi();markers();pulse();
  notify('Score applied · '+gaps.length+(gaps.length===1?' gap':' gaps')+(armed.length && !player.count?' · Fills cleared':''));
}
const editor=installRestEditor($,engine,restDemo,()=>source,applyScore);
async function analyse(file){
  const version=++loading;
  busy=true;
  player.pause();response=null;
  syncUi();pulse();
  notify(file?'Reading '+file.name:'Listening to Night Current…',0);
  try{
    const bytesIn=file?await file.arrayBuffer():bytes("__REST_DEMO__").buffer;
    if(version!==loading)return;
    const buffer=await new OfflineAudioContext(2,1,48000).decodeAudioData(bytesIn);
    if(version!==loading)return;
    notify('Learning the rhythm…',0);
    const scan=await engine.scan(buffer,progress=>{
      if(version!==loading)return false;
      $('notice').textContent='Learning the rhythm · '+Math.round(progress*100)+'%';
      return true;
    });
    if(version!==loading||!scan)return;
    engine.setStructure(scan);
    const clock=engine.styleTimeline();
    const result=engine.rests();
    player.load(buffer,clock,settings());
    grid=clock;map=scan;track=buffer;gaps=result;
    makeChoices();
    const name=file?.name.replace(/\.[^.]+$/,'')||'Night Current';
    $('trackName').textContent=name;$('trackName').title=name;
    $('duration').textContent=when(track.duration);
    $('position').max=track.duration;
    peaks=readPeaks(track);
    markers();notify('');
  }catch(e){
    if(version!==loading)return;
    if(map)engine.setStructure(map);
    notify('Could not read this recording. Try a WAV, MP3 or FLAC file.',5000);
  }finally{
    if(version===loading){busy=false;syncUi();pulse();}
  }
}
// Peak measurements are read once. The playhead, gap markers and magnified
// earlier hits use the same seconds as the Web Audio schedule.
let peaks;
function readPeaks(buffer){
  const L=buffer.getChannelData(0),R=buffer.numberOfChannels>1?buffer.getChannelData(1):L;
  const n=min(buffer.length,5200), dst=new Float32Array(n);
  for(let k=0;k<n;k++){
    const end=floor((k+1)*buffer.length/n);
    let power=0;
    for(let j=floor(k*buffer.length/n);j<end;j++)power=max(power,abs(L[j]),abs(R[j]));
    dst[k]=power;
  }
  return dst;
}
function renderGrain(canvas,start,ink,strength){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height, n=canvas.id==='grain'?26:15;
  c.clearRect(0,0,w,h);c.fillStyle=ink;
  const wave=track.getChannelData(0), right=track.numberOfChannels>1?track.getChannelData(1):wave;
  const first=max(0,floor(start*track.sampleRate));
  const stop=min(wave.length,floor(grid.secondsAt(grid.beatAt(start)+settings().length)*track.sampleRate));
  const bars=[];
  for(let i=0;i<n;i++){
    let m=0;
    for(let j=first+floor(i*(stop-first)/n); j<first+floor((i+1)*(stop-first)/n);j+=3)m=max(m,abs(wave[j]),abs(right[j]));
    bars.push(m);
  }
  const peak=max(...bars,.001);
  bars.forEach((v,i)=>{
    const height=max(3,h*strength*.93*v/peak);
    c.fillRect(i*w/n,(h-height)*.5,w/n*.54,height);
  });
}
function markers(){
  const marks=$('marks');marks.replaceChildren();
  if(!track || !choices.length)return;
  const width=$('rail').clientWidth;
  marks.style.setProperty('--rail',$('rail').clientHeight+'px');
  const picked=gapNow();
  let last=-20;
  for(const g of choices){
    const x=g.time/player.duration*width;
    if(g!==picked && (x-last<13 || abs(x-picked.time/player.duration*width)<13))continue;
    last=x;
    const marker=document.createElement('button');
    marker.className='marker'+(g===picked?' sel':'')+(player.armed(g)?' armed':'');
    marker.title='Gap '+(g.index+1)+' · '+cap(g.band)+' at '+when(g.time,true);
    marker.setAttribute('aria-label',marker.title);
    marker.setAttribute('aria-pressed',g===picked);
    marker.style.left=(g.time/player.duration*100)+'%';
    marker.onclick=()=>{jump(g.index);marks.querySelector('.sel')?.focus({preventScroll:true});};
    marks.append(marker);
  }
}
function paintStrip(time){
  const canvas=$('signal'),ctx=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);
  const n=max(1,round(canvas.clientWidth/3.3)),x=time/player.duration*w;
  for(let i=0;i<n;i++){
    const a=floor(i*peaks.length/n),b=max(a+1,floor((i+1)*peaks.length/n));
    let v=0;
    for(let j=a;j<b;j++)v=max(v,peaks[j]);
    const level=max(3,(h-29)*min(1,Math.pow(v,.78)));
    ctx.fillStyle=i/n*w<x?'#ff946f':'#b4b1af';
    ctx.fillRect(i*w/n,h/2+9-level/2,w/n*.53,level);
  }
  ctx.fillStyle='#fff1da';ctx.fillRect(min(w-3,x),12,3,h-12);
}

// Use an absolute playhead for the score, even if a paint is missed. The
// only free-running visual clock is a live tap while playback is paused.
function currentGap(beat){
  let left=0,right=gaps.length;
  while(left<right){
    const i=(left+right)>>1;
    if(gaps[i].beat<=beat)left=i+1;
    else right=i;
  }
  const previous=choices[left-1],next=choices[left];
  if(!previous)return next;
  if(!next)return previous;
  const hold=settings().hold, over=settings().over;
  return beat<previous.beat+min(hold+.3,(next.beat-previous.beat)*.55) &&
    beat<next.beat-min(.1,over/2) ? previous:next;
}
let staticView=false;
function pulse(){
  dirty=true;
  if(!frame)frame=requestAnimationFrame(render);
}
function render(){
  frame=0;
  if(!track)return;
  const t=player.time,play=player.playing, beat=grid.beatAt(t);
  const force=dirty;
  dirty=false;
  if(mirrored!==play){
    mirrored=play;
    icon('play',play?'pause':'play');
    $('play').setAttribute('aria-label',(play?'Pause':'Play')+' recording');
    $('play').title=(play?'Pause':'Play')+' recording (Space)';
  }
  if(play && index!==-1){
    if(!player.previewing && focusIndex!==null && beat>=choices[focusIndex].beat)focusIndex=null;
    const active=focusIndex===null ? currentGap(beat) : choices[focusIndex];
    if(active && active.index!==index)select(active.index);
  }
  const picked=gapNow();
  let age=-1;
  if(response){
    age=response.kind==='armed'&&play?beat-response.gap.beat:
      (context.currentTime-response.wall)*grid.tempoAt(response.time)/60;
    if(age>=settings().release){age=-1;response=null;}
  }
  if(force || play || response || !staticView){
    const dt=picked?beat-picked.beat:100;
    const pose=engine.restPose(dt,age);
    const level=engine.restLevel(t);
    const x={...pose,...level,beat:beat,band:picked?.band,
      armed:player.armed(picked),hit:age>=0,phase:max(0,age/settings().release)};
    if(reduced)Object.assign(x,{beat:0,body:0,low:0,air:0,anticipation:0,gap:0,ripple:0,hit:false,phase:0});
    if(force||!staticView){
      art.draw(x);
      $('field').dataset.pose=JSON.stringify(x);
    }
    staticView=reduced;
    $('position').value=t;
    $('position').setAttribute('aria-valuetext',when(t,true));
    $('elapsed').textContent=when(player.ended?t:floor(t));
    $('tempo').textContent=(grid.confidence||plan.grid?.tempo?+grid.tempoAt(t).toFixed(1)+' BPM':'Free time')+
      '  ·  '+gaps.length+(gaps.length===1?' gap':' gaps');
    paintStrip(t);
  }
  if((play||response)&&!frame)frame=requestAnimationFrame(render);
}
function resize(){
  art.resize();
  const signal=$('signal');
  signal.width=signal.clientWidth*2;signal.height=signal.clientHeight*2;
  markers();pulse();
}
new ResizeObserver(resize).observe($('stage'));
new ResizeObserver(resize).observe($('rail'));
function volume(value){
  player.volume=value/100;$('volume').value=value;
  $('volume').style.setProperty('--vol',value+'%');
  icon('mute',value?'volume':'mute');
  $('mute').setAttribute('aria-label',(value?'Mute':'Unmute')+' recording and fills');
}
let lastVolume=65;
$('volume').oninput=e=>volume(Number(e.target.value));
$('mute').onclick=()=>{
  if(player.volume){lastVolume=+ $('volume').value;volume(0);}
  else volume(lastVolume);
};
$('position').oninput=e=>{
  const t=Number(e.target.value);
  seek(t);if(gaps.length)select(currentGap(grid.beatAt(t)).index);
};
$('motion').onclick=()=>{reduced=!reduced;syncUi();pulse();};
$('clear').onclick=resetArms;
$('play').onclick=async ()=>{
  if(!track||busy)return;
  response=null;
  if(player.playing){player.pause();focusIndex=null;}
  else try{await player.play();}catch{notify('Playback unavailable. Check your audio output.');}
  pulse();
};
$('arm').onclick=toggleArm;
$('cue').onclick=()=>cue().catch(()=>notify('Could not play the lead-in.'));
$('prev').onclick=()=>jump(index-1);
$('next').onclick=()=>jump(index+1);
$('heart').onclick=()=>player.tap(gapNow()).catch(()=>notify('Could not play the sample.'));
$('open').onclick=()=>$('audioFile').click();
$('audioFile').onchange=e=>{if(e.target.files[0])analyse(e.target.files[0]);e.target.value='';};
let dragDepth=0;
const dragging=e=>e.dataTransfer?.types.includes('Files');
document.addEventListener('dragenter',e=>{
  if(!dragging(e))return;
  dragDepth++;
  if(!$('studio').open)$('drop').hidden=false;
});
document.addEventListener('dragleave',e=>{
  if(dragging(e) && --dragDepth<=0){dragDepth=0;$('drop').hidden=true;}
});
document.addEventListener('dragover',e=>{if(dragging(e))e.preventDefault();});
document.addEventListener('drop',e=>{
  if(!dragging(e))return;
  dragDepth=0;$('drop').hidden=true;e.preventDefault();
  const file=e.dataTransfer.files[0];
  if(!file)return;
  if(/\.mleko$/i.test(file.name)){editor.openFile(file);return;}
  if($('studio').open){$('message').textContent='Close the editor before opening audio.';return;}
  analyse(file);
});
document.addEventListener('keydown',e=>{
  if($('studio').open||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.matches('input,textarea,select'))return;
  const key=e.key.toLowerCase();
  if(key===' '&&e.target.closest('button'))return;
  const id={' ':'play','f':'heart','a':'arm','c':'cue','[':'prev',']':'next'}[key];
  if(id){e.preventDefault();$(id).click();}
});
resize();
await analyse();
