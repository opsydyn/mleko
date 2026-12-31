import {el,stamp} from '../comp/sources.mjs';
import {score as sessionScore} from '../session/score.mjs';
import {player} from '../reference/player.mjs';
import {weighting} from '../reference/compare.mjs';
import {contest,excerpt,report} from './contest.mjs';
import {judgeKernel} from './kernel.mjs';
import {proposals} from './proposals.mjs';

const $=name=>document.getElementById('jd'+name);
const fields=['spectrum','dynamics','stereo','loudness','transitions'];
const playback=['Mix','Ref','Wet'];
const fmt=(n,d=2)=>n==null?'—':n.toFixed(d);
const signed=n=>(n>0?'+':'')+fmt(n);
const status=text=>$('Status').textContent=text;
function download(filename,text){
  const link=el('a');
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}

// Monitor the same duration at both native rates. These ungated cue
// readings only set listening gain. Never feed them into the contest.
function cueProfile(song,duration){
  const {left,right,rate}=song;
  let energy=0,peak=0;
  for(const samples of [left,right]){
    const filter=weighting(rate);
    for(const x of samples){energy+=filter(x);peak=Math.max(peak,Math.abs(x))}
  }
  return {at:0,duration,peak,level:Math.max(-120,10*Math.log10(energy/left.length)-.691)};
}

