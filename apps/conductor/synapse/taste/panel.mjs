import {tasteKernel} from './kernel.mjs';
import {tasteStore} from './store.mjs';
import {evidence,passageId,profile,describe} from './profile.mjs';
import {recommend} from './analysis.mjs';
import {refinement} from './agent.mjs';
import {$,show,display,pick} from './display.mjs';

export async function prepareTaste(bytes,extension){
  const kernel=await tasteKernel(bytes);
  return options=>panel(options,kernel,tasteStore(undefined,Date.now,extension?.schema),extension);
}

const scope=p=>JSON.stringify([p?.spectrum,p?.discern,p?.context,p?.taste,p?.blindfold,p?.reference,p?.instruments,p?.reasoning,p?.correction,p?.phrases,p?.automation]);
const allowed=p=>p?.taste?.consent==='explicit'&&p.reference.permit&&p.instruments.taffeta&&p.reasoning.experiments;
const canUse=model=>Object.values(model.weights).some(Boolean);
const probability=p=>Number(p.toPrecision(4));

// The listener's browser owns the entire feedback loop. Server commands,
// reports and agent prompts never receive a profile or a trial result.
function panel({context,pair,results,select,choosePassage,onAccess},kernel,store,extension){
  let rules,blind,key,model,previous,advice,pending,alarm,unavailable=false;
  let access=false,revision=0,request=0,opened=false;
  const policy=()=>context().policy;
  const discern=extension?.discern;
  const product=discern?.spectrum?'Spectrum':discern?'Discern':extension?'Context':'Taste';
  const local=extension?.mount({choosePassage,changed:()=>update(true)});
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(extension?.schema.name??'mleko.synapse.taste'):null;
  function disarm(){
    access=false;revision++;onAccess?.();
    pick(advice=null);
    document.querySelector('[data-taste="suggestion"]')?.remove();
    $('Enable').setAttribute('aria-pressed','false');
    show('Enable','Use with local agents');
  }
  function notice(){
    if(rules.consent==='off'){
      $('Enable').disabled=true;
      show('Count','Off in the score');
      show('Status','Listening only. '+product+' will not read or save any evidence.');
      show('Policy','Private listening · you can still erase all stored evidence.');
      return;
    }
    const permit=allowed(policy())&&(!local||!!local.target);
    $('Enable').disabled=unavailable||!permit||!canUse(model);
    $('Enable').setAttribute('aria-pressed',String(access));
    show('Enable',access?'Stop using '+product:'Use with local agents');
    show('Status',unavailable?'Local storage unavailable. Personalised advice is off.':
      local&&!local.target?'No eligible context selected. Review saved tests or choose a labelled passage.':
      !permit?'The active score does not permit listening experiments.':
      !rules.influence?'Agent influence is disabled by the score.':
      !model.history.some(h=>h.active)?'Complete a blind test and choose whether to save it. Local agent access is off.':
      !canUse(model)?'Waiting for consistent preferences across different passages. Agent access is off.':
      !access?'Agent access is off. Enable it for this tab to guide render picks and Session suggestions.':
      'Local agents enabled'+(local?' for '+local.target:' in this tab')+'. Use Ask agents for an editable take. '+
        (pair()?.solo?'Add a reference to review Session edits.':!results()?'Render proposals to compare them.':!advice?'No distinct render preference for these cues.':'Reference scores are unchanged.'));
  }
  function advise(){
    previous=results();
    advice=access&&previous&&pair()?(local?.recommend??recommend)(previous,model.weights,pair().songs[0]):null;
    pick(advice,previous,product);notice();
  }
  function apply(rows,failed=false){
    clearTimeout(alarm);
    const next=profile(kernel,rules,blind,rows,Date.now(),local?.accept);
    if(unavailable!==failed||JSON.stringify(next.history)!==JSON.stringify(model?.history)){
      disarm();
      unavailable=failed;
      model=next;
      display(model,rules,id=>edit(id),local);
    }
    if(model.history.length){
      const expires=Math.min(...model.history.map(({row})=>row.expires));
      alarm=setTimeout(()=>{disarm();refresh()},Math.min(2147483647,Math.max(1,expires-Date.now()+1)));
    }
    if(previous!==results()||!access)advise();
    else notice();
  }
  async function refresh(){
    if(!opened||rules?.consent!=='explicit')return false;
    const token=++request;
    try{
      const rows=await store.read(rules);
      if(token!==request||key!==scope(policy()))return false;
      apply(rows);return true;
    }catch{
      if(token===request)apply([],true);
      return false;
    }
  }
  async function edit(id){
    disarm();$('Confirm').hidden=true;
    const token=++request;
    try{
      const rows=id?await store.remove(rules,id):await store.clear().then(()=>[]);
      channel?.postMessage('changed');
      if(token===request){
        apply(rows);
        if(rules.consent==='off')show('Status','All stored evidence erased. '+product+' is off.');
      }
    }catch{
      if(token===request){apply([],true);show('Status','Could not erase local evidence. Check browser storage and retry.')}
    }
  }
  function update(changed=false){
    const p=policy(),next=scope(p);
    const firstOpen=!opened&&document.getElementById('reference').open;
    if(firstOpen)opened=true;
    const remapped=local?.sync(p,pair());
    if(key!==next||changed||remapped){
      disarm();dismiss();clearTimeout(alarm);request++;
      rules=p?.taste;blind=p?.blindfold;key=next;
      $('Rack').hidden=!rules;model=null;
      if(!rules)return;
      const off=rules.consent==='off';
      $('Rows').hidden=$('Meters').hidden=off;
      $('Archive').hidden=$('Confirm').hidden=true;
      $('Manage').setAttribute('aria-expanded','false');
      show('Manage',off?'Manage data':'Review evidence');
      apply([]);refresh();
    }else if(rules&&firstOpen)refresh();
    else if(rules&&results()!==previous){
      // Never reuse cached advice for a new batch.
      pick(advice=null);previous=results();
      if(access)refresh().then(ok=>{if(ok&&access)advise()});
    }
  }
  function dismiss(){
    pending=null;
    $('Consent').hidden=true;$('Choice').hidden=true;
    for(const id of ['Outcome','Probability','Notice','Saved'])show(id,'');
  }
  function offer(report,clips){
    dismiss();
    if(!rules||!allowed(policy()))return;
    $('Consent').hidden=false;
    try{
      const isolated=discern?.attribute(clips,report.passage,policy());
      const result=evidence(kernel,rules,blind,report,clips,isolated);
      show('Probability','Preference p = '+probability(result.preference)+' · '+rules.confidence+'% threshold');
      if(!result.direction){
        const identified=result.identification<=(100-Math.max(blind.confidence,rules.confidence))/100;
        show('Outcome',identified?'No consistent preference at this threshold. Nothing to save.':
          'Identification fell below the required confidence. Nothing to save.');
        return;
      }
      if(!result.entry){
        show('Outcome','No clear change in tone, crest factor or stereo width. Nothing to save.');return;
      }
      const {entry,direction}=result;
      const tag=local?.resolve(report.passage);
      if(local&&!tag){
        show('Outcome','No single reliable genre and section for this passage. Nothing to save.');
        return;
      }
      show('Outcome',discern?
        (direction>0?'Preferred the adjustment':'Preferred the original')+' · '+discern.setting(entry)+'. One vote for this control only.':
        'Preferred source '+(direction>0?'2':'1')+' · '+describe(entry,direction));
      show('Notice',(local?'Save under '+local.describe(tag)+'. Keep both labels, their scores, ':'Keep ')+
        (discern?.spectrum?'score gaps, processor and timing settings, totals and a passage fingerprint':discern?'processor and timing settings, totals and a passage fingerprint':'totals, change directions and a passage fingerprint')+' in this browser for up to '+
        rules.retain+' days. No audio or individual answers. Agent access stays off until enabled separately.');
      pending={entry:{...entry,...tag},mix:pair().songs[0],passage:report.passage};
      $('Save').disabled=false;$('Choice').hidden=false;
    }catch(e){show('Outcome',e.message)}
  }
  $('Skip').onclick=()=>{pending=null;$('Choice').hidden=true;show('Saved','Skipped. No evidence saved.')};
  $('Save').onclick=async()=>{
    const run=pending;
    if(!run||$('Save').disabled)return;
    $('Save').disabled=true;
    try{
      const id=await passageId(run.mix,run.passage,run.entry.axis);
      if(pending!==run||key!==scope(policy())||run.mix!==pair()?.songs[0])return;
      // From this point the listener has committed the write. Closing the
      // result cannot create another write or silently enable agents.
      $('Choice').hidden=true;
      const token=++request;
      const rows=await store.add(rules,{id,...run.entry});
      channel?.postMessage('changed');
      if(token===request)apply(rows);
      if(pending===run){pending=null;show('Saved','Saved in this browser. Agent access is off.')}
    }catch(e){
      if(pending===run){pending=null;$('Choice').hidden=true;show('Saved',e.message)}
    }
  };
  $('Enable').onclick=async()=>{
    if(access){disarm();notice();return}
    if(await refresh()&&allowed(policy())&&canUse(model)){
      access=true;revision++;onAccess?.();advise();
    }
  };
  $('Inspect').onclick=async()=>{
    const snapshot=advice;
    if(!snapshot||!await refresh()||!access||snapshot!==advice)return;
    if(!select(advice.index,local?.reviewCue(previous)))show('Status','Finish the active take or edit before reviewing the pick.');
  };
  $('Manage').onclick=()=>{
    const open=$('Archive').hidden;
    $('Archive').hidden=!open;$('Confirm').hidden=true;
    $('Manage').setAttribute('aria-expanded',String(open));
    show('Manage',open?'Hide evidence':rules.consent==='off'?'Manage data':'Review evidence');
    if(open)refresh();
  };
  $('Forget').onclick=()=>{$('Confirm').hidden=false;$('Keep').focus()};
  $('Keep').onclick=()=>{$('Confirm').hidden=true;$('Forget').focus()};
  $('Erase').onclick=()=>edit();
  if(channel)channel.onmessage=()=>{disarm();if(rules)refresh()};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&rules)refresh()});
  window.addEventListener('pagehide',()=>{request++;disarm();dismiss();clearTimeout(alarm)});
  window.addEventListener('pageshow',e=>{if(e.persisted&&rules)refresh()});
  return {update,offer,dismiss,cue:local?.cue,get enabled(){return access},
    async suggest(take){
      if(!access||!await refresh()||!access)return null;
      const idea=(local?.refine??refinement)(take,model.weights,policy().correction);
      if(idea&&local){idea.name=product;idea.reason=local.target+' · '+idea.reason}
      return idea&&{...idea,revision};
    },
    async valid(idea){
      return access&&await refresh()&&access&&revision===idea.revision;
    }
  };
}
