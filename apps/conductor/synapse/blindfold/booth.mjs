import {listeningPads} from '../../hardware/synapse.ts';
import {blindPlayer,matchClips} from './audio.mjs';
import {trials} from './trials.mjs';
import {el,stamp} from '../comp/sources.mjs';

const $=name=>document.getElementById('bf'+name);
const labels=['a','b','x'];
const fmt=x=>x.toFixed(2);
const two=n=>String(n).padStart(2,'0');
const show=(name,text)=>$(name).textContent=text;
const voteButtons=['VoteA','VoteB'];
const prefs=[['PreferA','a'],['Neutral',null],['PreferB','b']];
const instruction='Switch between the pads. X matches either A or B. All three labels are randomised again on the next trial.';

function reveal(report){
  const {total,correct,significant,probability,preferences,neutral,names,levels,policy,passage}=report;
  show('Title',correct+' of '+total+' identified correctly');
  show('Count','RESULTS');
  show('Exit','Close');
  show('Guide',significant?'Above chance at the chosen threshold for this test.':
    'Inconclusive at the chosen threshold. This does not establish that the sources sound identical.');
  $('Stats').replaceChildren(...[
    'One-sided p = '+Number(probability.toPrecision(5)),
    'Threshold '+Number(((100-policy.confidence)/100).toFixed(2)),
    'Cue '+stamp(passage.start/passage.rate)
  ].map(text=>el('span',text)));
  $('LevelRows').replaceChildren(...names.map((name,i)=>{
    const row=el('div'),reading=levels[i];
    row.append(el('strong',(i+1)+'　'+name),el('span',preferences[i]+' preferred'),
      el('small',fmt(reading.lufs)+' → '+fmt(reading.matched)+' LUFS　 /　'+fmt(reading.gain)+' dB monitor gain'));
    return row;
  }));
  show('Preference','No preference on '+neutral+' of '+total+' trials. Scores apply to this passage and this test only.');
  $('Answers').replaceChildren(...report.rounds.map((r,i)=>{
    const tr=el('tr');
    for(const value of [i+1,r.a+1,r.b+1,r.x===r.a?'A':'B',r.answer.toUpperCase()+(r.correct?' ✓':' ×'),
      r.preference===null?'—':r.preference.toUpperCase()])tr.append(el('td',value));
    return tr;
  }));
  $('Results').hidden=false;
  $('Return').focus();
}

