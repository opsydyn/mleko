import {indexNotes,assess} from '../cognition/intelligence.mjs';
import {explain,inbox} from '../cognition/review.mjs';
import {setup,fields,renderTrail} from '../reasoning/view.mjs';
import {audioBench,audioTemplate} from '../instruments/view.mjs';
import {recipe as audioRecipe} from '../instruments/summary.mjs';
import {bench,template} from '../laboratory/view.mjs';
import {stage} from '../stage.mjs';

const $=id=>document.getElementById(id);
const text=(id,value)=>$(id).textContent=value;
const terms=s=>new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[])
  .filter(t=>t.length>2&&!['the','and','for','was','are','with','that','from','this','use','can'].includes(t)));
const overlap=(a,b)=>[...a].filter(t=>b.has(t)).length;
export function library({binary,engine,palette,request,sync,context}){
  const selected=new Map();
  let index,check;
  const review=COGNITION?inbox({context,request,sync,loadNotes:()=>request('/memories')}):null;
  const related=(a,b)=>index?index.related(a,b):overlap(a.words,b.words);
  let records=[],focus,source,shown=[],dirty=true,frame,active=false,requestId=0;
  const draw=stage($('atlas'),engine,id=>{if(id)inspect(id)});
  const feedback=s=>text('feedback',s);
  function update(){
    review?.();
    const {ready,policy,task,attached}=context();
    $('browse').disabled=!policy;
    $('related').disabled=!ready||!$('brief').value.trim();
    text('browse','Discoveries · '+(ready?selected.size:attached)+' attached');
    $('remember').hidden=!task?.output||task.role==='Plan';
  }
  function reset(){selected.clear();update()}
  const connected=(a,b)=>REASONING&&(a.target===b.id||b.target===a.id);
  const rank=(a,b)=>connected(a,b)?101:related(a,b);
  function map(){
    const q=terms($('search').value);
    const query=$('search').value.trim();
    const similarity=index&&query?index.query(query):null;
    const ranked=records.map(n=>[n,similarity?similarity(n):overlap(q,n.words)]).filter(([,v])=>!(similarity||q.size)||v)
      .sort((a,b)=>b[1]-a[1]).map(([n])=>n);
    $('matches').replaceChildren(...ranked.map(n=>{
      const b=document.createElement('button');
      b.textContent=(selected.has(n.id)?'✓ ':'')+n.title+(similarity?' · '+similarity(n)+'%':'');
      b.setAttribute('aria-pressed',String(n===focus));b.onclick=()=>inspect(n.id);
      return b;
    }));
    const center=focus??ranked[0];
    shown=center?[center,...ranked.filter(n=>n!==center).sort((a,b)=>
      rank(center,b)-rank(center,a)).slice(0,5)]:[];
    text('mapLabel',records.length?ranked.length+' MATCHES · '+shown.length+' ON MAP':'YOUR LIBRARY IS EMPTY');
    dirty=true;
  }
  function paint(now){
    if(!$('library').open)return;
    if(records.some(n=>n.expires<=Date.now())){
      records=records.filter(n=>n.expires>Date.now());
      for(const [id,n] of selected)if(n.expires<=Date.now())selected.delete(id);
      if(REASONING){
        const roots=new Set(records.map(n=>n.id));
        records=records.filter(n=>!n.target||roots.has(n.target));
        index=indexNotes(records,context().policy.cognition);
        inspect(records.some(n=>n.id===focus?.id)?focus.id:records[0]?.id);
      }else if(focus&&focus.expires<=Date.now())inspect(records[0]?.id);
      else map();
      update();
    }
    const still=context().still;
    if(dirty||!still&&now-frame>45){
      const nodes=shown.map((n,index)=>({
        index,agent:n.id,caption:n.title,type:n.kind==='challenge'?'error':n.kind==='support'?'result':check?.conflicts.some(c=>c.id===n.id)?'error':selected.has(n.id)?'result':n.share?'think':'context',
        age:5000,load:0,parent:index&&rank(shown[0],n)?shown[0].id:null
      }));
      draw(nodes,palette,now,.7,focus?.id,still);frame=now;dirty=false;
    }
    requestAnimationFrame(paint);
  }
  function inspect(id){
    focus=records.find(n=>n.id===id);
    $('newDiscovery').hidden=true;$('inspect').hidden=!focus;
    feedback('');map();
    if(!focus)return;
    const {policy,ready}=context();
    text('noteTitle',focus.title);text('contents',focus.body);
    text('sourceNote',(REASONING?focus.kind.toUpperCase()+' · ':'')+focus.origin+' · '+(focus.share?'Shareable':'Local only'));
    text('expires','Expires '+new Date(focus.expires).toLocaleString());
    const attached=selected.has(id);
    if(COGNITION){
      check=assess(focus,records);
      $('assessment').hidden=LABORATORY&&focus.kind==='experiment';
      explain($('assessment'),check,policy.cognition);
    }
    if(REFERENCE&&focus.kind==='experiment'&&focus.body==='reference compare'){
      const b=document.createElement('button');b.textContent='Open mix comparison';
      b.onclick=()=>$('compare').click();
      $('bench').hidden=false;$('bench').replaceChildren(b);
    }else if(INSTRUMENTS&&focus.kind==='experiment'&&focus.body===audioRecipe)
      audioBench(focus,records,context(),change,inspect,binary,request,sync,context().score);
    else if(LABORATORY)bench(focus,records,context(),change,inspect);
    const held=REASONING&&renderTrail(focus,records,policy.reasoning,inspect);
    text('attach',attached?'Detach from next run':'Attach to next run');
    $('attach').disabled=!ready||!policy.approved||!focus.share||!attached&&
      (selected.size>=policy.recall||focus.created+policy.days*86400000<=Date.now());
    if(held&&!attached){
      $('attach').disabled=true;feedback('Contested conclusion. The score holds recall.');
    }else if(COGNITION&&!attached&&(check.confidence<policy.cognition.confidence||policy.cognition.block&&check.conflicts.length)){
      $('attach').disabled=true;feedback('The score prevents recall of this note.');
    }else if(!policy.approved)feedback('Local access. Edit the score to allow approved sharing.');
    else if(!focus.share)feedback('Saved as local only. This record cannot be attached.');
    else if(!ready)feedback('Attach discoveries before starting a run.');
    else if($('attach').disabled)feedback('Check the recall limit and retention window.');
  }
  let preview;
  if(COGNITION){
    preview=document.createElement('div');
    preview.id='previewCheck';
    $('retention').before(preview);
    $('bodyNote').oninput=previewDraft;
  }
  function previewDraft(){
    const {policy}=context(),body=$('bodyNote').value.trim();
    if(LABORATORY)template();
    if(INSTRUMENTS)audioTemplate();
    const result=assess({body,origin:'Manual',kind:REASONING?fields().kind:undefined},records);
    const blocked=policy.cognition.block&&result.conflicts.length>0;
    $('storeNote').disabled=blocked||records.length>=policy.capacity;
    preview.replaceChildren();
    if(body&&result.conflicts.length){
      explain(preview,result,policy.cognition);
      if(blocked)preview.append('The score blocks saving conflicting records.');
    }
  }
  function create(task){
    source=task?.id;
    $('inspect').hidden=true;$('newDiscovery').hidden=false;
    $('heading').value=task?.name??'';
    $('bodyNote').value=task?.output.slice(0,2000)??'';
    const {policy}=context();
    $('share').checked=false;$('share').disabled=!policy.approved;
    $('storeNote').disabled=records.length>=policy.capacity;
    text('retention','Saved locally for '+policy.days+' days. '+records.length+' / '+policy.capacity+' records.');
    feedback($('storeNote').disabled?'Library full. Forget a record first.':task?.output.length>2000?'Only the first 2,000 characters are shown. Review before saving.':'');
    if(REASONING)setup(records,focus,policy,previewDraft);
    else if(COGNITION)previewDraft();
    $('heading').focus();
  }
  async function load(){
    const id=++requestId;
    const rows=await request('/memories');
    if(id!==requestId)return;
    records=rows.map(n=>({...n,words:terms(n.title+' '+n.body)}));
    if(COGNITION)index=indexNotes(records,context().policy.cognition);
    for(const key of selected.keys())if(!records.some(n=>n.id===key))selected.delete(key);
    update();
  }
  async function open(task){
    try{
      await load();
      text('access',context().policy.approved?'APPROVED SHARING':'LOCAL ONLY');
      $('search').value='';
      $('library').showModal();
      inspect(records[0]?.id);
      if(task||!records.length)create(task);
      requestAnimationFrame(paint);
    }catch(e){text('notice',e.message)}
  }
  async function change(fields){
    if(active)return;
    active=true;$('libraryGrid').inert=true;
    try{
      const {score,revision}=context();
      await request('/command',{revision,...fields,score});
      await sync();await load();$('search').value='';
      const test=LABORATORY&&['execute','discard'].includes(fields.action);
      inspect(test?fields.id:records[0]?.id);
      feedback(test?(fields.action==='execute'?'Measurement ready for review.':'Measurement discarded.'):
        fields.action==='forget'?'Discovery removed.':'Discovery saved.');
    }catch(e){feedback(e.message)}
    finally{active=false;$('libraryGrid').inert=false}
  }
  $('browse').onclick=()=>open();
  $('remember').onclick=()=>open(context().task);
  $('leave').onclick=()=>$('library').close();
  $('library').onclose=()=>{
    if(REASONING){$('trail').replaceChildren();$('target').replaceChildren()}
    if(LABORATORY)$('bench').replaceChildren();
    records=[];shown=[];focus=null;index=null;check=null;if(COGNITION){preview.replaceChildren();text('assessment','')}$('matches').replaceChildren();$('newDiscovery').reset();
    for(const id of ['contents','noteTitle','sourceNote','expires'])text(id,'');
  };
  $('newNote').onclick=()=>create();
  $('newDiscovery').onsubmit=e=>{
    e.preventDefault();
    change({action:'remember',...(REASONING?fields():{}),title:$('heading').value,body:$('bodyNote').value,share:$('share').checked,task:source});
  };
  $('search').oninput=()=>{focus=null;map();inspect(shown[0]?.id)};
  $('related').onclick=()=>{
    $('search').value=$('brief').value;
    $('search').oninput();
    feedback('Ranked locally against the objective. Nothing attached automatically.');
  };
  $('attach').onclick=()=>{
    if(selected.has(focus.id))selected.delete(focus.id);else selected.set(focus.id,focus);
    inspect(focus.id);update();
  };
  $('forget').onclick=()=>$('deletion').showModal();
  $('keep').onclick=()=>$('deletion').close();
  $('removeNote').onclick=()=>{$('deletion').close();change({action:'forget',id:focus.id})};
  new ResizeObserver(()=>dirty=true).observe($('atlas'));
  return {update,reset,selection:()=>[...selected.values()]};
}
