import {desk} from '../mastering/desk.mjs';
import {rack} from '../correction/rack.mjs';
import {lockPlan} from '../translation/stretch.mjs';
import {phraseMap} from '../alignment/map.mjs';
import {stage} from '../stage.mjs';
import {compare,clock} from './compare.mjs';
import {player,cueRange} from './player.mjs';
const $=id=>document.getElementById(id);
const text=(id,value)=>$(id).textContent=value;
const el=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n};
const signed=v=>(v>0?'+':'')+v.toFixed(1);
export function reference({studio,session,blindfold,preferences,spectrum,binary,envelope,curve,engine,palette,context,request,sync}){
  const translation=$('monitorRack');
  const dialog=$('reference'),files=[null,null],audio=player(translation?binary:null,studio);
  let settings,reviewPolicy,playTicket=0,prepared=false;
  const master=$('masterDesk')?desk({
    scope:()=>({songs:pair?.songs,policy:context().policy?.mastering}),stop:stopCues,
    audition(index){
      if(review.patch){stop();review.reset()}
      listen(index);
    }
  }):null;
  let stages=[],performanceStage;
  const bus=()=>master?.update(performanceStage?[...stages,performanceStage]:stages);
  const taste=preferences?.({context,pair:()=>pair,results:()=>deck.judgement(),select:(index,cue)=>deck.inspect(index,cue),
    onAccess:()=>deck?.updateAsk(),choosePassage:window=>booth?.choosePassage(window)});
  const deck=session?.({stop,context,taste,request,sync:async()=>{await sync();status()},approve:item=>{performanceStage=item;bus()}});
  const review=$('correctionRack')?rack({open,listen,stop,changed:items=>{stages=items;bus()},
    adaptive:envelope&&{studio,stop,curve,policy:()=>context().policy,compile:envelope,pair:()=>pair,limits:()=>context().policy.automation,seek:row=>select(row,true,true)}
  }):null;
  function monitor(){
    if(!settings||!focus)return;
    const plan=settings.locked?lockPlan(focus):null;
    for(const button of $('bands').children)button.setAttribute('aria-pressed',String(button.dataset.band===settings.band));
    $('beatLock').setAttribute('aria-pressed',String(settings.locked));
    $('monoFold').setAttribute('aria-pressed',String(settings.mono));
    audio.monitorMode(settings.band,settings.mono);
    const mode=plan?.reason?plan.reason+' · original speed':plan?
      'Mix clock · reference ×'+(focus.ref.duration/focus.mix.duration).toFixed(3):'Original speed';
    const range={full:'Full range',low:'Below 160 Hz',mid:'160 Hz – 3 kHz',high:'Above 3 kHz'};
    text('monitorState',mode+' · '+range[settings.band]+(settings.mono?' · mono':' · stereo'));
    return plan?.reason?null:plan;
  }
  if(translation){
    for(const button of $('bands').children)button.onclick=()=>{settings.band=button.dataset.band;monitor()};
    $('monoFold').onclick=()=>{settings.mono=!settings.mono;monitor()};
    $('beatLock').onclick=()=>{
      settings.locked=!settings.locked;
      const old=side;
      stop();monitor();
      if(old>=0)listen(old);
    };
  }
  let highlight;
  let pair,focus,side=-1,working=false,frame,previous='',saved=false;
  const booth=blindfold?.({taste,context,request,stop,sync:async()=>{await sync();status()},
    pair:()=>pair,master:()=>master.song,results:()=>deck.judgement(),
    pending:()=>working||master.busy||deck.pending()});
  spectrum?.connect({stop,pending:()=>working||master.busy||deck.pending()});
  const draw=stage($('pairGraph'),engine,id=>{
    const item=pair?.rows.find(f=>f.id===id);
    if(item)select(item,true);
    if(id==='pair'){
      const transition=pair.rows.find(f=>f.slot===6);
      if(transition)select(transition,true);else stop();
    }
  });
  function paint(now){
    if(!dialog.open||!pair||pair.solo)return;
    studio?.tick(deck?.time()??audio.time());
    const shift=pair.rows.find(f=>f.slot===6);
    const nodes=[{agent:'pair',type:'think',caption:shift?'Energy shift':'A / B'},...pair.rows.filter(f=>f.slot!==6).map(f=>({
      agent:f.id,caption:f.name+' '+clock(f.mix.boundary??f.mix.at).slice(0,5),parent:'pair',type:f.delta>0?'result':'context'
    }))].map((n,index)=>({...n,index,age:5000,load:0}));
    draw(nodes,palette,now,.6,focus.slot===6?'pair':focus.id,context().still);
    frame=requestAnimationFrame(paint);
  }
  function status(){
    const {policy:p,state,lab}=context();
    const allowed=p?.reference.permit&&p.instruments.taffeta&&p.reasoning.experiments;
    const idle=!['Running','Paused'].includes(state);
    const solo=spectrum&&!files[1];
    if(spectrum){
      text('measurePair',solo?'Approve & analyse':'Approve & compare');
      $('spRelease').hidden=!files.some(Boolean);
      $('pairFiles').classList.toggle('spLoaded',files.some(Boolean));
    }
    $('measurePair').disabled=working||!idle||!allowed||!!lab.result||lab.used>=p.laboratory.runs||
      (solo?files.slice(0,1):files).some(f=>!f||f.size<12||f.size>p.instruments.megabytes*1e6);
    $('attachPair').disabled=!!solo||!p?.approved||!allowed||state!=='Ready';
    if($('attachPair').disabled)$('attachPair').checked=false;
    $('savePair').disabled=working||saved||!idle;
    text('pairPrivacy',!p?.approved?'Local only. To attach a report set memory access to approved in Edit score.':
      'Only the reviewed report can go to agents. Both files and filenames stay in this tab.');
    const mapping=p?.phrases?p.phrases.beats+' beats · '+(p.phrases.flexible?'flexible':'strict')+' · '+p.phrases.similarity+'% minimum':null;
    text('pairStatus',!allowed?'Enable Taffeta, experiments and comparison in the score.':
      !idle?'Wait for the team to finish.':lab.result?'Review the pending Laboratory result first.':
      (solo?'Mix only · ':'')+(mapping??((p.reference.relative?'Relative position':'Elapsed time')+' · ~'+p.reference.window+' s windows'))+' · '+p.instruments.megabytes+' MB / '+p.instruments.seconds+' s per file · '+lab.used+' of '+p.laboratory.runs+' runs used. One approval uses one run.');
  }
  function stop(){
    deck?.stop();stopCues();
  }
  // Invalidating a previous master must not interrupt a new Session pass.
  function stopCues(){
    spectrum?.stop();
    studio?.dials.cancel?.();
    playTicket++;audio.stop();side=-1;prepared=false;review?.playing(-1,false);master?.playing(-1);
    for(const id of ['listenA','listenB'])$(id).setAttribute('aria-pressed','false');
    text('cueStatus','Select a finding to loop it. Switch A/B at the same playback position.');
  }
  function unload(){
    booth?.clear();
    if($('phraseMap'))$('phraseMap').replaceChildren();highlight=null;
    stop();deck?.clear();review?.clear();cancelAnimationFrame(frame);pair=focus=null;studio?.load(null);saved=false;review?.advise();
    $('pairResults').hidden=true;$('attachPair').checked=false;
    taste?.update();
    $('citations').replaceChildren();previous='';
    for(const id of ['findingList','profileA','profileB','pairReport','cueTitle','pairTimes'])$(id).replaceChildren();
    $('pairGraph').width=$('pairGraph').width;
  }
  function clear(){
    unload();
    for(const [i,id] of ['mixFile','refFile'].entries()){
      files[i]=null;$(id).value='';$(id).nextElementSibling.textContent=i?'Drop reference or choose file':'Drop mix or choose file';
    }
    status();
  }
  function listen(index){
    deck?.stopReview?.();
    const programme=review?.patch?null:master?.song;
    if(index===2&&!review?.patch&&!programme)index=0;
    master?.playing(programme?index:-1);
    const restart=side<0;
    side=index;
    ['listenA','listenB'].forEach((id,i)=>$(id).setAttribute('aria-pressed',String(i===side)));
    const matched=$('matchPair').checked&&Math.min(focus.mix.level,focus.ref.level)>-70;
    const plan=monitor();
    const status=()=>text('cueStatus','Looping '+['A','B',programme?'master':'corrected mix'][side]+' · '+(plan??cueRange(focus)).duration.toFixed(2)+' s · '+($('matchPair').checked&&Math.min(focus.mix.level,focus.ref.level)>-70?'level matched':'original balance'));
    if(restart){
      const ticket=++playTicket;
      text('cueStatus','Preparing cue…');
      audio.start(pair.songs,focus,index,matched,plan,review?.patch,programme).then(()=>{
        if(ticket===playTicket){prepared=true;review?.playing(side,true);status()}
      }).catch(e=>{if(ticket===playTicket){stop();text('cueStatus',e.message)}});
    }else{
      audio.switchTo(index,matched);review?.playing(side,prepared);if(prepared)status();
    }
  }
  function select(row,play,retain=false){
    const old=side;
    stop();if(!retain)review?.select(row);focus=row;studio?.select(row);highlight?.(row);monitor();
    for(const b of $('findingList').children)b.setAttribute('aria-pressed',String(b.dataset.id===row.id));
    for(const [i,id] of ['profileA','profileB'].entries()){
      const cue=i?row.ref:row.mix;
      const active=pair.profiles[i].findIndex(p=>p.at===cue.at);
      Array.from($(id).children).forEach((bar,j)=>bar.classList.toggle('current',active===j||row.slot===6&&j===active+1));
    }
    text('pairTimes',row.slot===6?'Change at A '+clock(row.mix.boundary)+' / B '+clock(row.ref.boundary):
      'A  '+clock(row.mix.at)+'   /   B  '+clock(row.ref.at));
    text('cueTitle',(row.match?row.match+' · ':'')+row.name+' · A '+row.x.toFixed(2)+' / B '+row.y.toFixed(2)+' '+(row.slot===1?'LUFS':row.unit)+
      (row.slot===3?' · Mono '+row.mix.fold.toFixed(1)+' / '+row.ref.fold.toFixed(1)+' dB':''));
    if(play)listen(Math.max(0,old));
  }
  function display(){
    $('pairResults').hidden=false;review?.advise();
    studio?.load(pair,w=>{
      if(review.patch)review.jump(w.phrase);
      else select(w.row,true);
    });
    $('matchPair').checked=context().policy.reference.matched;
    if(translation)settings={...context().policy.translation};
    text('pairReport',pair.report);
    for(const f of pair.rows){
      const b=el('button',''),label=el('span',f.name);
      label.append(el('small','A '+clock(f.mix.boundary??f.mix.at).slice(0,5)+' / B '+clock(f.ref.boundary??f.ref.at).slice(0,5)));
      b.append(label,el('strong',signed(f.delta)+' '+(f.unit.startsWith('%')?'pp':f.unit)));
      b.dataset.id=f.id;b.onclick=()=>select(f,true);$('findingList').append(b);
    }
    pair.profiles.forEach((profile,i)=>{
      const host=$(i?'profileB':'profileA');
      for(const window of profile){
        const bar=el('i','');bar.style.height=Math.max(1,Math.min(100,100+window.level*1.7))+'%';
        bar.title=clock(window.at)+' · '+window.level.toFixed(1)+' LUFS';host.append(bar);
      }
    });
    if($('phraseMap'))highlight=phraseMap($('phraseMap'),pair,clock,select);
    select(pair.rows[0],false);
    deck?.load(pair,files.slice());
    frame=requestAnimationFrame(paint);
  }
  for(const [i,id] of ['mixFile','refFile'].entries()){
    const input=$(id);
    input.onchange=()=>{
      const file=input.files[0];if(!file)return;
      unload();files[i]=file;input.nextElementSibling.textContent=file.name;status();
    };
  }
  $('measurePair').onclick=async()=>{
    if($('measurePair').disabled)return;
    const {score,policy,revision}=context();
    const inputs=spectrum&&!files[1]?files.slice(0,1):files.slice();
    working=true;unload();dialog.querySelector('#pairFiles').inert=true;status();
    $('leavePair').disabled=true;
    try{
      await request('/command',{action:'compare',score,revision,sizes:inputs.map(f=>f.size),confirm:true});
      text('pairStatus','Decoding locally…');
      pair=await compare(inputs,binary,policy,x=>text('pairStatus',(spectrum?'Analysing · ':'Comparing · ')+Math.round(x*100)+'%'));
      pair.analysisPolicy=[policy.reference,policy.instruments,policy.phrases];
      if(!pair.solo)display();
    }catch(e){text('pairStatus',e.message)}
    finally{
      await sync();working=false;$('pairFiles').inert=false;$('leavePair').disabled=false;
      if(pair)status();
      else{
        const issue=$('pairStatus').textContent;
        status();text('pairStatus',issue);
      }
    }
  };
  $('savePair').onclick=async()=>{
    const {score,revision}=context();
    $('savePair').disabled=true;
    try{
      await request('/command',{action:'remember',revision,score,title:'Reference · '+pair.rows[0].id.split('-')[0],body:pair.report,share:false,kind:'conclusion'});
      await sync();saved=true;text('pairStatus','Report saved in Discoveries. Audio remains in this tab.');
    }catch(e){text('pairStatus',e.message);$('savePair').disabled=false}
  };
  $('listenA').onclick=()=>listen(0);$('listenB').onclick=()=>listen(1);
  $('matchPair').onchange=()=>{if(side>=0)listen(side)};
  if(spectrum)$('spRelease').onclick=clear;
  $('stopPair').onclick=stop;$('releasePair').onclick=clear;
  $('leavePair').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(working)e.preventDefault()};
  dialog.onclose=()=>{booth?.close();cancelAnimationFrame(frame);stop()};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  function open(row){
    status();dialog.showModal();booth?.update();taste?.update();
    if(pair&&!pair.solo){cancelAnimationFrame(frame);frame=requestAnimationFrame(paint)}
    if(row)select(row,true);
  }
  $('compare').onclick=()=>open();
  return {
    attach(cmd){
      if(!pair||pair.solo||!$('attachPair').checked||$('attachPair').disabled)return;
      cmd.comparison=pair.report;
      $('details').textContent+='\n\nComparison sent to every participating provider\n'+pair.report;
    },
    update(output,author){
      const {state,policy}=context();
      if(state!=='Ready'||!policy?.approved||!policy.reference.permit)$('attachPair').checked=false;
      const rows=pair?.rows.filter(f=>output?.includes('['+f.id+']'))??[];
      const limits=review&&policy?.approved&&policy.reference.permit&&policy.instruments.taffeta&&policy.reasoning.experiments?
        policy.correction:null;
      deck?.updateReview?.();booth?.update();taste?.update();
      const scope=JSON.stringify([limits,policy?.mastering,policy?.automation,policy?.precision,curve&&policy?.correction]);
      if(review&&scope!==reviewPolicy){
        if(review.patch)stop();
        review.clear();reviewPolicy=scope;
        if(pair&&!pair.solo&&deck){deck.clear();if(policy?.reference.permit)deck.load(pair,files.slice())}
      }
      const key=review?JSON.stringify([author,output,scope,rows.map(f=>f.id)]):rows.map(f=>f.id).join(',');
      if(key===previous)return;
      previous=key;
      $('citations').replaceChildren(...rows.map(f=>{
        const b=el('button','▶ '+f.name+' '+clock(f.mix.boundary??f.mix.at).slice(0,5));b.onclick=()=>open(f);return b;
      }));
      if(limits&&rows.length)
        $('citations').append(...review.links(output,rows,limits,author));
    }
  };
}
