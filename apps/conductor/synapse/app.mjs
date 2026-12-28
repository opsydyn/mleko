import {consolePanel} from './console.mjs';
import {lanes} from './flow.mjs';
import {transport} from '../hardware/synapse.ts';
import {Timeline,readTrace,format,inks,kinds,upper,makeSynapse,bytes} from './model.mjs';
import {stage} from './stage.mjs';
const $=id=>document.getElementById(id);
const labels=['Spawn','Think','Tool','Result','Context','Error','Done','Wait','Handoff'];
const str=(id,t)=>{$(id).textContent=t};
let timeout;
function say(msg){str('toast',msg);$('toast').hidden=false;clearTimeout(timeout);timeout=setTimeout(()=>$('toast').hidden=true,4200)}
function save(data,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function boot(){
  const engine=await makeSynapse(Uint8Array.from(atob(WASM),c=>c.charCodeAt(0)));
  let source=SCORE,plan=engine.compile(source),timeline=readTrace(DEMO),clock=10600,playing=true,focus='',mode='Demo trace';
  let last=performance.now(),cursor=-1,motion=.6,live=null,follow=false,needsDraw=true,lastPaint=-1;
  let still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderLanes=lanes($('lanes'),id=>select(id===focus?'':id));
  let panel=null,command=false,previous;
  const draw=stage($('space'),engine,agent=>command?panel.pick(agent):select(agent===focus?'':agent));
  $('command').onclick=()=>{
    if(live||$('connect').disabled)return say('Disconnect live input first to analyse the captured trace.');
    if(!command){
      previous={title:$('name').textContent,label:$('mode').textContent,playing};
      if(panel?.source!==timeline)panel=consolePanel(timeline,engine,previous.title,save,say);
      panel.resume();pause(true);
      str('mode','LOCAL WORKERS');str('name','Synapse Command');
    }else{
      str('mode',previous.label);str('name',previous.title);pause(!previous.playing);
    }
    command=!command;
    document.body.classList.toggle('command',command);
    $('command').setAttribute('aria-pressed',String(command));
    str('command',command?'Back to trace':'Command');
    $('toast').hidden=true;
    $('commandBar').hidden=!command;
    $('console').hidden=!command;
    document.querySelector('main > aside').hidden=command;
    needsDraw=true;
  };
  const duration=()=>{
    let end=timeline.end+3000;
    for(const node of timeline.agents.values()){
      const row=node.history.at(-1);
      end=Math.max(end,row.at+plan[row.type].ms);
    }
    return end;
  };
  let audio,bus,enabled=false;
  // Short, rate-limited status pips. No prompts, text or speech are processed.
  function cue(row){
    const {hz,level}=plan[row.type];
    if(!enabled||!hz||!level)return;
    const t=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
    osc.frequency.value=hz;
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.055*level,t+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.14);
    osc.connect(gain);gain.connect(bus);osc.start(t);osc.stop(t+.15);
  }
  $('audio').onclick=async()=>{
    try{
      if(!audio){audio=new AudioContext();bus=audio.createGain();bus.connect(audio.destination)}
      if(!enabled)await audio.resume();
      enabled=!enabled;bus.gain.value=enabled?1:0;
      $('audio').setAttribute('aria-pressed',String(enabled));$('audio').lastElementChild.textContent=enabled?'Sound on':'Sound off';
    }catch{say('Audio output unavailable')}
  };
  function motionState(on){
    still=on;$('still').setAttribute('aria-pressed',String(still));str('still',still?'Still on':'Still');needsDraw=true;
  }
  motionState(still);
  $('still').onclick=()=>motionState(!still);
  $('full').onclick=()=>{
    document.body.classList.toggle('expanded');
    $('full').setAttribute('aria-label',document.body.classList.contains('expanded')?'Exit expanded view':'Expand visualiser');
    needsDraw=true;
  };
  function select(agent=''){focus=agent;cursor=-1;needsDraw=true}
  function pause(on){
    playing=!on;needsDraw=true;sync(playing);last=performance.now();
    if(live)follow=playing;
  }
  function seek(t){clock=Math.max(0,Math.min(duration(),t));last=performance.now();needsDraw=true;cursor=-1}
  function toggle(){
    if(!playing&&live)seek(timeline.end);
    else if(!playing&&clock>=duration())seek(0);
    pause(playing);
  }
  const sync=transport(toggle,()=>{pause(true);seek(0)},()=>{
    pause(true);seek(timeline.rows[upper(timeline.rows,clock)]?.at??duration())
  },v=>{motion=v;needsDraw=true});
  $('seek').oninput=e=>{pause(true);seek(+e.target.value)};
  $('pick').onchange=e=>select(e.target.value);
  document.addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]'))return;
    if(command){if(e.key==='Escape')panel.cancel();return}
    if(e.key==='Escape'&&document.body.classList.contains('expanded'))return $('full').click();
    if(e.target.closest('input,button,select,textarea'))return;
    if(e.code==='Space'){e.preventDefault();toggle()}
    if(e.key.toLowerCase()==='f')$('full').click();
  });
  function disconnect(){
    live?.close();live=null;follow=false;
    $('connect').lastElementChild.textContent='Live input';$('speed').disabled=false;
  }
  function load(log,title,label,start=0){
    panel=null;disconnect();timeline=log;mode=label;select();seek(start);pause(false);
    str('name',title);str('mode',label.toUpperCase());redraw();
  }
  $('save').onclick=()=>timeline.rows.length?save(timeline.serialize(),'Synapse.jsonl'):say('Waiting for events');
  $('open').onclick=()=>$('file').click();
  async function file(f){
    if(!f)return;
    if(command)return say('Return to the trace before loading a file.');
    try{
      if(f.size>bytes)throw Error('File exceeds 8 MiB');
      const text=await f.text();
      if(command)return;
      if(/\.mleko$/i.test(f.name)){openEditor(text);return}
      load(readTrace(text),f.name.replace(/\.(ndjson|jsonl)$/i,''),'Recorded trace');
    }catch(e){say(e.message)}
  }
  $('file').onchange=e=>{file(e.target.files[0]);e.target.value=''};
  document.ondragover=e=>e.preventDefault();
  document.ondrop=e=>{e.preventDefault();if(!document.querySelector('dialog[open]'))file(e.dataTransfer.files[0])};
  function openEditor(value){$('code').value=value;str('issue','');$('editor').showModal()}
  $('edit').onclick=()=>openEditor(source);
  $('apply').onclick=()=>{
    try{
      const text=$('code').value,checked=engine.compile(text);
      plan=checked;source=text;redraw();cursor=-1;needsDraw=true;
      $('editor').close();say('Score applied');
    }catch(e){str('issue',e.message)}
  };
  $('exportScore').onclick=()=>save($('code').value,'Synapse.mleko');
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  $('demo').onclick=()=>{$('input').close();load(readTrace(DEMO),'Release rehearsal','Demo trace',10600)};
  const local=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
  $('connect').onclick=()=>{
    if(live){disconnect();pause(true);str('mode','CAPTURED TRACE');say('Disconnected · Save or replay this trace');return}
    str('info',local?'Connect to /events on this local server. A new stream replaces the current trace once connected.':'Open the local address printed by the bridge to connect. You can also drop a JSONL file here.');
    $('listen').disabled=!local;$('input').showModal();
  };
  $('listen').onclick=()=>{
    $('input').close();
    const channel=new EventSource('/events');
    $('connect').disabled=true;
    const timer=setTimeout(()=>failed('Connection timed out'),6000);
    function failed(reason){
      clearTimeout(timer);channel.close();$('connect').disabled=false;
      if(channel===live){disconnect();pause(true);str('mode','CAPTURED TRACE')}
      say(reason);
    }
    channel.onerror=()=>failed('Stream unavailable · Start the local bridge');
    channel.onopen=()=>{
      clearTimeout(timer);$('connect').disabled=false;
      load(new Timeline(),'Live session','Live input');live=channel;follow=true;
      $('connect').lastElementChild.textContent='Disconnect';$('speed').disabled=true;
    };
    channel.onmessage=e=>{
      try{
        const row=timeline.add(JSON.parse(e.data));
        if(follow){clock=row.at;last=performance.now()}
        needsDraw=true;
      }catch(err){failed(err.message)}
    };
  };
  function redraw(){
    $('legend').replaceChildren(...kinds.map((k,i)=>{
      const s=document.createElement('span'),lamp=document.createElement('i');
      lamp.style.color=plan[k].color;s.append(lamp,labels[i]);return s;
    }));
    needsDraw=true;
  }
  function activity(nodes,count,{running,blocked,bottleneck}){

    const picked=nodes.find(n=>n.agent===focus);
    if(!picked)focus='';
    renderLanes(timeline,nodes,plan,focus,clock);
    const blocker=$('blocker');
    blocker.hidden=!bottleneck;
    if(bottleneck){
      const id=picked?.waiting??bottleneck.agent;
      blocker.textContent=picked?.waiting?'Waiting on '+id+' · inspect →':'Bottleneck · '+id+' holds '+bottleneck.impact+' →';
      blocker.onclick=()=>select(id);
    }
    const data=picked?[[picked.count,'Events'],[picked.measured?Math.round(picked.load*100)+'%':'—','Context'],[nodes.filter(n=>n.parent===focus).length,'Children']]:
      [[nodes.length,'Agents'],[running,'Active'],[blocked,'Waiting']];
    $('metrics').replaceChildren(...data.map(([n,s])=>{
      const d=document.createElement('div'),b=document.createElement('b'),m=document.createElement('small');
      b.textContent=n;m.textContent=s;d.className='metric';d.append(b,m);return d;
    }));
    $('pick').replaceChildren(new Option('All agents',''),...nodes.map(n=>new Option(n.agent,n.agent)));
    $('pick').value=focus;
    const entries=[];
    for(let i=count-1;i>=0&&entries.length<80;i--){
      const r=timeline.rows[i];if(focus&&r.agent!==focus)continue;
      const button=document.createElement('button'),b=document.createElement('b'),detail=document.createElement('small'),time=document.createElement('time'),type=document.createElement('em');
      button.className='event';button.style.setProperty('--tone',plan[r.type].color);
      b.textContent=r.agent;type.textContent=labels[kinds.indexOf(r.type)];b.append(type);
      detail.textContent=(r.target?'→ '+r.target+' · ':'')+(r.summary||labels[kinds.indexOf(r.type)]);time.textContent=format(r.at);
      button.append(document.createElement('i'),b,time,detail);
      button.title='Seek to '+r.at+' ms · '+r.summary;
      button.onclick=()=>{pause(true);seek(r.at);select(r.agent)};
      entries.push(button);
    }
    $('feed').replaceChildren(...entries);
    if(!count)str('feed','Waiting for events…');
  }
  let bins=[],lastCount=-1,lastWidth=0;
  function timelinePaint(){
    const canvas=$('wave'),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const d=2,c=canvas.getContext('2d');
    if(w!==lastWidth||needsDraw||lastCount!==timeline.rows.length){
      lastWidth=w;lastCount=timeline.rows.length;
      canvas.width=w*d;canvas.height=h*d;c.setTransform(d,0,0,d,0,0);
      bins=Array.from({length:Math.ceil(w/4)},()=>null);
      const span=duration();
      for(const row of timeline.rows){
        const i=Math.floor(row.at/span*(bins.length-1));
        const bin=bins[i]??={n:0};bin.n++;bin.color=plan[row.type].color;bin.load=row.load??.45;
      }
    }
    const x=clock/duration()*w;
    c.clearRect(0,0,w,h);
    bins.forEach((v,i)=>{
      const height=v?Math.min(h-6,13+v.load*19+v.n*2):4;
      c.globalAlpha=i*4<=x?1:.48;c.fillStyle=v?.color??'#60748c';c.fillRect(i*4,(h-height)/2,2.5,height);
    });
    c.globalAlpha=1;c.fillStyle='#ff75a1';c.fillRect(Math.min(w-2,x),0,2,h);
    $('seek').max=duration();$('seek').value=clock;
    str('now',format(clock));str('end',format(duration()));
    str('position',live?(follow?'LIVE':'BUFFERING'):(playing?'PLAYING':'PAUSED')+' · '+cursor+' / '+timeline.rows.length);
  }
  function tick(now){
    const delta=Math.max(0,now-last);last=now;
    if(command){
      if(needsDraw){panel.invalidate();needsDraw=false;lastPaint=-1}
      if(lastPaint<0||now-lastPaint>=30){
        try{panel.frame(now,draw,plan,.4+motion,still,cue)}
        catch(e){$('command').click();say(e.message)}
        lastPaint=now;
      }
      requestAnimationFrame(tick);return;
    }
    if(playing){
      clock+=delta*(live?1:parseFloat($('speed').value));
      if(clock>=duration()){
        if(mode==='Demo trace'&&!live){clock%=duration();select()}
        else{clock=duration();if(!live)pause(true)}
      }
    }
    const n=upper(timeline.rows,clock),changed=n!==cursor;
    if(changed&&playing&&cursor>=0&&n>cursor)cue(timeline.rows[n-1]);
    if(changed||needsDraw||(playing&&now-lastPaint>=(still?100:30))){
      const nodes=timeline.snapshot(clock);
      const flow=engine.analyse(nodes);
      if(changed||needsDraw){cursor=n;activity(nodes,n,flow)}
      if(!still||changed||needsDraw)draw(nodes,plan,clock,.4+motion,focus,still);
      timelinePaint();needsDraw=false;lastPaint=now;
    }
    requestAnimationFrame(tick);
  }
  new ResizeObserver(()=>needsDraw=true).observe($('view'));
  redraw();
  if(location.hash==='#command')$('command').click();
  requestAnimationFrame(tick);
}
boot().catch(e=>{say(e.message);console.error(e)});
