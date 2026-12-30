import {blindKernel} from './kernel.mjs';
import {sources,pinMaster} from './sources.mjs';
import {listeningRoom} from './booth.mjs';
import {stamp} from '../comp/sources.mjs';

const $=name=>document.getElementById('bf'+name);
const hint=text=>$('Hint').textContent=text;
const allowed=(p,state,lab)=>p?.reference.permit&&p.instruments.taffeta&&p.reasoning.experiments&&
  !['Running','Paused'].includes(state)&&!lab.result&&lab.used<p.laboratory.runs;

export async function prepareBlindfold(bytes,discern){
  const kernel=await blindKernel(bytes);
  return options=>setup(options,kernel,discern);
}
function setup({taste,context,pair,results,master,request,stop,sync,pending},kernel,discern){
  const room=listeningRoom(kernel,hint,taste);
  const isolated=discern?.mount({start,focus:cue=>taste.cue(cue,true)});
  let cues=[];
  let bank,loaded,judged,bounce,pin,scope,lastHint='';
  function clear(){
    room.close();isolated?.clear();
    cues=[];taste?.cue?.(null);
    bank=loaded=judged=bounce=pin=scope=null;
    for(const key of ['One','Two','Cue'])$(key).replaceChildren();
    $('Setup').hidden=true;lastHint='';
  }
  function cueOptions(){
    const a=$('One').value,b=$('Two').value,selected=$('Cue').value;
    cues=bank.common(a,b);
    $('Cue').replaceChildren(...cues.map(c=>new Option(
      stamp(c.start/bank.rate)+' – '+stamp((c.start+c.frames)/bank.rate),bank.key(c))));
    const preferred=cues.find(c=>c.focus)??cues[0];
    $('Cue').value=cues.some(c=>bank.key(c)===selected)?selected:preferred?bank.key(preferred):'';
    $('Cue').disabled=!cues.length;
    taste?.cue?.(cues[$('Cue').selectedIndex]);
    for(const option of $('Two').options)option.disabled=option.value===a;
  }
  function rebuild(){
    const first=$('One').value,second=$('Two').value;
    bank=sources(loaded,judged,bounce,pin);
    for(const name of ['One','Two']){
      $(name).replaceChildren(...bank.items.map(item=>new Option(item.name,item.id)));
      $(name).disabled=bank.items.length<2;
    }
    const ids=bank.items.map(item=>item.id);
    $('One').value=ids.includes(first)?first:'mix';
    $('Two').value=ids.includes(second)&&second!==$('One').value?second:
      ids.find(id=>id!==$('One').value)??'';
    cueOptions();
    lastHint='';
  }
  function update(){
    const {policy:p,state,lab}=context(),rules=p?.blindfold;
    if(!pair()||!rules){if(loaded)clear();return}
    if(loaded!==pair())clear();
    const key=JSON.stringify([rules,p.spectrum,p.discern,p.taste,p.context,p.mastering,p.automation,p.correction,p.judgement,p.reference,p.phrases,p.instruments]);
    if(key!==scope||bounce!==master()||judged!==results()||!bank){
      if(room.open)room.close();
      if(scope&&key!==scope)pin=null;
      loaded=pair();judged=results();bounce=master();scope=key;
      rebuild();
    }
    $('Setup').hidden=false;
    const enough=bank.items.length>=2;
    const analysis=[p.reference,p.instruments,p.phrases];
    const stale=JSON.stringify(loaded.analysisPolicy)!==JSON.stringify(analysis);
    const remaining=Math.max(0,p.laboratory.runs-lab.used);
    const usable=allowed(p,state,lab)&&!stale;
    isolated?.update(loaded,p,{usable,busy:pending(),remaining,stale});
    $('Policy').textContent=rules.trials+' trials · '+rules.listen+' ms per label · '+rules.confidence+
      '% threshold · loudness matched · '+remaining+' lab runs left';
    $('Pin').hidden=!bounce;$('Unpin').hidden=!pin;
    $('Pin').disabled=!$('Cue').value||pending()||!usable;
    $('Start').disabled=!enough||!$('Cue').value||!usable||pending()||room.open;
    const message=stale?'Analysis settings changed. Approve and compare again.':
      !remaining?'Laboratory allowance reached.':!usable?'Review the score or finish the active task first.':
      !enough?'Render a master or choose Suggest lanes and Render & judge to unlock a second source.':
      !$('Cue').value?'No shared passage. Choose different sources.':
      'One lab run per test. Identities are revealed after the last trial.'+
      (2**(-rules.trials)>(100-rules.confidence)/100?' Even a perfect score cannot reach this threshold. Increase the trial count.':'');
    if(lastHint!==message){lastHint=message;hint(message)}
  }
  function choice(){
    if($('One').value===$('Two').value)$('Two').value=bank.items.find(item=>item.id!==$('One').value)?.id??'';
    cueOptions();lastHint='';update();
  }
  $('One').onchange=$('Two').onchange=choice;
  $('Cue').onchange=()=>{lastHint='';update();taste?.cue?.(cues[$('Cue').selectedIndex],true)};
  const selected=()=>bank.select($('One').value,$('Two').value,$('Cue').value);
  $('Pin').onclick=()=>{
    update();if(!bounce||$('Pin').disabled)return;
    pin=pinMaster(bounce,selected().cue);rebuild();update();
    hint('Master passage pinned in this tab. Render another version to compare them.');
  };
  $('Unpin').onclick=()=>{pin=null;rebuild();update()};
  function start(selection,notice){
    update();
    const {policy,score,revision,state,lab}=context();
    if(!bank||room.open||pending()||!allowed(policy,state,lab))return;
    const analysis=[policy.reference,policy.instruments,policy.phrases];
    if(JSON.stringify(loaded.analysisPolicy)!==JSON.stringify(analysis))return;
    const test=selection();
    taste?.cue?.(test.cue,true);
    stop();
    room.start(test,policy.blindfold,async()=>{
      await request('/command',{action:'blindfold',revision,score,trials:policy.blindfold.trials,confirm:true});
      await sync();
    },notice);
  }
  $('Start').onclick=()=>{
    if($('Start').disabled)return;
    hint(lastHint);start(selected,hint);
  };
  function choosePassage({start,end}){
    isolated?.choose({start,end});
    const index=cues.findIndex(c=>c.start>=start&&c.start+c.frames<=end);
    if(index<0)return;
    $('Cue').selectedIndex=index;
    $('Cue').onchange();
  }
  return {clear,update,close:room.close,choosePassage};
}
