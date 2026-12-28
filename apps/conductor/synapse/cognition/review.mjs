import {assess} from './intelligence.mjs';
const $=id=>document.getElementById(id);
const set=(id,value)=>$(id).textContent=value;
export function explain(host,check,policy){
  const title=document.createElement('strong');
  title.textContent='Confidence '+check.confidence+' / 100 · '+(check.confidence<policy.confidence?'Below recall floor':'Meets recall floor');
  host.replaceChildren(title,check.breakdown);
  for(const conflict of check.conflicts){
    const div=document.createElement('div');
    div.className='flag';
    div.textContent='Possible conflict · '+conflict.title+'\n'+conflict.reason+'\n'+conflict.body;
    host.append(div);
  }
}
export function inbox({context,request,sync,loadNotes}){
  let active,check,revision,working=false;
  function update(){
    const {proposals,state}=context();
    $('review').hidden=!proposals.length;
    $('review').disabled=['Running','Paused'].includes(state);
    set('review','Review discoveries · '+proposals.length);
  }
  function permission(){
    const {policy}=context();
    $('approve').disabled=working||check.unavailable||!!check.conflicts.length&&(policy.cognition.block||!$('ack').checked);
    $('reject').disabled=working;
  }
  async function show(id){
    const notes=await loadNotes();
    const {proposals,policy}=context();
    if(!proposals.length){$('inbox').close();return}
    revision=context().revision;
    active=proposals.find(p=>p.id===id)??proposals[0];
    $('pendingList').replaceChildren(...proposals.map(p=>{
      const b=document.createElement('button');b.textContent=p.title;
      b.setAttribute('aria-pressed',String(p===active));
      b.onclick=()=>open(p.id);return b;
    }));
    set('claimTitle',active.title);set('claim',active.body);
    set('attribution',active.origin);set('evidence',active.quote);
    if(REASONING){
      const root=notes.find(n=>n.id===active.target);
      set('relation',active.kind.toUpperCase()+(active.target?' → '+(root?.title??'Conclusion unavailable'):'')+
        (active.kind==='experiment'?' · Plan only':''));
    }
    check=assess(active,notes);
    check.unavailable=!!active.target&&!notes.some(n=>n.id===active.target);
    explain($('judgement'),check,policy.cognition);
    $('risk').hidden=!check.conflicts.length||policy.cognition.block;
    $('eligible').hidden=!policy.approved||REASONING&&active.kind!=='conclusion';
    $('ack').checked=$('mayShare').checked=false;
    set('reviewStatus',check.conflicts.length&&policy.cognition.block?
      'The score blocks approval while conflicts exist.':'Approval saves this note for '+policy.days+' days. Confidence is a heuristic, not a probability.');
    if(!$('inbox').open)$('inbox').showModal();
  }
  async function open(id,decision){
    if(working)return;
    working=true;$('inbox').inert=true;
    try{
      if(decision){
        await request('/command',{action:decision,id:active.id,revision,
          acknowledge:$('ack').checked?check.conflicts.map(c=>c.id):[],share:$('mayShare').checked});
        await sync();
      }
      await show(id);
    }catch(e){set($('inbox').open?'reviewStatus':'notice',e.message+' Check capacity or refresh the review.')}
    finally{working=false;$('inbox').inert=false;if(check)permission()}
  }
  $('review').onclick=()=>open();
  $('ack').onchange=permission;
  $('approve').onclick=()=>open(null,'approve');
  $('reject').onclick=()=>open(null,'reject');
  $('leaveInbox').onclick=()=>$('inbox').close();
  return update;
}
