// Rebuild only the touched values. The other two lanes inherit the exact
// smoothstep value of the original curve at each new beat.
export function recordCarbonLane(text,plan,lane,samples,parse=carbonSyntax){
  const names=['mix','pull','scatter'];
  if(!names.includes(lane))throw Error('Unknown lane.');
  const points=new Map(samples);
  const list=[...points.keys()].sort((a,b)=>b-a);
  const keys=plan.keys;
  const extra=list.filter(t=>!keys.some(k=>k.beat===t)).length;
  if(keys.length+extra>64)throw Error('Take exceeds 64 points. Use a coarser grid or a shorter take.');
  for(const t of list){
    const n=points.get(t);
    if(!(Number.isFinite(t)&&t>=0&&t<plan.cycle&&Number.isFinite(n)&&n>=0&&n<=1))
      throw Error('Invalid automation sample.');
    const value=+n.toFixed(4);
    const i=keys.findLastIndex(k=>k.beat<=t);
    const a=keys[i],b=keys[i+1]??{...keys[0],beat:plan.cycle};
    const syntax=parse(text);
    if(a.beat===t){
      text=syntax.replace([[syntax.keys[i][lane],String(value)]]);
    }else{
      const x=(t-a.beat)/(b.beat-a.beat),s=x*x*(3-2*x);
      const point={beat:t};
      for(const k of names)point[k]=k===lane?value:+(a[k]+(b[k]-a[k])*s).toFixed(6);
      text=syntax.insert(i,point);
    }
  }
  return text;
}

// A held scene and the four listening overrides are disposable projections.
// Never write them to the author's text, history, export or live plan.
export function monitorScore({syntax,draft,text},scene,pins,core,parse=carbonSyntax){
  if(!draft?.ok)throw Error('Fix the score before auditioning.');
  if(scene!==null){
    const source=draft.counterpoint?.scenes[scene];
    if(!source)throw Error('Choose a scene to audition.');
    let code=syntax.setCounterpoint(true);
    let tree=parse(code);
    if(tree.conduct)tree=parse(tree.setConduct({enabled:false}));
    const edits=[];
    for(const row of tree.scenes){
      edits.push([row.fade,'0']);
      tree.roles.forEach((name,i)=>edits.push([row[name],tree.choices[source.sources[i]]]));
    }
    text=tree.replace(edits);
  }else if(pins.some(p=>p>=0)&&draft.counterpoint?.enabled&&draft.conduct?.enabled){
    const edits=[];
    for(const row of syntax.arrangements)syntax.roles.forEach((role,j)=>{
      if(pins[j]>=0)edits.push([row[role],syntax.choices[pins[j]]]);
    });
    text=syntax.replace(edits);
  }else return draft;
  const plan=core.check(text);
  if(!plan.ok)throw Error(plan.message);
  return plan;
}

