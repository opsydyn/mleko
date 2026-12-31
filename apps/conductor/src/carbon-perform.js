// One desk, one transport. Changing work surfaces never remounts a deck,
// changes an audio connection or clears a live controller override.
function installPerform(){
  const rail=$('deskRail'),stage=$('stage'),head=document.createElement('div');
  head.id='deskHead';$('top').before(head);
  head.append($('top'),rail,$('safeRack'),$('safeAlert'),$('notice'));
  $('safeRack').hidden=true;
  const right=$('pfRight');
  stage.append($('pfLeft'),right);
  right.append($('intro'),$('link'),$('setRack'),$('stageExpand'));
  $('studio').querySelector('.ce-bar').prepend($('pfStudio'));
  const cyan='#85e3ff',mint='#90f1cf',peach='#ffbb87',red='#ff8988';
  const audience=installAudience(),faces={},slots={};
  let timer,next=0,ended=false;
  for(const slot of document.querySelectorAll('[data-desk-key]'))slots[slot.dataset.deskKey]=slot;
  function face(id,legend,label,ring,on,disabled=false){
    const old=faces[id];
    if(old&&old.on===on&&old.disabled===disabled&&old.legend===legend&&old.label===label)return;
    faces[id]={legend,label,ring,on,disabled};
    slots[id].dispatchEvent(new Event('mleko:io'));
  }
  function mode(name){
    if(!['perform','compose'].includes(name))return;
    document.body.dataset.desk=name;
    window.scrollTo(0,0);
    resize();
  }
  function press(id){
    if(faces[id]?.disabled&&id!=='return')return;
    switch(id){
      case 'perform': case 'compose': mode(id);break;
      case 'audience':audience.toggle();break;
      case 'motion':audience.motion();break;
      case 'arm':case 'bar':case 'stop':
        void takeControls.act(id).then(()=>paint(true));break;
      case 'setup':$('safeRack').hidden=!$('safeRack').hidden;break;
      case 'hold':case 'manual':
        if(transport.direct(id))change();
        break;
      case 'return':
        traceControls.releaseMix();
        transport.direct('return');
        change();break;
    }
    paint(true);
  }
  rail.keys={face:id=>faces[id],press};
  function track(id,action){
    $(id).onclick=()=>{$('traceRack').keys.press(action);paint(true);};
  }
  track('pfScore','link');track('pfVideo','live');
  const lamp=(id,value,state)=>{
    const node=$(id);
    put(node.lastElementChild,value);
    if(node.dataset.lamp!==state)node.dataset.lamp=state;
  };
  function paint(force=false){
    const now=performance.now();
    if(ended||(!force&&now<next))return;
    next=now+80;
    const take=takeControls.read(),film=take.film,out=audience.read();
    const perform=document.body.dataset.desk==='perform';
    const recording=take.status==='recording',ending=take.status==='stopping';
    const link=traceControls.linked;
    const ready=take.armed,busyStart=take.arming||take.waiting;
    const progress=take.waiting?(take.countdown==null?'Play deck':'In '+take.countdown):
      take.arming?'Preparing':ready?'Armed':recording?'Rec':ending?'Finishing':
      take.error?'Check':take.playing?'Replay':take.hasTake?'Ready':'Standby';
    const lampMode=recording?'rec':ending||busyStart?'wait':'on';
    lamp('pfAudio',progress,take.error?'wait':lampMode);
    lamp('pfScore',recording&&take.linked?'Writing':link?'Linked':'Off',link?lampMode:'off');
    const fallback=film.live?.status==='failed'||take.safety.deferred;
    const video=film.active?'Render':!link?'Off':!film.enabled||fallback?'Deferred':
      film.live?.status==='draining'?'Sealing':recording?'Encoding':
      film.live?.status==='ready'&&!ready&&!busyStart?'Ready':ready?'Armed':'Live';
    lamp('pfVideo',video,!link?'off':fallback?'wait':film.enabled?lampMode:'off');
    const safe=$('safeClock').textContent;
    lamp('pfTime',safe.split(' · ').at(-1).replace(' left','').replace('Checking storage','Checking').replace('Space unknown','Unknown'),
      $('safeAlert').hidden?'on':'wait');
    $('pfTime').title=safe;
    for(const [name,key,on] of [['pfScore','link',link],['pfVideo','live',link&&film.enabled]]){
      const disabled=!!($('traceRack').keys.face(key)?.disabled||take.safety.locked||take.restoring);
      if($(name).disabled!==disabled)$(name).disabled=disabled;
      if($(name).getAttribute('aria-pressed')!==String(on))$(name).setAttribute('aria-pressed',String(on));
    }
    face('perform','Perform','Show decks, cue and handoff',mint,perform);
    face('compose','Compose','Show gestures, scenes and movie controls',mint,!perform);
    face('audience',out.open?'On air':'Audience',out.open?'Close audience window':'Open clean 1080p audience window. Double-click the picture for fullscreen.',cyan,out.open);
    face('motion',out.still?'Still out':'Motion out',out.still?'Allow full audience motion and flashes':'Make only the audience picture stationary',peach,out.still);
    face('setup','Setup','Monitor, recovery, movie motion and sharing',cyan,!$('safeRack').hidden);
    face('bar','Next bar','Wait for the next bar after pressing REC',peach,take.bar,!!(busyStart||recording||ending||take.playing||take.busy));
    face('arm',busyStart||ready?'Cancel':'Arm',busyStart||ready?'Cancel count-in and disarm':'Prepare the audio recorder and warm the live encoder',red,ready||busyStart,!!(recording||ending||take.playing||take.busy&&!busyStart));
    const decision=transport.decision();
    const held=decision.mode==='hold',manualMode=decision.mode==='manual';
    put($('pfMode'),held?'Held':manualMode?'Manual':followsMix()?'Auto':'Manual mix');
    put($('pfDecision'),take.waiting?(take.countdown==null?'Play a deck to count in':'Record in '+take.countdown+(take.countdown===1?' beat':' beats')):decision.label);
    $('pfLeft').dataset.mode=decision.mode;
    face('hold','Hold','Keep this blend and stem selection while both tracks run',peach,held,!decision.canHold||held);
    face('manual','Take over','Mix both decks by hand using the crossfader',cyan,manualMode,!decision.canManual||manualMode);
    face('return','Return','Resume the score at the current beat',mint,undefined,followsMix());
    const stop=busyStart||ready||recording||ending||take.playing;
    $('pfStudio').hidden=!stop&&!take.error;
    put($('pfStudio').firstElementChild,take.error||progress+' · '+fmt(take.seconds));
    face('stop','Stop','Stop recording, pre-arm or replay',red,undefined,!stop||ending);
  }
  document.body.dataset.desk='perform';
  paint(true);
  timer=setInterval(()=>paint(),120);
  return Object.freeze({paint,press,audience,
    get mode(){return document.body.dataset.desk;},
    dispose(){ended=true;clearInterval(timer);audience.close();}});
}
