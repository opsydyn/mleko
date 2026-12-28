// The recorder samples only accepted controls, never the projected future
// rows that the audio scheduler prepares. Editing and Keep share one commit.
function installTrace(){
  const core=engine.carbon,rack=$('traceRack'),graph=$('trGraph'),dial=$('traceTouch');
  const lane=$('trLane'),beatBox=$('trBeat'),levelBox=$('trLevel'),curve=$('trCurve');
  const cells=new Map([...rack.querySelectorAll('[data-trace-key]')].map(e=>[e.dataset.traceKey,e]));
  const mint='#87efcf',ice='#89e5ff',rose='#ff8da5',gold='#ffd286',violet='#cca3ff';
  const colors=[mint,ice,'#fa9b77',violet,rose,'#89bfff'];
  const points=()=>plan.gestures??[];
  const byTime=(a,b)=>a.beat-b.beat;
  const targets=()=>plan.stems?core.gestureTargets(plan):
    core.gestureTargets(plan).filter((_,i)=>i<2||i>=10);
  const moment=()=>{
    const row=transport.rowAt();
    return transport.gesturesAt(row.timeA,row.timeB);
  };
  const clamp=(n,lo,hi)=>min(hi,max(lo,n));
  const snapped=t=>{
    const grid=Number($('trSnap').value)||.001;
    return clamp(round(round(t/grid)*grid*10000)/10000,0,65535);
  };
  let target='ring.morph',choice=4,reading=true,pass,heads={},drag,selected,track=[],span=16;
  let previousSource=source,previous=plan,committing=false,lastRead=0,paintId=0;
  let lastBeat=0,windowWidth=0,live={},origins={},userMessage='';
  const undo=[],redo=[];
  const idFor=name=>core.gestureTargets(plan).indexOf(name);
  const ink=name=>colors[(idFor(name)+colors.length)%colors.length];
  const grouped=()=>[...new Set(points().map(p=>p.target))];
  const custom=name=>points().some(p=>p.target===name);
  function message(text='',warning=false){
    userMessage=text;
    put($('trMessage'),text||(pass?'Move the Perform knob or a mapped control. Keep writes the score.':
      'Drag a point or tap the grid to add one. Write captures controller moves.'));
    $('trMessage').classList.toggle('warn',warning);
  }
  function face(id,legend,label,ring=mint,on,disabled=false){
    const state={legend,label,ring,on,disabled};
    if(JSON.stringify(heads[id])===JSON.stringify(state))return;
    heads[id]=state;
    cells.get(id).dispatchEvent(new Event('mleko:io'));
  }
  function keys(){
    const writing=!!pass,over=Object.keys(live).length||manual>=0;
    rack.classList.toggle('writing',writing);
    rack.classList.toggle('read',reading);
    put($('trState'),writing?(pass.full?'FULL':pass.size?'WRITING':'ARMED'):over?'LIVE':reading?'READ':'BYPASS');
    put($('trCount'),writing?pass.size+' MOVES':points().length+' / 128');
    if(writing){
      const count=pass.targets.length;
      put($('trIndex'),count?count+(count===1?' lane':' lanes'):'Ready');
    }
    face('read','Read','Play score gestures',mint,reading,writing);
    face('write',writing?'Keep':'Write',writing?'Write this pass to the score':'Arm gesture recording',rose,writing);
    face('replay',writing?(playingPair()?'Pause':'Play'):'Replay',writing?'Play or pause both decks':'Release overrides and restart both decks with gestures',ice);
    face('return',writing?'Cancel':'Return',writing?'Discard this pass':'Return all live overrides to the score',gold);
    face('undo','Undo','Undo gesture edit',mint,undefined,writing||!undo.length);
    face('redo','Redo','Redo gesture edit',mint,undefined,writing||!redo.length);
    face('fold',$('trSurface').hidden?'Show':'Fold','Toggle envelope editor',violet);
    face('prev','Prev','Previous point',ice,undefined,writing||track.length<2);
    face('next','Next','Next point',ice,undefined,writing||track.length<2);
    face('add','Add','Add a point at the playhead',mint,undefined,writing||points().length>=128);
    face('delete','Delete','Delete selected point',rose,undefined,writing||!selected);
  }
  function select(index){
    selected=track[index];
    if(selected)choice=selected.beat;
    const locked=!selected||!!pass;
    for(const input of [beatBox,levelBox,curve])input.disabled=locked;
    beatBox.value=selected?.beat??'';
    levelBox.value=selected?Number((selected.value*100).toFixed(8)):'';
    curve.value=selected?.curve??'linear';
    put($('trIndex'),selected?'Key '+(index+1)+' / '+track.length:'Empty lane');
    rack.style.setProperty('--part',ink(target));
    dial.setAttribute('aria-label','Perform '+target);
    keys();invalidate();
  }
  function updateLane(){
    track=points().filter(p=>p.target===target).sort(byTime);
    let at=0;
    for(let i=1;i<track.length;i++)
      if(Math.abs(track[i].beat-choice)<Math.abs(track[at].beat-choice))at=i;
    select(at);
  }
  function rebuild(){
    const all=targets(),active=grouped();
    if(!all.includes(target))target=active[0]??all[0];
    lane.replaceChildren(...all.map(name=>{
      const n=points().filter(p=>p.target===name).length;
      return new Option(name+(n?'  ·  '+n:''),name);
    }));
    lane.value=target;
    updateLane();
  }
  function panelChanged(){if(!committing)keys();}
  function overlay(values){
    return Object.assign(reading?values:{},live);
  }
  function resetLive(){
    origins={};live={};
    manual=-1;
    portControls?.clearVisuals();
    transport.refreshGestures();
    change();
    keys();
  }
  function reset(){
    pass=null;drag=null;live={};origins={};reading=true;
    undo.length=redo.length=0;
    previous=plan;previousSource=source;
    message();rebuild();
  }
  function onScore(){
    if(committing||source===previousSource)return;
    const changed=JSON.stringify(previous.gestures)!==JSON.stringify(plan.gestures);
    previous=plan;previousSource=source;
    drag=null;
    undo.length=redo.length=0;
    if(changed){
      pass=null;reading=true;resetLive();message();
    }
    rebuild();
  }
  function commit(text){
    const checked=core.check(text);
    if(!checked.ok)throw Error(checked.message);
    committing=true;
    try{apply(text,checked,true);}
    finally{committing=false;}
    previousSource=source;previous=plan;
  }
  function save(list,description){
    if(source!==previousSource)onScore();
    const before=source;
    const code=carbonSyntax(before).setGestures(list);
    if(before!==code){
      commit(code);
      undo.push(before);
      if(undo.length>48)undo.shift();
      redo.length=0;
    }
    message(description);
    rebuild();refresh();
  }
  function history(from,to){
    if(source!==previousSource){onScore();return;}
    const before=source;
    commit(from.at(-1));from.pop();to.push(before);
    message('Gesture edit '+(from===undo?'undone':'restored'));
    rebuild();
  }
  function keep(){
    if(!pass)return true;
    portControls.flush();
    try{
      const names=pass.targets;
      if(names.length){
        // Fit within both the point count and the existing UTF-8 score
        // budget. The original source stays live if no such pass fits.
        const writer=carbonSyntax(source),encoder=new TextEncoder();
        let budget=128,list;
        for(;;){
          list=pass.finish(points(),budget);
          const bytes=encoder.encode(writer.setGestures(list)).length;
          if(bytes<=16384)break;
          budget=list.length-Math.max(1,Math.ceil((bytes-16384)/65));
          if(budget<=0)throw Error('Score full. Shorten the score or cancel this pass.');
        }
        target=names.at(-1);
        choice=pass.points(target).at(-1).beat;
        save(list,'Kept '+pass.size+' movements across '+names.length+(names.length===1?' lane':' lanes')+' · Replay from the start');
      }else message('No movements captured');
      pass=null;resetLive();rebuild();return true;
    }catch(error){message(error.message,true);notify(error.message);return false;}
  }
  function press(id){
    if(heads[id]?.disabled||takeControls?.restoring||$('studio').open)return;
    if(previousSource!==source)onScore();
    try{
      if(id==='write'){
        if(pass)return keep();
        if(busy.some(Boolean)||!decks.every(Boolean))throw Error('Wait for the decks to finish loading.');
        portControls.flush();
        pass=createGesturePass();reading=true;resetLive();message();rebuild();return;
      }
      if(id==='read'){reading=!reading;resetLive();message(reading?'Reading score gestures':'Score gestures bypassed');}
      if(id==='return'){
        const writing=!!pass;
        portControls.flush();
        pass=null;resetLive();message(writing?'Pass discarded':'Live controls released');rebuild();
      }
      if(id==='replay'){
        if(pass)return toggle();
        if(!decks.every(Boolean)||busy.some(Boolean))throw Error('Wait for both decks before replay.');
        reading=true;resetLive();transport.restartPair();
        transport.play().catch(()=>message('Check the audio output and press Replay again.',true));
        message('Playing the score from the start');
      }
      if(id==='fold'){$('trSurface').hidden=!$('trSurface').hidden;keys();invalidate();}
      if(id==='undo')history(undo,redo);
      if(id==='redo')history(redo,undo);
      if(id==='prev'||id==='next')select((track.indexOf(selected)+(id==='prev'?-1:1)+track.length)%track.length);
      if(id==='delete'){
        save(points().filter(p=>p!==selected),'Removed a point from '+target);
      }
      if(id==='add'){
        const time=snapped(moment().beat);
        const here=track.findIndex(p=>Math.abs(p.beat-time)<1e-8);
        if(here>=0){select(here);message('There is already a key at this beat. Change its level or position.');return;}
        insert(time,dial.valueAsNumber/1000);
      }
    }catch(e){message(e.message,true);}
  }
  function insert(beat,value){
    choice=beat;
    save([...points(),{target,beat,value,curve:'linear'}],'Added '+target+' at beat '+beat);
  }
  function replace(point){
    try{
      const list=points().slice(),index=list.indexOf(selected);
      if(index<0)throw Error('Choose a point to edit.');
      list[index]=point;
      choice=point.beat;
      save(list,'Updated '+target+' at beat '+point.beat);
    }catch(e){message(e.message,true);choice=selected.beat;updateLane();}
  }
  function touch(name,value,bus='panel'){
    if(!Number.isFinite(value)||!targets().includes(name))return false;
    const visual=core.projectionTargets.includes(name);
    // Preserve Port's normal live actions outside a pass. A manual touch
    // on an automated stem overrides the lane without rewriting its base.
    if(!pass&&bus!=='dial'&&(visual||name==='mix.position'||!reading||!custom(name))){
      if(name in live){delete live[name];delete origins[name];keys();}
      return false;
    }
    const {beat}=moment();
    if(pass&&!pass.push(name,beat,value,Number($('trSnap').value))){
      message('Capture buffer full or beat outside range. Keep or cancel this pass.',true);
      return true;
    }
    if(name==='mix.position')manual=-1;
    live[name]=value;origins[name]=bus;
    if(target!==name&&pass){target=name;lane.value=name;choice=beat;updateLane();}
    if(pass)invalidate();
    if(!visual)transport.refreshGestures(name);
    if(bus==='dial'&&visual)portControls.clearVisuals(name);
    keys();refresh();
    return true;
  }
  function touchStem(index,value){
    return touch(core.gestureTargets(plan)[2+index],value);
  }
  function disconnect(bus){
    let changed=false;
    for(const name of Object.keys(origins))if(origins[name]===bus){
      delete origins[name];delete live[name];changed=true;
    }
    if(changed){transport.refreshGestures();refresh();keys();}
  }
  function level(name){
    if(!targets().includes(name))return;
    if(name==='mix.position'&&manual>=0)return manual;
    const value=moment().values[name];
    if(value!==undefined)return value;
    if(name==='mix.volume'&&(pass||reading&&custom(name)))return 1;
  }
  function frame(sample){
    const {beat,values}=sample.gestures;
    lastBeat=beat;
    put($('trClock'),letters[plan.master]+' '+beat.toFixed(2).padStart(6,'0'));
    if(!$('trSurface').hidden)position();
    // Update readbacks independently of pointer events and of the 100 Hz
    // audio queue. Do not disturb the base stem gain stored in the score.
    const now=performance.now();
    if(now-lastRead<33&&!dirty)return;
    lastRead=now;
    let sync=false;
    for(const view of views)if(plan.stems)for(const {index,gain} of view.parts){
      const name=core.gestureTargets(plan)[2+index];
      const v=values[name]??plan.stems[index].gain;
      const percent=round(v*1000)/10;
      if(gain.valueAsNumber!==percent){
        gain.value=percent;
        gain.setAttribute('aria-valuetext',percent+' percent');
        sync=true;
      }
    }
    if(sync)hardware?.sync();
    const index=idFor(target);
    const v=index===0?sample.mix:index===1?values[target]??1:index<10?
      values[target]??plan.stems?.[index-2].gain??0:stageControls.last?.params[target]??values[target]??0;
    dial.value=round(v*1000);
    hardware?.traceDial();
  }
  function position(){
    const el=$('trHead');
    el.hidden=lastBeat>span;
    el.style.transform='translateX('+(12+(windowWidth-24)*lastBeat/span)+'px)';
  }
  function invalidate(){
    if(!paintId)paintId=requestAnimationFrame(()=>{paintId=0;paint();});
  }
  function paint(){
    const w=graph.clientWidth,h=graph.clientHeight;
    if(!w||!h)return;
    windowWidth=w;
    const ratio=min(2,window.devicePixelRatio||1);
    graph.width=round(w*ratio);graph.height=round(h*ratio);
    const c=graph.getContext('2d');
    c.scale(ratio,ratio);
    const next=points().map(p=>drag?.point===p?drag.next:p);
    const raw=pass?.points(target)??[];
    if(!drag)span=max(16,Math.ceil(max(0,...next.map(p=>p.beat),raw.at(-1)?.beat??0)/4)*4);
    const x=t=>12+t/span*(w-24),y=v=>h-12-v*(h-38);
    position();
    c.font='10px '+getComputedStyle(rack).getPropertyValue('--mono');
    c.textAlign='center';
    const stride=2**max(0,Math.ceil(Math.log2(span*37/(w-24))));
    for(let i=0;i<=span;i+=stride){
      c.fillStyle=i%4?'#152032':'#24354a';
      c.fillRect(round(x(i)),18,1,h-18);
      c.fillStyle=i%4?'#7788a3':'#abbdd5';
      c.fillText(String(i),x(i),13);
    }
    for(const v of [0,.5,1]){
      c.fillStyle=v===.5?'#304057':'#192536';c.fillRect(0,round(y(v)),w,1);
    }
    function path(rows,color,active,recorded){
      if(!rows.length)return;
      c.beginPath();c.moveTo(x(rows[0].beat),y(rows[0].value));
      for(let j=1;j<rows.length;j++){
        const a=rows[j-1],b=rows[j],t=x(a.beat),u=x(b.beat);
        if(a.curve==='release')c.moveTo(u,y(b.value));
        else if(a.curve==='smooth')c.bezierCurveTo(t+(u-t)/3,y(a.value),u-(u-t)/3,y(b.value),u,y(b.value));
        else{
          if(a.curve==='hold')c.lineTo(u,y(a.value));
          c.lineTo(u,y(b.value));
        }
      }
      if(!recorded&&rows.at(-1).curve!=='release')c.lineTo(x(span),y(rows.at(-1).value));
      c.strokeStyle=color;c.lineWidth=active?2:1.35;
      c.globalAlpha=active?1:.42;
      c.shadowColor=color;c.shadowBlur=active?6:0;c.stroke();c.shadowBlur=0;
      if(recorded){
        const p=rows.at(-1);
        c.beginPath();c.arc(x(p.beat),y(p.value),4,0,2*Math.PI);
        c.fillStyle=color;c.fill();
      }
      if(active&&!recorded)for(const p of rows){
        const picked=p===selected||p===drag?.next;
        c.beginPath();c.arc(x(p.beat),y(p.value),picked?6:4,0,2*Math.PI);
        c.fillStyle=picked?'#fff5dc':p.curve==='release'?'#060c17':color;
        c.fill();c.strokeStyle=picked?color:'#071223';if(p.curve==='release')c.strokeStyle=color;
        c.lineWidth=2;c.stroke();
      }
      c.globalAlpha=1;
    }
    for(const name of grouped())if(name!==target)
      path(next.filter(p=>p.target===name).sort(byTime),ink(name),false);
    path(next.filter(p=>p.target===target).sort(byTime),ink(target),true);
    path(raw,rose,true,true);
  }
  function readPointer(event){
    const rect=graph.getBoundingClientRect();
    const x=event.clientX-rect.left-12,y=rect.height-12-(event.clientY-rect.top);
    const beat=snapped(x/(rect.width-24)*span);
    const value=round(clamp(y/(rect.height-38),0,1)*1000)/1000;
    const distance=p=>Math.hypot(x-p.beat/span*(rect.width-24),y-p.value*(rect.height-38));
    const near=track.slice().sort((a,b)=>distance(a)-distance(b))[0];
    return {beat,value,point:near&&distance(near)<12?near:undefined};
  }
  graph.onpointerdown=e=>{
    if(pass||drag||e.button!==0)return;
    const {point,beat,value}=readPointer(e);
    if(!point){
      try{insert(beat,value);}catch(err){message(err.message,true);}
      return;
    }
    select(track.indexOf(point));drag={point,next:point,id:e.pointerId};
    graph.setPointerCapture(e.pointerId);
  };
  graph.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const {beat,value}=readPointer(e);
    drag.next={...drag.point,beat,value};beatBox.value=beat;levelBox.value=round(value*1000)/10;
    invalidate();
  };
  graph.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const {point,next}=drag;drag=null;
    if(point!==next)replace(next);
  };
  graph.onlostpointercapture=graph.onpointercancel=()=>{if(drag){drag=null;updateLane();}};
  graph.onkeydown=e=>{
    if(pass||!selected)return;
    const n=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0;
    if(n)replace({...selected,value:clamp(round(selected.value*100+n)/100,0,1)});
    else if(e.key==='Delete'||e.key==='Backspace')press('delete');
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight')select((track.indexOf(selected)+(e.key==='ArrowLeft'?-1:1)+track.length)%track.length);
    else return;
    e.preventDefault();
  };
  for(const field of [beatBox,levelBox,curve])field.onchange=()=>{
    if(!selected||pass)return;
    replace({...selected,beat:beatBox.valueAsNumber,value:levelBox.valueAsNumber/100,curve:curve.value});
  };
  lane.onchange=()=>{target=lane.value;choice=lastBeat;updateLane();message();refresh();};
  dial.oninput=()=>touch(target,dial.valueAsNumber/1000,'dial');
  rack.keys={face:id=>heads[id],press};
  transport.setGestureOverride(overlay);
  const observer=new ResizeObserver(invalidate);
  observer.observe(graph);reset();
  return Object.freeze({touch,touchStem,panelChanged,level,disconnect,onScore,reset,keep,frame,
    read:()=>({target,beat:lastBeat,reading,writing:!!pass,count:pass?.size??0,selected,
      overrides:{...live},message:userMessage}),
    dispose(){observer.disconnect();cancelAnimationFrame(paintId);transport.setGestureOverride(undefined);}});
}