export async function prepareJudgement(wasm){
  const score=await judgeKernel(wasm);
  return options=>panel(options,wasm,score);
}
function panel({current,context,task,compile,request,sync,project,use,tryTake,stop,cursor},wasm,score){
  const host=$('Lab'),audio=player(null);
  let results,chosen,playing=-1,locked=false,pending,scope;
  // Scoring weights can be changed on the current pair. New analysis
  // constraints require a fresh comparison before reusing the windows.
  function changed(p){
    const previous=project().pair.analysisPolicy;
    return [p.reference,p.instruments,p.phrases].some((value,i)=>
      JSON.stringify(value)!==JSON.stringify(previous[i]));
  }
  function stopLoop(){
    audio.stop();playing=-1;
    for(const name of playback)$(name).setAttribute('aria-pressed','false');
    $('Stop').disabled=true;
  }
  function halt(){
    stopLoop();
    if(pending){pending.cancelled=true;$('Cancel').disabled=true;status('Cancelling…')}
  }
  function controls(){
    const {policy:p,state,lab}=context(),rules=p?.judgement;
    host.hidden=!current()||!rules;
    if(host.hidden||!project())return;
    const remaining=Math.max(0,p.laboratory.runs-lab.used);
    const stale=changed(p);
    const allowed=!stale&&remaining>0&&!lab.result&&!['Running','Paused'].includes(state)&&
      p.reference.permit&&p.instruments.taffeta&&p.reasoning.experiments;
    $('Limits').textContent='Up to '+rules.renders+' passes · −'+p.mastering.headroom+' dBTP · '+
      fields.map(f=>f+' '+rules[f]+'%').join(' / ')+' · '+remaining+' lab runs left';
    $('Run').disabled=locked||!allowed||!!pending;
    $('Run').hidden=!!pending;$('Cancel').hidden=!pending;
    $('Results').hidden=!results;
    for(const input of $('Results').querySelectorAll('button,select,input'))input.disabled=locked;
    $('Stop').disabled=playing<0;
    if(!allowed&&!pending&&!results)status(stale?'Analysis settings changed. Approve and compare the audio again.':!remaining?'Laboratory run limit reached.':'Finish the current task or review the score before judging.');
  }
  function reset(){
    halt();pending=null;results=chosen=null;
    $('Rows').replaceChildren();$('Cue').replaceChildren();
    status('Render each proposal as the only master stage and compare it with the reference. Uses one lab run.');
    controls();
  }
  function update(){
    const p=context().policy;
    const next=JSON.stringify([p?.judgement,p?.mastering,p?.automation,p?.correction,p?.reference,
      p?.instruments,p?.reasoning?.experiments,p?.phrases]);
    if(next!==scope){scope=next;reset()}
    else if(!host.hidden)controls();
  }
  function refreshDetail(row){
    const e=row.evidence;
    $('Agent').textContent=row.agent+' / '+row.name;
    const deltas=fields.map(k=>({key:k,points:results.rules[k]*(results.dry.evidence.losses[k]-e.losses[k])}));
    deltas.sort((a,b)=>Math.abs(b.points)-Math.abs(a.points));
    const reasons=deltas.filter(d=>Math.abs(d.points)>=.005).slice(0,2).map(d=>d.key+' '+signed(d.points));
    $('Detail').textContent=row.detail;
    $('Reasons').textContent=reasons.length?'Main changes in fit · '+reasons.join(' / '):'No material change in fit';
    $('Delta').textContent=signed(row.fit-results.dry.fit)+' vs dry';
    $('Safety').textContent=fmt(e.lufs)+' LUFS · raw '+fmt(e.rawPeak)+' dBTP · '+e.clips+' over-range frames · '+
      fmt(e.trim)+' dB trim'+(e.worstFrame==null?'':' · largest step at '+stamp(e.worstFrame/results.rate));
    $('Use').textContent=row.solo?'Try pass':'Use lanes';
    $('Use').title=row.solo?'Load a copy for editing without approval':'Copy these selections into Countertake. Undo restores the earlier lanes.';
  }
  function select(row){
    if(locked||!results)return;
    stopLoop();chosen=row;
    for(const tr of $('Rows').querySelectorAll('[data-index]')){
      const on=Number(tr.dataset.index)===row.index;
      tr.toggleAttribute('data-active',on);
      tr.querySelector('button').setAttribute('aria-pressed',String(on));
    }
    refreshDetail(row);
  }
  function table(){
    const {rows,dry,reference,matched,fallback,improved,cues}=results;
    const top=rows[0],tie=rows[1].fit===top.fit;
    const verdict=improved?(tie?'Joint leaders':top.name)+' · '+signed(top.fit-dry.fit)+' vs dry':'No proposal improved on the dry mix';
    status(verdict+' · '+matched+(fallback?' timed windows':' matched passages')+' · reference '+fmt(reference.lufs)+
      ' LUFS / '+fmt(reference.peak)+' dBTP · smaller gaps are closer');
    $('Rows').replaceChildren();
    for(const [i,row] of [...rows,dry].entries()){
      const tr=el('tr'),name=el('td'),fit=el('td',fmt(row.fit));
      if(row===dry)name.textContent='Dry mix';
      else{
        const button=el('button',String(i+1).padStart(2,'0')+'　'+row.name);
        button.title=row.detail;name.append(button);
        tr.dataset.index=row.index;
        tr.onclick=()=>select(row);
      }
      fit.className='jdScore';fit.style.setProperty('--fit',row.fit/100);
      tr.append(name,fit);
      const e=row.evidence;
      const cells=[fmt(e.spectrum),fmt(e.dynamics),fmt(e.stereo),fmt(e.coherence,3),fmt(e.loudness),fmt(e.transitions*100,3),fmt(e.peak)];
      for(const cell of cells)tr.append(el('td',cell));
      $('Rows').append(tr);
    }
    $('Cue').replaceChildren(...cues.map((cue,index)=>new Option(
      'Mix '+stamp(cue.at)+' / Ref '+stamp(cue.referenceAt),String(index),false,cue.focus)));
    $('Match').checked=context().policy.reference.matched;
    chosen=top;
    $('Rows').firstElementChild.toggleAttribute('data-active',true);
    for(const [i,b] of $('Rows').querySelectorAll('button').entries())b.setAttribute('aria-pressed',String(i===0));
    refreshDetail(top);
    controls();
  }
  $('Run').onclick=()=>task(async p=>{
    stop();reset();
    const batch=pending={cancelled:false};
    const {policy,score:source,revision}=context();
    const cancelled=()=>pending!==batch||batch.cancelled||project()!==p;
    const progress=text=>{if(!cancelled())status(text+'…')};
    $('Cancel').disabled=false;controls();
    try{
      progress('Comparing lane choices');
      await new Promise(resolve=>setTimeout(resolve,0));
      if(cancelled())return;
      const entries=proposals(current(),policy,compile);
      await request('/command',{action:'judge',confirm:true,revision,score:source,renders:entries.length});
      await sync();
      if(cancelled())return;
      const next=await contest({pair:p.pair,sections:p.sections,policy,entries,wasm,score,
        cursor:cursor(),cancelled,progress});
      if(cancelled())return;
      results=next;table();
    }catch(e){
      if(!cancelled()){results=null;status(e.message)}
    }finally{
      if(pending===batch){
        if(batch.cancelled)status('Render cancelled · no take or approval changed.');
        pending=null;controls();
      }
    }
  });
  $('Cancel').onclick=halt;
  $('Cue').onchange=stopLoop;
  $('Stop').onclick=stopLoop;
  $('Match').onchange=()=>{if(playing>=0)audio.switchTo(playing,$('Match').checked)};
  playback.forEach((name,index)=>$(name).onclick=()=>{
    if(locked||!chosen)return;
    if(playing>=0)audio.switchTo(index,$('Match').checked);
    else{
      stop();
      const i=$('Cue').selectedIndex,cue=results.cues[i],{songs}=project().pair;
      const mix=excerpt(songs[0],cue),ref=excerpt(songs[1],cue,true);
      const focus={mix:cueProfile(mix,cue.duration),ref:cueProfile(ref,cue.duration)};
      const run=chosen;
      audio.start([mix,ref],focus,index,$('Match').checked,null,null,chosen.clips[i]).catch(e=>{
        if(run===chosen){stopLoop();status(e.message)}
      });
    }
    playing=index;
    playback.forEach(key=>$(key).setAttribute('aria-pressed',String(key===name)));
    $('Stop').disabled=false;
  });
  $('Use').onclick=()=>{
    if(!chosen||locked)return;
    stopLoop();
    if(chosen.solo)tryTake(chosen.take,chosen.solo);
    else use(chosen.plan);
  };
  $('Download').onclick=()=>download('Judgement-'+(chosen.index+1)+'.mleko',sessionScore(chosen.take)+'\n');
  $('Report').onclick=()=>download('Judgement.json',JSON.stringify(report(results),null,2)+'\n');
  return {results:()=>results,inspect(index,cue){
    const row=results?.rows.find(item=>item.index===index);
    if(locked||!row)return false;
    select(row);
    if(Number.isInteger(cue)&&results.cues[cue])$('Cue').selectedIndex=cue;
    host.scrollIntoView({block:'center'});
    $('Rows').querySelector('[data-index="'+index+'"] button').focus({preventScroll:true});
    return true;
  },reset,update,stop:halt,lock(value){locked=value;if(value)stopLoop();controls()}};
}