export function installRehearsal({read,monitor,core,warn,record,commit,follow,reveal}){
  const el=id=>document.getElementById('ce-'+id);
  const studio=document.getElementById('studio');
  const ice='#7adffc',mint='#8ce8d2',pink='#ff89a9',amber='#ffd382';
  const make=(root,tag,css,text)=>{
    const item=document.createElement(tag);
    item.className=css;
    if(text!==undefined)item.textContent=text;
    root.append(item);
    return item;
  };
  const row=(root,css)=>make(root,'div',css);
  const print=(item,v)=>{if(item.textContent!==v)item.textContent=v;};
  const face=(parent,id,label,legend,color,action)=>{
    const host=row(parent,'hw panelPart rehearsalKey');
    host.dataset.rehearsal=id;
    host.strike=action;
    let last;
    const update=(on=false,disabled=false,caption=legend,name=label,value)=>{
      const key=JSON.stringify([on,disabled,caption,name,value]);
      if(last===key)return;
      last=key;
      host.face={label:name,legend:caption,color,on,disabled,value};
      host.dispatchEvent(new Event('mleko:face'));
    };
    update();
    return update;
  };
  const desk=row(studio.querySelector('.ce-footer'),'monitorDesk');
  el('reset').before(desk);
  const audition=face(desk,'audition','Audition draft','AUDITION',mint,()=>playing?stop():toggle(null));
  const message=make(desk,'span','monitorReadout','Draft only');
  const meter=make(desk,'canvas','monitorScope');
  meter.width=224;meter.height=54;
  meter.setAttribute('aria-hidden','true');
  const header=studio.querySelector('.ce-source-title');
  const stageButton=make(header,'button','stageSwitch','Stage');
  stageButton.type='button';stageButton.hidden=true;
  const stage=make(header.parentElement,'canvas','monitorStage');
  stage.id='ce-monitor-art';stage.hidden=true;
  stage.setAttribute('aria-label','Visual response to the auditioned draft');
  header.after(stage);
  let visual,stageSize='',stageEnabled=true,frozen;
  function showStage(){
    stageButton.hidden=!playing;
    stageButton.setAttribute('aria-pressed',String(stageEnabled));
    stageButton.setAttribute('aria-controls',stage.id);
    stage.hidden=!playing||!stageEnabled;
    if(!stage.hidden)reveal();
    frozen=undefined;
  }
  stageButton.onclick=()=>{stageEnabled=!stageEnabled;showStage();};
  function paintStage(){
    if(stage.hidden||!stage.clientWidth||!frame?.a)return;
    if(typeof createCarbonStageArt==='function'){
      // The editor and the expanded projector share one rendered field.
      // Mirror its pixels on the other score pages during an audition.
      const live=document.getElementById('carbon');
      if(!live.width||!live.height)return;
      const w=stage.clientWidth,h=stage.clientHeight;
      if(stage.width!==w||stage.height!==h){stage.width=w;stage.height=h;}
      stage.getContext('2d').drawImage(live,0,0,w,h);
      return;
    }
    if(!visual)visual=createCarbonArt(stage,keyName);
    const size=[stage.clientWidth,stage.clientHeight,devicePixelRatio].join(',');
    const plan=monitor.activePlan;
    if(stageSize!==size){stageSize=size;visual.resize();frozen=undefined;}
    if(reduced && plan===frozen)return;
    frozen=plan;
    let pose=frame;
    if(gesture?.moved)pose={...pose,[gesture.lane]:control};
    if(reduced)pose={...pose,flash:0,merge:0};
    visual.draw(pose,plan.decks.map(d=>d.ink),plan.stems,stemInk);
  }
  const timeline=row(el('timeline'),'takePanel');
  const options=row(timeline,'takeSettings');
  make(options,'span','monitorLabel','Snap');
  const steps=[1,.5,.25,.125,.001];
  const grids=steps.map((size,i)=>face(options,'grid-'+i,'Snap '+(i===4?'off':size+' beat'),
    ['1','1/2','1/4','1/8','FREE'][i],ice,()=>{snap=size;sync();}));
  const writer=row(timeline,'takeWriter');
  const write=face(writer,'write','Write mix','',pink,setControl);
  const column=row(writer,'takeColumn');
  const level=make(column,'strong','takeValue');
  const tips=make(column,'span','takeHint');
  const arm=face(writer,'record','Record automation','REC',pink,take);
  const cancel=face(writer,'cancel','Cancel take','CANCEL',amber,()=>finish(false));
  const live=row(el('conduct'),'decisionBlock');
  const top=row(live,'decisionTop');
  make(top,'strong','monitorLabel','Decision');
  const decision=make(top,'span','decisionRead');
  const stems=row(live,'listenRoles');
  const roles=['Vocals','Drums','Bass','Harmony'],sources=['A','B','BOTH','REST'];
  const choices=roles.map((name,i)=>{
    const role=row(stems,'listenRole');
    const label=make(role,'span','monitorLabel',name);
    label.style.color=['#e7aaff','#ffb170','#7debd0','#8cbffe'][i];
    return face(role,'pin-'+i,'Override '+name,'—',amber,()=>pin(i));
  });
  const sub=row(live,'pinActions');
  const hint=make(sub,'span','monitorHint','Tap a part to try A, B, Both or Rest.');
  const clear=face(sub,'clear','Clear overrides','CLEAR',mint,()=>{pins.fill(-1);refresh();});
  const keep=face(sub,'keep','Write overrides to the active section','WRITE',pink,savePins);
  let playing=false,scene=null,startup=false,timer,revision=0,poll,view='',snap=.25,
      gesture=null,control=.5,frame,head,arrow,target,previousLane,monitorMessage='';
  const pins=[-1,-1,-1,-1];
  const hasPins=()=>pins.some(p=>p>=0);
  const score=()=>monitorScore(read(),scene,pins,core);
  function plotChanged(){
    head=el('plot').querySelector('[data-head=line]');
    arrow=el('plot').querySelector('[data-head=arrow]');
    const {lane,index,draft}=read();
    if(!gesture && draft?.ok)control=draft.keys[index]?.[lane]??.5;
    if(previousLane!==lane){previousLane=lane;sync();}
    else showControl();
  }
  function showControl(){
    const {lane}=read();
    write(false,!read().draft?.ok,'','Write '+lane,control);
    print(level,(gesture?.lane??lane)+' · '+Math.round(control*100)+'%');
  }
  function setControl(value){
    control=Math.round(Math.max(0,Math.min(1,value))*1000)/1000;
    showControl();
    if(gesture){gesture.moved=true;sample();}
  }
  function sample(){
    if(!gesture?.moved||!frame?.playing)return;
    const {cycle}=gesture.draft;
    // Free drag permits millibeat precision. During a free take use a
    // bounded eighth-beat sampling clock so it cannot fill 64 slots in 1 s.
    const step=snap===.001 ? .125 : snap;
    const tick=(Math.round(frame.cycleBeat/step)*step)%cycle;
    gesture.samples.set(tick,control);
    gesture.last=tick;
    print(tips,gesture.samples.size+' points · beat '+tick+' · Finish to keep');
    if(gesture.lane==='mix')monitor.override(control);
  }
  function finish(save){
    if(!gesture)return true;
    let ok=true;
    const g=gesture;
    gesture=null;
    monitor.override(null);
    if(save && g.samples.size && read().text===g.text){
      try{ok=record(recordCarbonLane(g.text,g.draft,g.lane,g.samples),g.last);}
      catch(error){warn(error.message);ok=false;}
    }
    sync();
    return ok;
  }
  async function take(){
    if(gesture){finish(true);return;}
    if(!playing)await toggle(null);
    if(!playing||startup||!read().draft?.ok||view!=='timeline')return;
    gesture={...read(),samples:new Map(),moved:false};
    sync();
  }
  function pin(i){
    pins[i]=(pins[i]+2)%5-1;
    if(!playing || scene!==null)toggle(null);
    else refresh();
  }
  function savePins(){
    if(!hasPins()||!Number.isInteger(target))return;
    const {syntax}=read();
    const fields={};
    pins.forEach((p,i)=>{if(p>=0)fields[syntax.roles[i]]=p;});
    const section=target;
    const text=syntax.setArrange(section,fields);
    pins.fill(-1);
    if(commit(text))follow(section);
  }
  function sync(){
    const {draft,lane}=read(),bad=!draft?.ok;
    const liveRules=!!(draft?.conduct?.enabled && draft.counterpoint?.enabled);
    audition(playing,bad,playing?'STOP':'AUDITION',playing?'Stop audition':'Audition draft');
    // A change outside the hardware hosts also refreshes the scene key.
    if(studio.dataset.listening!==String(playing)+scene){
      studio.dataset.listening=String(playing)+scene;
      studio.dispatchEvent(new Event('mleko:monitor'));
    }
    if(!playing)print(message,monitorMessage||'Draft only');
    meter.hidden=!playing;
    if(stageButton.hidden===playing)showStage();
    for(const [i,set] of grids.entries())set(steps[i]===snap,bad||!!gesture);
    arm(!!gesture,bad||startup||scene!==null,gesture?'FINISH':'REC',gesture?'Finish take':'Record automation');
    cancel(false,!gesture);
    if(!gesture)print(tips,'Press Rec, then turn the knob. Undo removes the whole take.');
    else if(!gesture.moved)print(tips,'Turn the knob to start writing '+lane+'.');
    showControl();
    live.hidden=!liveRules||bad;
    clear(false,!hasPins());
    keep(false,!hasPins()||!Number.isInteger(target));
    print(hint,hasPins()?'Temporary · Write saves to the sounding section.':'Tap a part to try A, B, Both or Rest.');
    paintDecision();
  }
  function paintDecision(){
    const c=frame?.stems?.conductor;
    const section=c?.section;
    const next=section?read().syntax.sections.indexOf(section):-1;
    target=next<0?null:next;
    keep(false,!hasPins()||target===null);
    print(decision,c?(playing?'Audition':'Preview')+' · '+section+' · '+sources[c.focus]+' leads · beat '+c.at:
      scene!==null?'Scene held':'Waiting for both decks');
    choices.forEach((set,i)=>{
      const pin=pins[i];
      const source=pin>=0?sources[pin]:sources[c?.sources[i]]??'—';
      set(pin>=0,!c,source,'Override '+roles[i]+' · '+source+(pin>=0?' pinned':''));
    });
  }
  function paintMeter(){
    const ctx=meter.getContext('2d');
    ctx.clearRect(0,0,224,54);
    const lanes=[frame.mix,gesture?.lane==='pull'?control:frame.pull,
      gesture?.lane==='scatter'?control:frame.scatter];
    lanes.forEach((n,j)=>{
      for(let i=0;i<23;i++){
        ctx.fillStyle=i<Math.round(n*23)?[ice,'#ff976f','#c2a1ff'][j]:'#283449';
        ctx.fillRect(10*i,18*j,7,12);
      }
    });
    meter.title='Mix · Pull · Scatter';
  }
  function tick(){
    if(!studio.open || !read().draft?.ok || startup)return;
    if(!playing && view!=='conduct')return;
    try{
      frame=monitor.probe(read().draft);
      if(playing && !frame?.playing){stop();return;}
      if(playing){
        print(message,(scene!==null?'Scene '+(scene+1):'Deck '+(frame.leader?'B':'A'))+' · '+frame.cycleBeat.toFixed(1)+' bt');
        sample();paintMeter();paintStage();
      }
      if(view==='conduct')paintDecision();
      if(view==='timeline' && frame){
        const x=42+338*frame.cycleBeat/read().draft.cycle;
        head?.setAttribute('d','M'+x+' 13V171');
        arrow?.setAttribute('d','M'+(x-4)+' 9h8l-4 6Z');
      }
    }catch(error){failure(error);}
  }
  function failure(error){
    stop(false);
    monitorMessage=error.message;
    warn(monitorMessage);
    print(message,monitorMessage);
  }
  function stop(save=true){
    ++revision;clearTimeout(timer);
    playing=false;scene=null;startup=false;frame=undefined;pins.fill(-1);
    finish(save);
    monitor.stop();
    sync();
  }
  async function toggle(i){
    if(playing&&scene===i){stop();return;}
    if(!read().draft?.ok)return;
    finish(true);
    clearTimeout(timer);
    scene=i;
    if(scene!==null)pins.fill(-1);
    const id=++revision;
    playing=startup=true;monitorMessage='';sync();
    try{
      await monitor.start(score());
      if(id!==revision)return;
      startup=false;monitor.update(score());tick();sync();
      studio.dispatchEvent(new Event('mleko:monitor'));
    }catch(error){if(id===revision)failure(error);}
  }
  function refresh(){
    if(!studio.open)return;
    const {draft,text}=read();
    if(gesture&&gesture.text!==text)finish(false);
    if(!draft?.ok){stop(false);return;}
    if(!draft.counterpoint?.enabled||!draft.conduct?.enabled)pins.fill(-1);
    if(scene!==null&&!draft.counterpoint?.scenes[scene])stop();
    clearTimeout(timer);
    if(playing && !startup)timer=setTimeout(()=>{
      if(!playing)return;
      try{monitor.update(score());tick();}catch(error){failure(error);}
    },135);
    sync();
    if(!playing&&view==='conduct')tick();
  }
  function panel(next){
    if(next!=='timeline')finish(true);
    view=next;
    if(view==='conduct')tick();
  }
  function open(){
    monitorMessage='';
    clearInterval(poll);poll=setInterval(tick,60);
    sync();
  }
  function close(){
    clearInterval(poll);stop(false);monitorMessage='';
  }
  window.addEventListener('pagehide',()=>{if(studio.open)close();});
  return {refresh,open,close,stop,toggle,panel,plotChanged,finish,
    get scene(){return scene;},get playing(){return playing;},get snap(){return snap;}};
}
