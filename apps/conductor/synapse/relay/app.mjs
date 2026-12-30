import {makeSynapse,Timeline} from '../model.mjs';
import {stage} from '../stage.mjs';
import {phases} from './providers.mjs';

const $=id=>document.getElementById(id);
const set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
const token=location.hash.slice(1);
if(token)history.replaceState(null,'','/');
const trace=new Timeline(),buttons=new Map(),drafts=new Map();
let agents=[],selected='',routing=false,online=false,busy=false,pending,dirty=true;
let still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const chosen=()=>agents.find(w=>w.name===selected);
const label=w=>w.state==='Running'?phases[w.phase]:w.state;
const save=(name,text)=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
function select(name){
  if(!name||!online||busy||pending)return;
  if(routing&&name!==selected){
    const dest=agents.find(a=>a.name===name);
    if(dest?.state!=='Idle')return set('notice','Choose an idle agent.');
    confirmAction('redirect',dest);
    return;
  }
  selected=name;$('brief').value=drafts.get(name)??'';
  set('notice','');render();
}
function render(){
  dirty=true;
  const w=chosen();
  $('station').hidden=!w;
  $('station').inert=busy||!online;
  $('pool').inert=busy||!online;
  if(!w)return;
  const idle=w.state==='Idle',done=w.state==='Done',failed=w.state==='Failed';
  if(done||idle)routing=false;
  for(const a of agents){
    let b=buttons.get(a.name);
    if(!b){
      b=document.createElement('button');b.append(a.name,document.createElement('small'));
      b.onclick=()=>select(a.name);buttons.set(a.name,b);$('pool').append(b);
    }
    b.lastChild.textContent=label(a)+(a.id?' · #'+a.id:'');
    b.setAttribute('aria-pressed',String(w===a));
    b.disabled=routing&&a!==w&&a.state!=='Idle';
  }
  set('operator',selected);set('provider',w.label);set('state',label(w)+(w.state==='Running'?' · '+Math.floor(w.progress*100)+'%':''));
  set('title',routing?'Choose destination':'Agent network');
  set('count',agents.length+' REGISTERED');
  $('progress').value=w.progress;
  $('compose').hidden=!idle;$('finished').hidden=!done;$('actions').hidden=idle||done;
  $('assign').disabled=!$('brief').value.trim();
  $('pause').hidden=w.state!=='Running'||w.phase>=2;
  $('resume').hidden=!failed&&w.state!=='Paused';
  set('resume',failed?'Retry step':'Resume');
  $('redirect').disabled=!agents.some(a=>a.state==='Idle');
  set('redirect',routing?'Stop redirecting':'Redirect task');
  set('result',w.result??'');
  set('hint',routing?'Click an idle node to choose the receiving provider.':
    failed?'Step failed. Check the provider configuration and availability. Retry may incur charges.':
    w.state==='Pausing'?'The current call will finish before pausing.':
    idle?'':done?'Save this result before clearing it.':
    'Task #'+w.id+' · '+w.phase+' of 3 steps complete');
  const row=trace.rows.at(-1);
  set('latest',row.agent+' / '+row.summary);
  set('sourceTrace',agents.filter(a=>['Running','Pausing'].includes(a.state)).length+' running · '+agents.filter(a=>a.state==='Paused').length+' paused');
}
function confirmAction(action,dest){
  const w=chosen();
  const cmd={action,agent:w.name,revision:w.revision};
  const who=(dest??w).name+' · '+(dest??w).label;
  const questions={
    assign:['Assign to '+w.name+'?','Send the brief to '+who+' for up to three model calls.'],
    redirect:['Move task #'+w.id+'?','Send the original brief and completed steps to '+who+'. Any unfinished step restarts. The previous call may still be billed.'],
    cancel:['Cancel task #'+w.id+'?','Discard its checkpoints and request cancellation. An upstream call may still finish or incur charges.'],
    release:['Clear result?','The result will be removed from this session.'],
    resume:['Continue task #'+w.id+'?','Send the next step to '+who+'. Provider charges may apply.']
  };
  if(dest)Object.assign(cmd,{target:dest.name,targetRevision:dest.revision});
  if(action==='assign')cmd.prompt=$('brief').value;
  if(action==='pause')return submit(cmd);
  pending=cmd;
  set('question',questions[action][0]);set('details',questions[action][1]);$('confirm').showModal();
}
async function request(path,command){
  const res=await fetch(path,{headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    method:command?'POST':'GET',body:command?JSON.stringify(command):undefined,
    redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!res.ok)throw Error(res.status===409?'State changed. Review the agent and try again.':'Reconnect using the private URL printed by Relay.');
  return res.json();
}
let generation=0,base=0;
async function sync(){
  const id=++generation;
  try{
    const {workers,rows}=await request('/state?from='+trace.rows.length);
    if(id!==generation)return;
    for(const row of rows)trace.add(row);
    if(rows.length)base=performance.now()-trace.end;
    agents=workers;
    selected||=agents[0].name;
    if(!online)set('notice','');
    online=true;set('mode','RELAY CONNECTED');render();
  }catch(e){
    if(id!==generation)return;
    online=false;set('mode','OFFLINE');set('notice',e.message);render();
  }
}
async function submit(cmd){
  busy=true;routing=false;generation++;render();
  try{
    await request('/command',cmd);
    if(cmd.action==='assign'){drafts.delete(cmd.agent);$('brief').value=''}
    if(cmd.target){selected=cmd.target;$('brief').value=drafts.get(selected)??''}
    set('notice','');
  }catch(e){set('notice',e.message)}
  finally{await sync();busy=false;render()}
}
async function boot(){
  if(!/^[a-f0-9]{64}$/.test(token))throw Error('Use the private URL printed by node synapse/relay/server.mjs');
  const engine=await makeSynapse(Uint8Array.from(atob(WASM),c=>c.charCodeAt(0)));
  const plan=engine.compile(SCORE),draw=stage($('space'),engine,select);
  for(const action of ['assign','pause','resume','cancel','release'])$(action).onclick=()=>confirmAction(action);
  $('brief').oninput=()=>{drafts.set(selected,$('brief').value);$('assign').disabled=!$('brief').value.trim()};
  $('redirect').onclick=()=>{routing=!routing;render()};
  $('confirm').onclose=()=>{pending=null};
  $('back').onclick=()=>$('confirm').close();
  $('accept').onclick=()=>{const cmd=pending;$('confirm').close();submit(cmd)};
  $('download').onclick=()=>save('Result-'+chosen().id+'.txt',chosen().result);
  $('save').onclick=()=>save('Relay.jsonl',trace.serialize());
  const motion=()=>{set('still',still?'Still on':'Still');dirty=true};
  $('still').onclick=()=>{still=!still;motion()};motion();
  new ResizeObserver(()=>dirty=true).observe($('view'));
  let last=-1;
  function paint(now){
    if(agents.length&&(dirty||!still&&now-last>=33)){
      const at=Math.max(trace.end,now-base),nodes=trace.snapshot(at);
      nodes.forEach((n,i)=>{n.status=label(agents[i]);n.progress=agents[i].progress});
      draw(nodes,plan,at,1,selected,still);dirty=false;last=now;
    }
    requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
  async function poll(){if(!busy)await sync();setTimeout(poll,online?400:2500)}
  poll();
}
boot().catch(e=>{set('mode','OFFLINE');set('notice',e.message)});
