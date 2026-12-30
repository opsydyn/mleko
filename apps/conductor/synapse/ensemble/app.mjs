import {reference} from '../reference/view.mjs';
import {library} from '../memory/library.mjs';
import {makeSynapse,Timeline} from '../model.mjs';
import {stage} from '../stage.mjs';
import {compiler} from './compiler.mjs';
const $=id=>document.getElementById(id);
const set=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
const token=location.hash.slice(1);
if(token)history.replaceState(null,'','/');
const save=(name,text)=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
let data,compile,plan,trace,selected,online=false,busy=false,pending,dirty=true;
let memory,comparison,studio;
const product=SPECTRUM?'Spectrum':DISCERN?'Discern':CONTEXT?'Context':TASTE?'Taste':BLINDFOLD?'Blindfold':JUDGEMENT?'Judgement':COUNTERTAKE?'Countertake':COMP?'Comp':SESSION?'Session':TOUCH?'Touch':STUDIO?'Studio':PRECISION?'Precision':ADAPTIVE?'Adaptive':MASTERING?'Mastering':CORRECTION?'Correction':TRANSLATION?'Translation':ALIGNMENT?'Alignment':REFERENCE?'Reference':INSTRUMENTS?'Instruments':LABORATORY?'Laboratory':REASONING?'Reasoning':COGNITION?'Cognition':MEMORY?'Memory':AUTONOMY?'Autonomy':'Ensemble';
let score=ENSEMBLE,base=0,generation=0,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const ready=()=>data.state==='Ready';
const agent=i=>data.agents[i-1];
const tasks=()=>ready()?plan?.tasks??[]:data.tasks;
const current=()=>tasks().find(t=>t.id===selected);
const routes=t=>t.routes.map(i=>agent(i).name).join(' → ');
const nodes=new Map();
function preview(){
  plan=null;
  try{
    plan=compile(score,data.agents.length);
    for(const t of plan.tasks)Object.assign(t,{name:t.role+' '+t.id,state:'Planned',slot:t.routes[0],progress:0});
    set('notice','');
  }catch(e){set('notice',e.message+' · Edit score to continue.')}
}
function render(){
  dirty=true;
  const setup=ready(),running=data.state==='Running',paused=data.state==='Paused';
  const list=tasks();
  if(!current())selected=list.at(-1)?.id;
  const t=current();
  set('mode',online?(setup?'SCORE PREVIEW':data.state.toUpperCase()):'OFFLINE');
  set('title',setup?(AUTONOMY?'Team permissions':'Shared objective'):data.state==='Done'?'Delivery ready':AUTONOMY?'Planning round '+data.round:'Collaboration');
  set('count',list.length+(setup&&AUTONOMY?' SLOTS':' TASKS'));
  set('sourceTrace',setup?(plan?'Up to '+plan.budget+' calls · '+plan.seconds+'s per attempt':'Check score'):
    data.calls+' calls · '+list.filter(t=>t.state==='Done').length+' of '+list.length+' complete');
  set('latest',setup?'Select a task to inspect its inputs and routing.':paused?'In-flight calls may finish. New work is paused.':trace.rows.at(-1)?.summary??'');
  if(AUTONOMY){
    const rules=setup?plan:data.limits;
    if(rules){
      set('sourceTrace',(data.spent??0)+' / '+rules.credits+' credits · '+data.calls+' / '+rules.budget+' calls · '+data.round+' / '+rules.iterations+' rounds');
      set('latest',setup?'Choose a slot to inspect its permission and cost.':paused?'New work is paused.':data.reason||trace.rows.at(-1)?.summary||'');
      if(!setup)set('notice',data.state==='Failed'?'Run stopped · '+(data.reason||'Provider failure. No further work will run.'):data.reason||'');
    }
  }
  $('console').inert=busy||!online;
  $('edit').disabled=!setup||!online||busy;
  $('compose').hidden=!setup;
  $('actions').hidden=setup;
  $('pause').hidden=!running;$('resume').hidden=!paused;
  $('cancel').hidden=!running&&!paused;
  $('clear').hidden=running||paused;
  $('save').disabled=setup;
  $('ledger').hidden=!AUTONOMY||setup;
  $('start').disabled=!plan||!$('brief').value.trim();
  $('station').hidden=!t;
  for(const [id,b] of nodes)if(!list.some(t=>t.id===id)){b.remove();nodes.delete(id)}
  for(const item of list){
    let b=nodes.get(item.id);
    if(!b){
      b=document.createElement('button');b.append(document.createElement('span'),document.createElement('small'));
      b.onclick=()=>{selected=item.id;render()};
      nodes.set(item.id,b);$('pool').append(b);
    }
    b.firstChild.textContent=item.name;
    b.lastChild.textContent=setup?agent(item.slot).name:item.state;
    b.setAttribute('aria-pressed',String(selected===item.id));
  }
  memory?.update();comparison?.update(t?.output,t&&agent(t.slot).name+' · '+t.name);
  studio?.task(t);
  if(!t)return;
  set('operator',t.name);set('state',t.state);
  set('provider',agent(t.slot).name+' · '+agent(t.slot).label);
  set('assignment',t.instruction);
  set('hint',AUTONOMY&&setup?'Permission applies only to slot '+t.slot:
    (AUTONOMY?t.cost+' credits · ':'')+(t.deps.length?'Inputs · '+t.deps.join(', '):'Independent task')+
    (t.routes.length>1?(t.slot===t.routes[1]?' · Rerouted from '+agent(t.routes[0]).name:' · Fallback '+agent(t.routes[1]).name):'')+
    (t.impact?' · '+t.impact+' downstream':'')+(t.waiting?' · Waiting for '+t.waiting:''));
  $('progress').value=t.progress;
  $('result').hidden=$('download').hidden=!t.output;
  set('result',t.output??'');
}
async function request(path,cmd){
  const res=await fetch(path,{headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    method:cmd?'POST':'GET',body:cmd?JSON.stringify(cmd):undefined,redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!res.ok)throw Error(res.status===409?'State changed or score rejected. Check the current plan.':'Reconnect using the private server link.');
  return res.json();
}
// A background poll must not invalidate an explicit post-command refresh.
let refreshing=0;
async function sync(){
  refreshing++;
  const id=++generation;
  try{
    const next=await request('/state?from=0');
    if(id!==generation)return;
    const reset=!data||data.state!==next.state;
    if(!trace||reset||trace.rows.length!==next.rows.length){
      trace=new Timeline();
      for(const row of next.rows)trace.add(row);
      base=performance.now()-trace.end;
    }
    data=next;
    if(reset)memory?.reset();
    if(!online)set('notice','');
    online=true;
    if(ready()&&(reset||!plan))preview();
    if(reset&&(ready()||data.state==='Done'))selected=undefined;
    render();
  }catch(e){
    if(id!==generation)return;
    online=false;
    set('notice',e.message);set('mode','OFFLINE');$('console').inert=true;
  }finally{refreshing--}
}
async function submit(cmd){
  busy=true;generation++;render();
  try{await request('/command',cmd);set('notice','')}
  catch(e){set('notice',e.message)}
  finally{await sync();busy=false;render()}
}
function action(action){
  const cmd={action,revision:data.revision};
  if(action==='pause'||action==='resume')return submit(cmd);
  if(action==='start'){
    Object.assign(cmd,{score,objective:$('brief').value});
    const providers=[...new Set(plan.tasks.flatMap(t=>t.routes))].map(i=>agent(i).name+' · '+agent(i).label);
    set('question','Start up to '+plan.budget+' provider calls?');
    if(AUTONOMY){
      set('details','Automatic delegation for up to '+plan.iterations+' rounds and '+plan.credits+' fixed credits. Credits are scheduling units. Actual provider charges can differ. Each approved slot can receive the objective. '+
        (plan.team?'Planners see prior drafts. Workers can receive earlier drafts as inputs.':'Workers receive no peer inputs. Planners receive only prior task IDs and slots.')+
        ' Review and Final receive all drafts. No requests outside these permissions.\n\n'+
        plan.tasks.map(t=>t.role+' · '+agent(t.routes[0]).name+' · '+t.cost+' credits · '+agent(t.routes[0]).label).join('\n'));
    }else set('details','Each task sends the objective, assignment and its declared inputs to the listed agents. A failure or timeout automatically sends that task to its fallback. Provider charges may apply.\n\n'+
      plan.tasks.map(t=>t.name+' · '+routes(t)+' · inputs '+(t.deps.join(', ')||'none')).join('\n')+'\n\n'+providers.join('\n'));
  }else{
    set('question',action==='clear'?'Discard all results?':'Cancel remaining work?');
    set('details',action==='clear'?'Save outputs and activity first. Unreviewed proposals will be discarded.':'Running calls will be aborted locally. Providers may still charge for them.');
  }
  if(MEMORY&&action==='start'){
    const notes=memory.selection();
    cmd.memories=notes.map(n=>n.id);
    $('details').textContent+=notes.length?'\n\nThese discoveries go to EVERY selected provider in this run.\n\n'+notes.map(n=>n.title+'\n'+n.body).join('\n\n'):'\n\nNo saved discoveries will be sent.';
  }
  if(action==='start')comparison?.attach(cmd);
  pending=cmd;$('confirm').showModal();
}
async function boot(){
  if(!/^[a-f0-9]{64}$/.test(token))throw Error('Use the private link printed by the server.');
  const bytes=Uint8Array.from(atob(WASM),c=>c.charCodeAt(0));
  compile=await compiler(bytes,AUTONOMY,MEMORY,COGNITION,REASONING,LABORATORY,INSTRUMENTS,REFERENCE,ALIGNMENT,TRANSLATION,CORRECTION,MASTERING,ADAPTIVE,PRECISION,STUDIO,JUDGEMENT,BLINDFOLD,TASTE,CONTEXT,DISCERN,SPECTRUM);
  const engine=await makeSynapse(bytes),palette=engine.compile(SCORE);
  if(MEMORY)memory=library({binary:bytes,engine,palette,request,sync,context:()=>({
    policy:ready()?plan?.memory:data.memory,task:current(),score,ready:ready(),revision:data.revision,attached:data.attached,still,state:data.state,lab:data.lab,proposals:data.proposals
  })});
  const choose=name=>{
    const t=tasks().find(t=>t.name===name);
    if(t){selected=t.id;render()}
  };
  if(STUDIO)studio=(await import('../studio/workstation.mjs')).workstation(engine,choose);
  const session=SESSION?await (await import('../session/panel.mjs')).prepare(bytes,token):null;
  const spectrum=SPECTRUM?await (await import('../spectrum/panel.mjs')).prepareSpectrum(bytes):null;
  const discern=DISCERN?await (await import('../discern/panel.mjs')).prepareDiscern(bytes,spectrum):null;
  const blindfold=BLINDFOLD?await (await import('../blindfold/panel.mjs')).prepareBlindfold(bytes,discern):null;
  const preferences=CONTEXT?await (await import('../context/panel.mjs')).prepareContext(bytes,discern):
    TASTE?await (await import('../taste/panel.mjs')).prepareTaste(bytes):null;
  if(REFERENCE)comparison=reference({studio,session,blindfold,preferences,spectrum,binary:bytes,envelope:compile.envelope,curve:compile.curve,engine,palette,request,sync,context:()=>({
    policy:ready()?plan?.memory:data.memory,score,revision:data.revision,still,state:data.state,lab:data.lab
  })});
  const draw=stage($('space'),engine,choose);
  if(studio)new ResizeObserver(()=>dirty=true).observe($('agentGraph'));
  for(const id of ['start','pause','resume','cancel','clear'])$(id).onclick=()=>action(id);
  $('accept').onclick=()=>{$('confirm').close();submit(pending)};
  $('back').onclick=()=>$('confirm').close();
  $('brief').oninput=render;
  $('download').onclick=()=>save(current().name+'.txt',current().output);
  $('ledger').onclick=()=>{
    const {state,limits,spent,calls,round,reason}=data;
    const records=data.tasks.map(({id,slot,role,round,delegatedBy,deps,attempt,charged=0,state})=>
      ({id,slot,agent:agent(slot).name,role,round,delegatedBy,deps,attempt,charged,state}));
    save('Autonomy-ledger.json',JSON.stringify({state,limits,spent,calls,round,reason,records},null,2));
  };
  $('save').onclick=()=>save(product+'.jsonl',trace.serialize());
  $('edit').onclick=()=>{
    set('slots',data.agents.map((a,i)=>(i+1)+' · '+a.name).join('    '));
    $('code').value=score;set('issue','');$('editor').showModal();
  };
  $('apply').onclick=()=>{
    try{
      compile($('code').value,data.agents.length);
      score=$('code').value;preview();memory?.reset();render();$('editor').close();
    }catch(e){set('issue',e.message)}
  };
  $('close').onclick=()=>$('editor').close();
  $('exportScore').onclick=()=>save(product+'.mleko',$('code').value);
  const motion=()=>{set('still',still?'Still on':'Still');dirty=true};
  $('still').onclick=()=>{still=!still;motion()};motion();
  new ResizeObserver(()=>dirty=true).observe($('view'));
  let last=-1;
  function paint(now){
    if(data&&(dirty||!still&&now-last>=33)){
      const at=Math.max(trace.end,now-base),states=trace.snapshot(at);
      const list=tasks(),order=AUTONOMY?list:[...list].reverse();
      const visual=order.map((t,index)=>{
        const event=states.find(n=>n.agent===t.name);
        return {...event,agent:t.name,index,radial:AUTONOMY,type:event?.type??(t.deps.length?'think':'spawn'),
          age:event?.age??5000,load:0,parent:null,waiting:null,impact:t.state==='Running'&&t.impact>1?t.impact:0,status:agent(t.slot).name,progress:t.progress,
          inputs:[...new Set([...t.deps,t.delegatedBy].filter(Boolean))].map(id=>list[id-1].name),pending:t.deps.filter(id=>list[id-1].state!=='Done').map(id=>list[id-1].name)};
      });
      draw(visual,palette,at,1,current()?.name,still);
      if(studio&&$('reference').open&&!$('pairResults').hidden)studio.draw(visual,palette,at,1,current()?.name,still);
      dirty=false;last=now;
    }
    requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
  async function poll(){if(!busy&&!refreshing)await sync();setTimeout(poll,online?450:2500)}
  poll();
}
$('edit').disabled=true;
boot().catch(e=>{set('mode','OFFLINE');set('notice',e.message)});
