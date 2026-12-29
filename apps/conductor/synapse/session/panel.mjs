import {sessionCompiler,score} from './score.mjs';
import {proposals} from './agents.mjs';
import {vault} from './vault.mjs';
import {fingerprint,journal} from './journal.mjs';
import {transport} from './transport.mjs';
import {surface,defaults} from './surface.mjs';
import {sections,stage,sessionReader} from './timeline.mjs';

const $=id=>document.getElementById('session'+id);
const status=text=>$('Status').textContent=text;
function isolate(){
  const nodes=[];
  for(let el=$('Panel');el.id!=='reference';el=el.parentElement){
    for(const child of el.parentElement.children)if(child!==el&&!child.inert)nodes.push(child);
  }
  for(const child of nodes)child.inert=true;
  return ()=>{for(const child of nodes)child.inert=false};
}

export async function prepare(bytes,token){
  const parse=await sessionCompiler(bytes),store=vault(token);
  const comp=COUNTERTAKE?(await import('../countertake/panel.mjs')).counterPanel:COMP?(await import('../comp/panel.mjs')).compPanel:null;
  const competition=JUDGEMENT?await (await import('../judgement/panel.mjs')).prepareJudgement(bytes):null;
  return options=>panel({...options,parse,store,comp,competition});
}
function panel({parse,store,stop,context,taste,approve,comp,competition,request,sync}){
  const code=$('Code'),list=$('Takes'),ideas=$('Ideas');
  let project,pass,busy=false,approved=false,dirty=false,heard=false;
  let take,original,origin,undo,cursor=0;
  const desk=surface(turn,seek);
  const arranger=comp?.({store,context,task,compile,save:saveMaster,project:()=>project,
    competition,request,sync,stop,
    tryTake(t,id){undo=take;origin=id;original=t;show(t,'Judgement · unsaved performance · play and review before approval')},
    cursor:()=>cursor,audition:preview=>start(false,false,preview)});
  function compile(text){
    const t=parse(text,context().policy.correction),{song}=project;
    if(t.events.length>1000000)throw Error('Session supports one million events per take.');
    if(t.rate!==song.rate||t.frames!==song.frames)throw Error('Use a performance with the same mix rate and length.');
    if(t.base.hz>=t.rate/2||t.events.some(e=>e.key==='hz'&&e.value>=t.rate/2))
      throw Error('Keep EQ below half the mix sample rate.');
    return t;
  }
  function knobs(){
    if(!take)return;
    const values=sessionReader({take,sections:[]})(cursor).direct;
    desk.knobs(values,busy||dirty||approved||!!pass&&!pass.record);
  }
  function updateAsk(){
    const held=take&&taste?.enabled&&context().policy?.context&&
      (take.base.gain||take.base.ratio!==1||take.base.spread!==100);
    $('Ask').disabled=busy||!!pass||approved||dirty||(!take?.events.length&&!held);
  }
  function controls(){
    const waiting=busy||!!pass,locked=waiting||dirty||approved,empty=!list.value;
    arranger?.lock(locked);
    for(const id of ['Takes','Load','Remove'])$(id).disabled=locked||empty;
    const pinned=!!list.selectedOptions[0]?.dataset.pinned;
    $('Remove').disabled||=pinned;
    $('Remove').title=pinned?'Protected by a saved comp':'Remove the selected take';
    for(const id of ['Import','Restore','Ask','Resume','Undo','Save'])$(id).disabled=locked;
    $('Undo').disabled||=!undo;
    $('Restore').disabled||=!original;
    updateAsk();
    $('Play').disabled=$('Download').disabled=waiting||dirty;
    $('Record').disabled=waiting||dirty||!project?.key;
    $('Save').disabled||=!project?.key;
    $('Resume').disabled||=!project?.key||!cursor;
    $('Stop').disabled=!pass||busy;
    $('Seek').disabled=$('Home').disabled=waiting;
    $('Record').setAttribute('aria-pressed',String(!!pass?.record));
    $('Play').setAttribute('aria-pressed',String(!!pass&&!pass.record));
    $('Approve').disabled=waiting||dirty||!heard;
    $('Approve').textContent=approved?'Revoke stage':'Approve for master';
    $('Apply').disabled=$('Reset').disabled=waiting||approved||!dirty;
    code.readOnly=waiting||approved;
    $('Hint').textContent=approved?'On master bus · recording a new take revokes this stage.':
      dirty?'Apply or discard text changes first.':
      pass?.record?'Audio stays in this tab. Moves save locally every 250 ms.':
      'Record from zero or punch in at the cursor. Each pass saves a new local take.';
    knobs();
  }
  function revoke(){
    if(approved){approved=false;approve(null)}
  }
  function show(t,message,position=0){
    revoke();heard=dirty=false;take=t;
    cursor=Math.max(0,Math.min(position,t.frames-1));
    code.value=score(t);
    ideas.replaceChildren();
    desk.bind(t,project.sections,context().policy.correction);desk.position(cursor);
    controls();status(message);
  }
  function change(t,message){
    const next=compile(score(t));
    undo=take;show(next,message,cursor);
  }
  function seek(frame){
    if(!project||busy||pass)return;
    cursor=frame;desk.position(frame);controls();
  }
  function turn(key,value){
    if(busy||dirty||approved)return;
    if(pass){
      if(!pass.record)return;
      if(take.events.length>=1000000){finish('One million events reached · save a new version');return}
      const frame=project.audio.frame();
      if(frame===null||frame>=take.frames)return;
      const move={key,value,frame};
      take.events.push(move);project.audio.move(move);
      desk.add();return;
    }
    if(!take.events.length&&!cursor){
      change({...take,base:{...take.base,[key]:value}},'Starting controls · ready to record');
      return;
    }
    // Insert after existing same-frame moves, so the edit wins on playback.
    const events=take.events.slice(),i=events.findIndex(e=>e.frame>cursor);
    const at=i===-1?events.length:i;
    if(events[at-1]?.frame===cursor&&events[at-1].key===key)
      events[at-1]={key,value,frame:cursor};
    else events.splice(at,0,{key,value,frame:cursor});
    change({...take,events},'Point added · save a copy to keep edits');
  }
  async function refresh(p,id){
    const rows=await store.list(p.key);
    if(project!==p)return;
    arranger?.library(rows);
    list.replaceChildren(...rows.map((row,i)=>{
      const time=new Date(row.created).toLocaleTimeString();
      const label=row.complete?(row.recipeVersion===2?'Countertake ':row.comp?'Comp ':'Take ')+(rows.length-i):'Interrupted';
      const item=new Option(label+' · '+row.count+' moves · '+time,row.id);
      if(row.pinned)item.dataset.pinned='yes';
      return item;
    }));
    if(!rows.length)list.add(new Option('No saved takes',''));
    if(id&&rows.some(row=>row.id===id))list.value=id;
    return rows.length;
  }
  list.onchange=controls;
  async function saveMaster(p,master,recipe){
    const log=await journal(store,p.key,master,null,checkpoint(p));
    await log.seal(master.frames,recipe);
    if(project!==p)return;
    await refresh(p,log.id);
    if(project!==p)return;
    undo=take;origin=log.id;original=master;
    show(master,(recipe.version===2?'Saved Countertake':'Saved comp')+' · audition before approval');
  }
  async function task(fn){
    if(!project||busy||pass)return;
    const p=project;
    busy=true;controls();
    try{await fn(p)}catch(e){if(project===p)status(e.message)}
    finally{if(project===p){busy=false;controls()}}
  }
  function checkpoint(p){
    return (count,error)=>{
      if(project===p)$('Durable').textContent=error?'Write failed · '+error.message:count+' saved';
    };
  }
  async function start(record,punch=false,preview=null){
    if(!project||pass||busy||dirty)return;
    stop();
    const p=project,from=preview?.from??(record&&!punch?0:cursor);
    const candidate=record?{...take,base:{...take.base},events:take.events.filter(e=>e.frame<from)}:take;
    const run=pass={record,from,preview,previous:cursor,unlock:isolate(),project:p};
    busy=true;controls();status('Opening audio…');
    try{
      await p.audio.ready();
      if(pass!==run)return;
      if(record){
        run.log=await journal(store,p.key,candidate,origin,checkpoint(p));
        if(pass!==run)return;
        revoke();
        if(pass!==run)return;
        undo=null;heard=false;take=candidate;
        $('Durable').textContent='0 saved';ideas.replaceChildren();
        desk.bind(take,p.sections,context().policy.correction);
        run.timer=setInterval(()=>run.log.flush(),250);
      }
      const playing=preview?.take??take;
      if(preview)desk.bind(playing,p.sections,context().policy.correction);
      const read=sessionReader({take:playing,sections:p.sections});
      busy=false;controls();
      let last=-Infinity;
      p.audio.play(playing,p.sections,from,frame=>{
        if(frame-last<take.rate/30)return;
        last=frame;cursor=frame;
        desk.position(frame);desk.knobs(read(frame).direct,!record);
      },error=>finish(error),preview?.to);
      status(preview?preview.label:record?'Recording · full track':'Playing · full track');
    }catch(e){if(pass===run)finish(e.message)}
  }
  async function finish(interruption){
    if(!pass)return;
    const run=pass,p=run.project;
    pass=null;
    clearInterval(run.timer);
    const end=p.audio.frame();
    p.audio.stop();run.unlock();
    busy=false;
    if(run.preview){
      desk.bind(take,p.sections,context().policy.correction);
      seek(run.previous);
      status(interruption||'Preview ended · editor unchanged');return;
    }
    if(end===null){controls();status(interruption||'Stopped');return}
    if(!run.record){
      if(!interruption&&end-run.from>=Math.min(.35*take.rate,take.frames))heard=true;
      seek(run.from);status(interruption||(heard?'Reviewed · ready for approval':'Play at least 350 ms to review'));
      return;
    }
    busy=true;origin=run.log.id;
    original=compile(score(take));
    show(original,'Saving performance…');
    try{
      if(interruption)await run.log.flush();
      else await run.log.seal(end);
      await refresh(p,run.log.id);
      if(project===p)status(interruption||'Saved · '+original.events.length+' moves · '+(end/original.rate).toFixed(2)+' s recorded');
    }catch(e){
      if(project===p)status('Save incomplete · download .mleko now · '+e.message);
    }finally{
      if(project===p){busy=false;controls()}
    }
  }
  $('Record').onclick=()=>start(true);
  $('Resume').onclick=()=>start(true,true);
  $('Play').onclick=()=>start(false);
  $('Stop').onclick=()=>finish();
  $('Load').onclick=()=>task(async p=>{
    const row=await store.load(list.value);
    if(project!==p)return;
    if(row.pairId!==p.key)throw Error('Take belongs to a different comparison.');
    original=compile(score({...row.header,events:row.events}));
    origin=row.id;undo=null;
    $('Durable').textContent=row.count+' saved';
    show(original,row.complete?'Loaded original':'Recovered · punch in to continue in a new take',row.complete?0:row.recordedFrames);
    if(row.recipe)await arranger?.restore(p,row.recipe);
  });
  $('Remove').onclick=()=>task(async p=>{
    const id=list.value;
    if(!confirm('Delete this local take permanently?'))return;
    await store.remove(id);
    if(project!==p)return;
    if(origin===id){origin=null;original=null;$('Durable').textContent=''}
    await refresh(p);
    if(project===p)status('Stored take deleted · editor unchanged');
  });
  $('Save').onclick=()=>task(async p=>{
    const snapshot=take;
    const log=await journal(store,p.key,snapshot,origin,checkpoint(p));
    await log.seal(snapshot.frames);
    await refresh(p,log.id);
    if(project===p){origin=log.id;original=snapshot;status('Saved copy · earlier takes retained')}
  });
  $('Ask').onclick=async()=>{
    ideas.replaceChildren();
    const source=take,p=project;
    const ready=()=>source===take&&p===project&&!busy&&!pass&&!approved&&!dirty;
    const options=proposals(source,p.pair,context().policy);
    const idea=taste?.enabled?await taste.suggest(source):null;
    if(!ready())return;
    if(idea)options.unshift(idea);
    ideas.replaceChildren();
    for(const item of options){
      const row=document.createElement('div'),button=document.createElement('button');
      if(item===idea)row.dataset.taste='suggestion';
      button.textContent='Try '+item.name;
      button.onclick=async()=>{
        if(item===idea&&!await taste.valid(item))return;
        if(ready())change(item.take,item.name+' · preview before approval');
      };
      row.append(button,item.reason);ideas.append(row);
    }
    status(options.length?'Local proposals · original unchanged':'No distinct change suggested');
  };
  $('Restore').onclick=()=>{undo=take;show(original,'Restored original')};
  $('Undo').onclick=()=>{const prev=undo;undo=null;show(prev,'Undone',cursor)};
  code.oninput=()=>{dirty=true;ideas.replaceChildren();controls()};
  $('Apply').onclick=()=>{
    try{const next=compile(code.value);undo=take;show(next,'Score applied',cursor)}
    catch(e){status(e.message)}
  };
  $('Reset').onclick=()=>{dirty=false;code.value=score(take);controls();status('Text reset')};
  $('Import').onclick=()=>$('File').click();
  $('File').onchange=()=>task(async p=>{
    const file=$('File').files[0];$('File').value='';
    if(!file)return;
    if(file.size>48*1024*1024)throw Error('File exceeds 48 MiB.');
    const text=await file.text();
    if(project===p){const t=compile(text);origin=null;original=t;undo=take;show(t,'Imported · save a copy for recovery')}
  });
  $('Download').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([score(take)+'\n'],{type:'text/plain'}));
    a.download='Performance.mleko';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  $('Approve').onclick=()=>{
    if(approved){revoke();status('Removed from master bus')}
    else if(heard&&!pass&&!dirty){
      approved=true;ideas.replaceChildren();
      approve({key:crypto.randomUUID(),patch:stage(take,project.sections),row:{name:'Full track'},author:'Session'});
      status('Approved · render on the master bus');
    }
    controls();
  };
  function clear(){
    finish('Interrupted · reload the saved prefix');
    project?.audio.close();project=null;busy=false;revoke();
    take=original=undo=origin=null;code.value='';list.replaceChildren();ideas.replaceChildren();
    arranger?.clear();desk.clear();$('Panel').hidden=true;$('Durable').textContent='';
  }
  return {clear,updateAsk,stop(){arranger?.review?.stop();return finish('Interrupted · reload the saved prefix')},
    judgement:()=>arranger?.review?.results(),inspect:(index,cue)=>arranger?.review?.inspect(index,cue),pending:()=>busy||!!pass||dirty,
    stopReview:()=>arranger?.review?.stop(),updateReview:()=>arranger?.review?.update(),
    time:()=>pass?pass.project.audio.frame()/pass.project.song.rate:null,
    async load(pair,files){
      const policy=context().policy,song=pair.songs[0];
      if(!policy?.reference.permit||!policy.instruments.taffeta||!policy.reasoning.experiments)return;
      if(song.rate>192000){
        $('Panel').hidden=false;$('Grid').hidden=true;$('Edit').hidden=true;
        status('Full-track recording supports rates through 192 kHz.');
        return;
      }
      $('Grid').hidden=false;$('Edit').hidden=false;
      const p=project={song,pair,audio:transport(song),sections:sections(pair,policy)};
      $('Panel').hidden=false;busy=true;
      show({rate:song.rate,frames:song.frames,base:{...defaults},events:[]},'Finding local takes…');
      try{
        p.key=await fingerprint(files);
        if(project!==p)return;
        const count=await refresh(p);
        if(project===p)status(count?count+' saved takes · select and load':'Ready · five live controls');
      }catch(e){if(project===p)status(e.message)}
      finally{if(project===p){busy=false;controls()}}
    }};
}