export function listeningRoom(kernel,notify,taste){
  const modal=$('Booth'),player=blindPlayer();
  let current,animation;
  const display=listeningPads(listen);

  function close(){
    const run=current;
    current=null;
    cancelAnimationFrame(animation);
    run?.test?.abort();taste?.dismiss();
    player.close();
    display(null);
    if(modal.open)modal.close();
    $('Results').hidden=$('Active').hidden=true;
    $('Results').querySelector('details').open=false;
    for(const key of ['Answers','LevelRows','Stats','Preference','Guide','Title','Count','Steps'])$(key).replaceChildren();
    if(run&&!run.report)run.notice('Test ended without a result. No partial answers retained.');
  }
  function fail(error){
    const notice=current?.notice??notify;
    close();notice(error.message||'Listening test interrupted.');
  }
  function prefer(label){
    if(!current?.test)return;
    current.preference=label;
    for(const [id,key] of prefs)$(id).setAttribute('aria-pressed',String(key===label));
  }
  function paint(){
    cancelAnimationFrame(animation);
    if(!current?.test)return;
    const {test,policy}=current,state=test.status(player.elapsed());
    display(state.active);
    $('Pause').disabled=!state.active;
    for(const id of voteButtons)$(id).disabled=!state.ready;
    for(const key of labels){
      const name=key.toUpperCase(),time=Math.min(policy.listen,state.heard[key]);
      const channel=$('Pad'+name).parentElement.parentElement;
      channel.toggleAttribute('data-playing',state.active===key);
      $('Bar'+name).style.transform='scaleX('+time/policy.listen+')';
      show('Heard'+name,time===policy.listen?'✓ Heard':Math.ceil((policy.listen-time)/100)/10+' s left');
    }
    show('Now',state.active?'MONITOR　/　'+state.active.toUpperCase():'MONITOR　/　STANDBY');
    show('Time',state.ready?'All heard · choose a match':policy.listen+' ms per pad · '+policy.fade+' ms fade');
    if(state.active&&!state.ready)animation=requestAnimationFrame(paint);
  }
  function next(){
    const state=current.test.status(player.elapsed());
    show('Count','TRIAL '+two(state.trial)+' / '+two(current.policy.trials));
    show('Title','Which source is X?');
    show('Guide',instruction);
    for(const [i,node] of [...$('Steps').children].entries())
      node.className=i+1<state.trial?'done':i+1===state.trial?'now':'';
    prefer(null);paint();
    $('PadA').querySelector('[role=button]')?.focus({preventScroll:true});
  }
  async function listen(key){
    const run=current;
    if(!run?.test||run.opening||document.hidden)return;
    try{
      if(!run.test.status(player.elapsed()).active){
        run.opening=true;
        await player.ready();
        if(run!==current||!run.test||!run.opening||document.hidden)return;
        player.play(run.clips,run.policy.fade);
      }
      run.test.listen(key,player.elapsed(),index=>player.switchTo(index));
      paint();
    }catch(e){if(run===current)fail(e)}
    finally{run.opening=false}
  }
  function pause(){
    if(!current?.test)return;
    current.opening=false;
    current.test.pause(player.elapsed());player.stop();paint();
  }
  function answer(label){
    const run=current;
    if(!run?.test||run.opening||!run.test.status(player.elapsed()).ready)return;
    try{
      run.test.answer(label,run.preference,player.elapsed());
      player.stop();
      const result=run.test.result();
      if(!result){next();return}
      run.report={version:1,policy:run.policy,names:run.names,passage:run.passage,levels:run.levels,...result};
      const heard=run.clips;
      run.test=run.clips=null;
      player.close();display(null);cancelAnimationFrame(animation);
      $('Active').hidden=true;
      reveal(run.report);
      taste?.offer(run.report,heard);
    }catch(e){fail(e)}
  }
  for(const [name,label] of prefs)$(name).onclick=()=>prefer(label);
  $('VoteA').onclick=()=>answer('a');$('VoteB').onclick=()=>answer('b');
  $('Pause').onclick=pause;
  $('Return').onclick=$('Exit').onclick=close;
  $('Report').onclick=()=>{
    if(!current?.report)return;
    const link=el('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(current.report,null,2)+'\n'],{type:'application/json'}));
    link.download='Blindfold-Results.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  };
  modal.oncancel=e=>{e.preventDefault();close()};
  modal.onkeydown=e=>{
    if(!current?.test||e.altKey||e.ctrlKey||e.metaKey)return;
    const key=e.key.toLowerCase();
    if(!labels.includes(key))return;
    e.preventDefault();
    if(e.repeat)return;
    $('Pad'+key.toUpperCase()).querySelector('[role=button]')?.focus({preventScroll:true});
    listen(key);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('pagehide',close);
  async function start({clips,names,cue,rate,match},policy,approve,notice=notify){
    if(current)return;
    const run=current={notice,policy:{...policy},names,passage:{start:cue.start,frames:cue.frames,rate}};
    const cancelled=()=>run!==current;
    show('Exit','End test');show('Title','Preparing your test');
    show('Guide','Checking both excerpts and matching their listening levels…');
    modal.showModal();
    try{
      await player.ready();
      if(cancelled())return;
      const matched=match?await match(kernel,cancelled):await matchClips(kernel,clips,cancelled);
      if(cancelled())return;
      await approve();
      if(cancelled())return;
      run.clips=matched.clips;run.levels=matched.levels;
      run.test=trials(policy,kernel);
      $('Steps').replaceChildren(...Array.from({length:policy.trials},()=>el('span')));
      $('Active').hidden=false;
      next();
    }catch(e){if(!cancelled())fail(e)}
  }
  return {start,close,get open(){return !!current}};
}
