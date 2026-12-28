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
  const snap=$('trSnap'),zoom=$('trZoom'),startBox=$('trFrom');
  const snapped=t=>{
    const grid=Number(snap.value);
    return clamp(grid?round(t/grid)*grid:t,0,1000000);
  };
  const tracks=new Map();
  let end=0,from=0,follow=false,selection=0;
  function lower(rows,beat){
    let lo=0,hi=rows.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(rows[mid].beat<beat)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  let target='ring.morph',choice=4,reading=true,pass,heads={},drag,selected,track=[],span=16;
  let recovery,paired,sealed=false,linked=!!$('duplexRail');
  let previousSource=source,previous=plan,committing=false,lastRead=0,paintId=0;
  let lastBeat=0,windowWidth=0,live={},origins={},userMessage='';
  const undo=[],redo=[];
  const idFor=name=>core.gestureTargets(plan).indexOf(name);
  const ink=name=>colors[(idFor(name)+colors.length)%colors.length];
  const custom=name=>tracks.has(name);
  function view(start){
    const length=Number(zoom.value);
    from=length?clamp(start,0,1000000-length):0;
    startBox.disabled=!length;
    if(document.activeElement!==startBox)startBox.value=from;
    invalidate();
  }
  function locate(beat){
    const length=Number(zoom.value);
    if(length&&(beat<from||beat>=from+length))view(beat-length/2);
  }
  zoom.onchange=()=>{
    view((follow||pass?lastBeat:selected?.beat??lastBeat)-Number(zoom.value)/2);
  };
  startBox.onchange=()=>{
    follow=false;view(startBox.valueAsNumber||0);startBox.value=from;keys();
  };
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
  // Pass corrections operate on a sealed take. They never write the
  // shared beat lane or reprocess a stereo signal that has already printed.
  const panel=$('trPassPanel'),choiceBox=$('trPass'),fieldBox=$('trPassLane');
  const stampBox=$('trPassFrame'),scrub=$('trPassScrub'),amountBox=$('trPassLevel'),shapeBox=$('trPassCurve');
  let owner,revision=-1,segment,rows=[],branch=0;
  const book=()=>takeControls?.passes;
  const status=(text,warn=false)=>{
    put($('trPassStatus'),text);
    $('trPassStatus').classList.toggle('warn',warn);
  };
  function passLocked(){
    return !book()||!!pass||takeControls.capturing||takeControls.playing||
      takeControls.read().busy||takeControls.cinema?.read().active;
  }
  function passKeys(){
    const locked=passLocked(),frame=stampBox.valueAsNumber;
    const valid=segment&&Number.isSafeInteger(frame)&&frame>=segment.start&&frame<segment.end;
    const i=atPoint(frame);
    for(const input of [choiceBox,fieldBox,stampBox,scrub,amountBox,shapeBox])input.disabled=!!locked;
    face('passPrev','Prev','Previous movement in this pass',ice,undefined,locked||!rows.length);
    face('passNext','Next','Next movement in this pass',ice,undefined,locked||!rows.length);
    face('passCue','Cue','Cue this frame in the recorded take',ice,undefined,locked||!valid);
    face('passApply','Set','Set an override in this pass only',mint,undefined,locked||!valid);
    face('passRemove','Revert','Restore this point as recorded',gold,undefined,locked||!valid||rows[i]?.frame!==frame||!rows[i]?.edited);
    face('passUndo','Undo','Undo the latest take edit',mint,undefined,locked||!owner?.canUndo);
    face('passReset','Reset','Revert all corrections in this pass',rose,undefined,locked||!segment?.changes);
  }
  function atPoint(frame){
    let lo=0,hi=rows.length;
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if(rows[mid].frame<frame)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function positionPass(frame){
    frame=clamp(round(frame)||0,segment.start,segment.end-1);
    stampBox.value=scrub.value=frame;
    scrub.style.setProperty('--pos',100*(frame-segment.start)/max(1,segment.end-segment.start-1)+'%');
    const i=atPoint(frame),point=rows[i]?.frame===frame?rows[i]:null;
    const sample=takeControls.sample(frame),name=fieldBox.value;
    const fallback=name==='mix.position'
      ? takeControls.cinema?.shot(sample)?.sample.mix??sample.values[name]
      : sample.values[name]??takeControls.cinema?.shot(sample)?.params[name];
    const value=point?.value??fallback;
    amountBox.value=value===undefined?'':value*100;
    shapeBox.value=point?.curve??'hold';
    status('Pass '+(branch+1)+' · Beat '+sample.beat.toFixed(3)+' · '+(point?.edited?'Edited':point?'Recorded':'Insert'));
    put($('trPassCount'),rows.length+(rows.length===1?' point · ':' points · ')+segment.changes+(segment.changes===1?' edit':' edits')+' in pass');
    passKeys();
  }
  function selectPass(frame){
    segment=owner.info(branch);
    const name=fieldBox.value;
    rows=owner.points(branch,name);
    for(const input of [stampBox,scrub]){
      input.min=segment.start;input.max=segment.end-1;
    }
    const visual=core.projectionTargets.includes(name)||name==='mix.position';
    put($('trPassHelp'),(visual?'Stage and movie':'Control readback only')+' · Stereo stays as recorded · Export a session to keep edits');
    positionPass(frame??rows[0]?.frame??segment.start);
  }
  function listPasses(){
    // Avoid a long list of DOM nodes for a half-beat loop held for hours.
    const start=floor(branch/128)*128,stop=min(owner.count,start+128),items=[];
    if(start)items.push(new Option('Earlier passes…',start-1));
    for(let i=start;i<stop;i++)items.push(new Option('Pass '+(i+1)+' / '+owner.count,i));
    if(stop<owner.count)items.push(new Option('Later passes…',stop));
    choiceBox.replaceChildren(...items);choiceBox.value=branch;
  }
  function updatePass(){
    const next=book();
    if(next!==owner){
      owner=next;branch=0;segment=null;rows=[];revision=-1;
      if(owner){
        listPasses();
        fieldBox.replaceChildren(...owner.targets.map(name=>new Option(name,name)));
        fieldBox.value=owner.targets.includes(target)?target:'ring.morph';
      }
    }
    panel.hidden=!owner||owner.count<2||!!pass||takeControls.capturing;
    if(!panel.hidden&&revision!==owner.revision){
      revision=owner.revision;selectPass();
    }else passKeys();
  }
  function correct(method,...args){
    if(passLocked())throw Error('Pause the take before changing its automation.');
    const current=book();
    if(!current[method](...args))return false;
    takeControls.passChanged();
    if(current===owner&&owner.count>1){
      if(method!=='undo')branch=args[0];
      listPasses();revision=owner.revision;selectPass(args[1]);
      status('Pass '+(branch+1)+' · Save a session and render Movie again');
    }
    return true;
  }
  const passes=Object.freeze({
    list:()=>book()?.list()??[],
    points:(index,name)=>book()?.points(index,name)??[],
    cue:index=>book()?takeControls.seek(book().info(index).start):false,
    put:(...args)=>correct('put',...args),
    remove:(...args)=>correct('remove',...args),
    reset:index=>correct('reset',index),
    undo:()=>correct('undo')
  });
  function passPress(key){
    if(passLocked()||!segment)return;
    const frame=stampBox.valueAsNumber,id=fieldBox.value;
    try{
      if(key==='passCue'){
        takeControls.seek(frame).then(ok=>{if(ok)status('Take cued · Press Play to audition');}).catch(e=>status(e.message,true));
      }
      if(key==='passApply')passes.put(branch,frame,id,amountBox.valueAsNumber/100,shapeBox.value);
      if(key==='passRemove')passes.remove(branch,frame,id);
      if(key==='passReset')passes.reset(branch);
      if(key==='passUndo')passes.undo();
      if(key==='passPrev'||key==='passNext'){
        const i=atPoint(frame),j=key==='passPrev'?i-1:i+Number(rows[i]?.frame===frame);
        positionPass(rows[(j+rows.length)%rows.length].frame);
      }
    }catch(error){status(error.message,true);}
  }
  choiceBox.onchange=()=>{branch=Number(choiceBox.value);listPasses();selectPass();};
  fieldBox.onchange=()=>selectPass();
  scrub.oninput=()=>positionPass(scrub.valueAsNumber);
  stampBox.onchange=()=>positionPass(stampBox.valueAsNumber);
  function keys(){
    updatePass();
    const writing=!!pass,over=Object.keys(live).length||manual>=0;
    rack.classList.toggle('writing',writing);
    rack.classList.toggle('read',reading);
    put($('trState'),recovery?'HELD':writing?(pass.size?'WRITING':'ARMED'):over?'LIVE':reading?'READ':'BYPASS');
    put($('trCount'),writing?pass.size+' MOVES':points().length+' KEYS');
    if(writing){
      const count=pass.targets.length;
      put($('trIndex'),count?count+(count===1?' lane':' lanes'):'Ready');
    }
    if(cells.has('link'))face('link','Link','Record gesture lanes with the stereo master',mint,linked,
      writing||takeControls?.capturing||takeControls?.playing||takeControls?.cinema?.read().arming);
    if(cells.has('movie')){
      const film=takeControls.cinema.read();
      const locked=!film.ready||!film.capable||writing&&!recovery||takeControls.capturing||takeControls.playing;
      if(cells.has('live'))face('live','Live','Encode 1080p60 during linked recording',rose,film.enabled,
        writing||takeControls.capturing||takeControls.playing||!linked||film.active||film.arming);
      const share=takeControls.safety&&!takeControls.safety.archive?' without score':' with score';
      face('movie',film.active?'Cancel':'Movie',film.active?'Cancel movie export':'Download 1080p60 stereo movie'+share,
        film.active?rose:ice,film.active,locked&&!film.active);
      cells.get('disk').hidden=!film.direct;
      face('disk','To disk','Stream movie to a local file'+share,mint,undefined,locked||film.active||!film.direct);
    }
    face('read','Read','Play score gestures',mint,reading,writing);
    face('write',recovery?'Parts':writing?'Keep':'Write',recovery?'Download next score part':writing?'Write this pass to the score':'Arm gesture recording',rose,writing,!!paired);
    face('replay',writing?(playingPair()?'Pause':'Play'):'Replay',writing?'Play or pause both decks':'Release overrides and restart both decks with gestures',ice);
    face('return',writing?'Cancel':'Return',writing?'Discard this pass':'Return all live overrides to the score',gold,undefined,!!paired);
    face('undo','Undo','Undo gesture edit',mint,undefined,writing||!undo.length);
    face('redo','Redo','Redo gesture edit',mint,undefined,writing||!redo.length);
    face('fold',$('trSurface').hidden?'Show':'Fold','Toggle envelope editor',violet);
    face('follow','Follow','Follow playhead in zoomed view',ice,follow);
    face('prev','Prev','Previous point',ice,undefined,writing||track.length<2);
    face('next','Next','Next point',ice,undefined,writing||track.length<2);
    face('add','Add','Add a point at the playhead',mint,undefined,writing);
    face('delete','Delete','Delete selected point',rose,undefined,writing||!selected);
  }
  function select(index){
    selection=index;selected=track[index];
    if(selected){choice=selected.beat;if(!pass&&!follow)locate(choice);}
    const locked=!selected||!!pass;
    for(const input of [beatBox,levelBox,curve])input.disabled=locked;
    beatBox.value=selected?.beat??'';
    levelBox.value=selected?selected.value*100:'';
    curve.value=selected?.curve??'linear';
    put($('trIndex'),selected?'Key '+(index+1)+' / '+track.length:'Empty lane');
    rack.style.setProperty('--part',ink(target));
    dial.setAttribute('aria-label','Perform '+target);
    keys();invalidate();
  }
  function updateLane(){
    track=tracks.get(target)??[];
    let at=lower(track,choice);
    if(at&&(!track[at]||choice-track[at-1].beat<=track[at].beat-choice))at--;
    select(at);
  }
  let indexed;
  function rebuild(){
    if(indexed!==plan){
      indexed=plan;tracks.clear();end=0;
      for(const p of points()){
        if(!tracks.has(p.target))tracks.set(p.target,[]);
        tracks.get(p.target).push(p);
        end=max(end,p.beat);
      }
      for(const rows of tracks.values())rows.sort(byTime);
    }
    const all=targets(),active=[...tracks.keys()];
    if(!all.includes(target))target=active[0]??all[0];
    lane.replaceChildren(...all.map(name=>{
      const n=tracks.get(name)?.length??0;
      return new Option(name+(n?'  ·  '+n:''),name);
    }));
    lane.value=target;
    updateLane();
  }
  function panelChanged(){if(!committing)keys();}
  function overlay(values){
    return Object.assign(reading?values:{},live);
  }
  function resetLive(releaseDirection=false){
    origins={};live={};
    manual=-1;
    if(releaseDirection)transport.direct?.('return');
    portControls?.clearVisuals();
    transport.refreshGestures();
    change();
    keys();
  }
  function reset(){
    recovery=null;pass=null;drag=null;live={};origins={};reading=true;
    undo.length=redo.length=0;
    previous=plan;previousSource=source;
    follow=false;zoom.value='0';view(0);message();rebuild();
  }
  function onScore(){
    if(committing||source===previousSource)return;
    const old=previous.gestures??[];
    const changed=old.length!==points().length||old.some((p,i)=>{
      const q=points()[i];
      return p.target!==q.target||p.beat!==q.beat||p.value!==q.value||p.curve!==q.curve;
    });
    previous=plan;previousSource=source;
    drag=null;
    undo.length=redo.length=0;
    if(changed){
      recovery=null;pass=null;reading=true;resetLive();message();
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
      // A few very long scores can outweigh dozens of short edits.
      while(undo.length>1&&(undo.length>48||undo.reduce((n,t)=>n+t.length,0)>24*1024*1024))undo.shift();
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
  function savePart(){
    const part=recovery.pending??=recovery.files.next().value;
    if(!part)throw Error('No more parts.');
    const checked=core.check(part.source);
    if(!checked.ok)throw Error(checked.message);
    const link=document.createElement('a');
    link.download='Longplay-Part-'+String(part.number).padStart(3,'0')+'.mleko';
    link.href=URL.createObjectURL(new Blob([part.source],{type:'text/plain;charset=utf-8'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    recovery.pending=null;
    message('Part '+part.number+' exported. '+(part.last?
      'Check your downloads before Cancel. Parts restarts export.':'Press Parts for the next file.'));
    if(part.last)recovery.files=gestureParts(source,recovery.list,carbonSyntax);
  }
  function keep(){
    if(paired){notify('Stop linked recording before changing the score.');message('Press STOP on the recorder to keep linked audio and gestures.',true);return false;}
    if(!pass)return true;
    if(recovery){message('Save all Parts before closing this pass.',true);return false;}
    let list;
    portControls.flush();
    try{
      const names=pass.targets;
      if(names.length){
        list=pass.finish(points());
        target=names.at(-1);
        choice=pass.points(target).at(-1).beat;
        save(list,'Kept '+pass.size+' movements across '+names.length+(names.length===1?' lane':' lanes')+' · Replay from the start');
      }else message('No movements captured');
      recovery=null;pass=null;resetLive();rebuild();return true;
    }catch(error){
      if(list&&/64 MiB/.test(error.message)){
        recovery={list,files:gestureParts(source,list,carbonSyntax)};
        keys();
        message('Pass held at 64 MiB. Press Parts to export separate scores. Cancel discards.',true);
      }else message(error.message,true);
      notify(error.message);return false;
    }
  }
  function press(id){
    if(heads[id]?.disabled||takeControls?.restoring||takeControls?.cinema?.read().arming||$('studio').open)return;
    if(id.startsWith('pass'))return passPress(id);
    if(previousSource!==source)onScore();
    try{
      if(id==='live'){
        takeControls.cinema.toggle();keys();takeControls.rail();
        message(takeControls.cinema.read().enabled?'Live encodes during REC. Movie saves the result.':'Movie renders after STOP.');
        return;
      }
      if(id==='movie'||id==='disk'){
        void takeControls.act(takeControls.cinema.read().active?'cancelMovie':id);
        return;
      }
      if(id==='link'){
        linked=!linked;keys();takeControls?.rail();
        message(linked&&cells.has('movie')?'REC captures stage, stereo and gestures. STOP keeps the performance.':linked?'REC captures stereo and score gestures. STOP keeps both.':'REC captures stereo only. Write captures gestures separately.');
      }
      if(id==='write'){
        if(!pass)takeControls?.stopPreview();
        if(recovery)return savePart();
        if(pass)return keep();
        if(busy.some(Boolean)||!decks.every(Boolean))throw Error('Wait for the decks to finish loading.');
        portControls.flush();
        pass=createGesturePass();reading=true;resetLive();message();rebuild();return;
      }
      if(id==='read'){reading=!reading;resetLive();message(reading?'Reading score gestures':'Score gestures bypassed');}
      if(id==='return'){
        const writing=!!pass;
        portControls.flush();
        recovery=null;pass=null;resetLive(true);message(writing?'Pass discarded':'Live controls released');rebuild();
      }
      if(id==='replay'){
        if(pass)return toggle();
        if(!decks.every(Boolean)||busy.some(Boolean))throw Error('Wait for both decks before replay.');
        reading=true;resetLive(true);transport.restartPair();
        transport.play().catch(()=>message('Check the audio output and press Replay again.',true));
        message('Playing the score from the start');
      }
      if(id==='follow'){
        follow=!follow;
        if(follow&&!Number(zoom.value))zoom.value='16';
        if(follow)view(lastBeat-Number(zoom.value)/4);
        keys();invalidate();
      }
      if(id==='fold'){$('trSurface').hidden=!$('trSurface').hidden;keys();invalidate();}
      if(id==='undo')history(undo,redo);
      if(id==='redo')history(redo,undo);
      if(id==='prev'||id==='next')select((selection+(id==='prev'?-1:1)+track.length)%track.length);
      if(id==='delete'){
        save(points().filter(p=>p!==selected),'Removed a point from '+target);
      }
      if(id==='add'){
        const time=snapped(moment().beat);
        const here=lower(track,time);
        if(track[here]?.beat===time){select(here);message('There is already a key at this beat. Change its level or position.');return;}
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
  function beginLinked(map){
    if(pass||paired)throw Error('Finish the current pass before recording.');
    portControls.flush();
    paired=map;sealed=false;
    if(!takeControls?.waiting)seedLinked();
    pass=createGesturePass();rebuild();
    message('Linked to REC · Move a control, then press STOP to keep audio and gestures.');
  }
  function seedLinked(){
    if(!paired)return;
    // Punching in should leave live levels and the Read switch untouched.
    // These are initial conditions on the tape, not new score edits.
    const held={...live};
    portControls.project(held);
    if(manual>=0)held['mix.position']=manual;
    for(const [name,value] of Object.entries(held)){
      const id=idFor(name);
      if(id>=0)paired.initial(id,value);
    }
  }
  function endLinked(keepPass){
    paired=null;sealed=false;
    if(keepPass&&pass?.size)return keep();
    if(pass&&!pass.size)pass=null;
    message(pass?'Audio stopped. Keep or cancel the gesture pass.':'Recording stopped.');
    rebuild();return true;
  }
  function capture(name,value,bus,stamp){
    if(!pass||sealed||recovery||(paired&&takeControls?.waiting)||!targets().includes(name))return;
    const beat=transport.gesturePosition(stamp,paired?at=>paired.move(at,idFor(name),value):undefined);
    if(!pass.push(name,beat,value,Number(snap.value))){
      message('Beat outside the supported score range.',true);
      return;
    }
    paired?.edit?.(beat,Number(snap.value));
    if(pass.size===650000)message('Dense pass. Pause before Keep. Scores above 64 MiB can be exported in parts.',true);
    invalidate();
  }
  function touch(name,value,bus='panel',stamp){
    if(!Number.isFinite(value)||!targets().includes(name))return false;
    const visual=core.projectionTargets.includes(name);
    // Preserve Port's normal live actions outside a pass. A manual touch
    // on an automated stem overrides the lane without rewriting its base.
    if(!pass&&bus!=='dial'&&(visual||name==='mix.position'||!reading||!custom(name))){
      if(name in live){delete live[name];delete origins[name];keys();}
      return false;
    }
    if(pass&&bus!=='midi'&&bus!=='osc')capture(name,value,bus,stamp);
    if(name==='mix.position'){manual=-1;transport.directTouch?.(value);}
    live[name]=value;origins[name]=bus;
    if(target!==name&&pass){target=name;lane.value=name;choice=lastBeat;updateLane();}
    if(pass)invalidate();
    if(!visual)transport.refreshGestures(name);
    if((paired||bus==='dial')&&visual)portControls.clearVisuals(name);
    keys();refresh();
    return true;
  }
  function touchStem(index,value,stamp){
    return touch(core.gestureTargets(plan)[2+index],value,'panel',stamp);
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
    put($('trClock'),letters[sample.cinema?.leader??sample.takePlan?.master??transport.runtimePlan?.master??plan.master]+' '+beat.toFixed(2).padStart(6,'0'));
    if(!$('trSurface').hidden){
      if(follow&&Number(zoom.value)&&(beat<from||beat>=from+span))view(Math.floor(beat/span)*span);
      position();
    }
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
    el.hidden=lastBeat<from||lastBeat>from+span;
    el.style.transform='translateX('+(12+(windowWidth-24)*(lastBeat-from)/span)+'px)';
  }
  function invalidate(){
    if(!paintId)paintId=requestAnimationFrame(()=>{paintId=0;paint();});
  }
  const envelopes=new WeakMap();
  function paint(){
    const w=graph.clientWidth,h=graph.clientHeight;
    if(!w||!h)return;
    windowWidth=w;
    const ratio=min(2,window.devicePixelRatio||1);
    graph.width=round(w*ratio);graph.height=round(h*ratio);
    const c=graph.getContext('2d');
    c.scale(ratio,ratio);
    if(!drag)span=Number(zoom.value)||max(16,Math.ceil(max(end,pass?.end??0)/4)*4);
    const to=from+span,pixel=span/(w-24);
    const x=t=>12+(t-from)/pixel,y=v=>h-12-v*(h-38);
    // Keep the peaks of dense pixels for the scope only. The inspector,
    // keyboard, hit test, playback and serialization use the full lane.
    function visible(rows){
      const cached=envelopes.get(rows);
      if(!drag&&cached&&cached.from===from&&cached.to===to&&cached.w===w)return cached.reduced;
      const lo=max(0,lower(rows,from)-1),hi=min(rows.length,lower(rows,to)+2);
      let view=rows.slice(lo,hi);
      if(drag&&rows===track){
        view=view.filter(p=>p!==drag.point);
        view.splice(lower(view,drag.next.beat),0,drag.next);
      }
      if(view.length<=w*2)return view;
      const reduced=[];
      for(let j=0;j<view.length;){
        const edge=from+(Math.floor((view[j].beat-from)/pixel)+1)*pixel;
        let low=view[j],high=low;
        do{
          const p=view[j++];
          if(p.value<low.value)low=p;
          if(p.value>high.value)high=p;
        }while(j<view.length&&view[j].beat<edge);
        if(low===high)reduced.push(low);
        else if(low.beat<high.beat)reduced.push(low,high);
        else reduced.push(high,low);
      }
      if(!drag)envelopes.set(rows,{from,to,w,reduced});
      return reduced;
    }
    const raw=pass?.points(target,from,to,pixel)??[];
    position();
    c.font='10px '+getComputedStyle(rack).getPropertyValue('--mono');
    c.textAlign='center';
    const stride=2**max(-10,Math.ceil(Math.log2(span*(to>999||span<4?85:37)/(w-24))));
    for(let i=Math.ceil(from/stride)*stride;i<=to;i+=stride){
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
      if(!recorded&&rows.at(-1).curve!=='release')c.lineTo(x(to),y(rows.at(-1).value));
      c.strokeStyle=color;c.lineWidth=active?2:1.35;
      c.globalAlpha=active?1:.42;
      c.shadowColor=color;c.shadowBlur=active?6:0;c.stroke();c.shadowBlur=0;
      if(recorded){
        const p=rows.at(-1);
        c.beginPath();c.arc(x(p.beat),y(p.value),4,0,2*Math.PI);
        c.fillStyle=color;c.fill();
      }
      if(active&&!recorded)for(const p of rows.length>w/9?[drag?.next??selected]:rows){
        if(!p||p.beat<from||p.beat>to)continue;
        const picked=p===selected||p===drag?.next;
        c.beginPath();c.arc(x(p.beat),y(p.value),picked?6:4,0,2*Math.PI);
        c.fillStyle=picked?'#fff5dc':p.curve==='release'?'#060c17':color;
        c.fill();c.strokeStyle=picked?color:'#071223';if(p.curve==='release')c.strokeStyle=color;
        c.lineWidth=2;c.stroke();
      }
      c.globalAlpha=1;
    }
    for(const [name,rows] of tracks)if(name!==target)
      path(visible(rows),ink(name),false);
    path(visible(track),ink(target),true);
    path(visible(raw),rose,true,true);
  }
  function readPointer(event){
    const rect=graph.getBoundingClientRect();
    const x=event.clientX-rect.left-12,y=rect.height-12-(event.clientY-rect.top);
    const scale=span/(rect.width-24);
    const beat=snapped(from+x*scale);
    const value=clamp(y/(rect.height-38),0,1);
    const distance=p=>Math.hypot(x-(p.beat-from)/scale,y-p.value*(rect.height-38));
    const end=from+(x+12)*scale;
    let near;
    if(!drag)for(let i=lower(track,from+(x-12)*scale);i<track.length&&track[i].beat<=end;i++){
      if(!near||distance(track[i])<distance(near))near=track[i];
    }
    return {beat,value,point:near&&distance(near)<12?near:undefined};
  }
  graph.onpointerdown=e=>{
    if(pass||drag||e.button!==0)return;
    const {point,beat,value}=readPointer(e);
    if(!point){
      try{insert(beat,value);}catch(err){message(err.message,true);}
      return;
    }
    select(lower(track,point.beat));drag={point,next:point,id:e.pointerId};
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
    if(n)replace({...selected,value:clamp(selected.value+n/100,0,1)});
    else if(e.key==='Delete'||e.key==='Backspace')press('delete');
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight')select((selection+(e.key==='ArrowLeft'?-1:1)+track.length)%track.length);
    else return;
    e.preventDefault();
  };
  for(const field of [beatBox,levelBox,curve])field.onchange=()=>{
    if(!selected||pass)return;
    const change=field===beatBox?{beat:beatBox.valueAsNumber}:
      field===levelBox?{value:levelBox.valueAsNumber/100}:{curve:curve.value};
    replace({...selected,...change});
  };
  lane.onchange=()=>{target=lane.value;choice=lastBeat;updateLane();message();refresh();};
  dial.oninput=event=>touch(target,dial.valueAsNumber/1000,'dial',event.timeStamp);
  rack.keys={face:id=>heads[id],press};
  transport.setGestureOverride(overlay);
  const observer=new ResizeObserver(invalidate);
  observer.observe(graph);reset();
  function releaseMix(){
    delete live['mix.position'];delete origins['mix.position'];manual=-1;
    transport.refreshGestures('mix.position');keys();
  }
  return Object.freeze({passes,releaseMix,get mixOverride(){return live['mix.position']!=null;},beginLinked,seedLinked,endLinked,sealLinked(){sealed=true;},get linked(){return linked;},capture,touch,touchStem,panelChanged,level,disconnect,onScore,reset,keep,frame,
    read:()=>({linked,recovery:!!recovery,target,beat:lastBeat,reading,from,span,follow,writing:!!pass,count:pass?.size??0,selected,
      overrides:{...live},message:userMessage}),
    dispose(){observer.disconnect();cancelAnimationFrame(paintId);transport.setGestureOverride(undefined);}});
}
