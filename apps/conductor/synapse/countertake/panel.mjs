import {sourcePool,$,el,stamp,message,line,action} from '../comp/sources.mjs';
import {ratings} from './agents.mjs';
import {parameters} from '../precision/curves.mjs';
import {arrange,analyse,recipe,flatten,assign,picks,split,switching} from './plan.mjs';

const names={hz:'Frequency',gain:'Bell gain',threshold:'Threshold',ratio:'Ratio',spread:'Width'};
const perPage=3;

export function counterPanel(options){
  const {context,project,store,compile,save,task,cursor,audition}=options;
  let plan,undo,first;
  const review=options.competition?.({...options,current:()=>plan,
    use(next){
      snapshot();plan=next;first=0;draw();
      message('Judgement lanes loaded · check the joins, then save a new master take.');
    }
  });
  const pool=sourcePool(options,{
    draw,current:()=>plan,update:next=>{plan=next;undo=null;first=0;review?.reset()},
    arrange:(p,ids,hold,saved)=>arrange(p,store,compile,context().policy,ids,hold,saved)
  });
  const {labels}=pool;
  function snapshot(){
    review?.reset();
    undo={first,plan:{...plan,segments:structuredClone(plan.segments)}};
    $('Undo').disabled=false;
  }
  function check(){
    const used=new Set();
    let joins=0;
    for(const [i,part] of plan.segments.entries())for(const key of parameters){
      used.add(part.lanes[key].source);
      if(switching(plan.segments,i,key))joins++;
    }
    $('Use').disabled=used.size<2;
    $('Summary').textContent=used.size+' takes · '+joins+' lane joins · '+plan.segments.length+' passages';
    message(used.size<2?'Choose another take for at least one control to save a combination.':
      '★ Agent pick · scores out of 100 follow the current EQ and dynamics pairings. Select a lane to see why.');
  }
  function preview(i,group,join=false){
    const {start,end}=plan.segments[i],{rate}=project().song;
    const from=join?Math.max(0,start-rate):start,to=join?Math.min(end,start+2*rate):end;
    const label=join?'Join':({eq:'EQ',compressor:'Compression',width:'Width'})[group]??'All lanes';
    audition({take:flatten(plan,compile,group),from,to,label:'Preview · '+label+' · P'+(i+1)});
  }
  function laneRow(i,key,hint){
    const lane=plan.segments[i].lanes[key],choice=plan.suggestions[i][key];
    const scores=ratings(plan.suggestions[i],plan.segments[i].lanes,key);
    const row=el('div'),label=el('label',names[key]),select=el('select'),fade=el('input');
    row.className='ctLane';row.dataset.index=i;row.dataset.key=key;
    select.id='ct-'+i+'-'+key;label.htmlFor=select.id;
    const title='Passage '+(i+1)+' '+names[key];
    select.setAttribute('aria-label',title+' source');
    for(const s of scores){
      const option=new Option(labels.get(s.source).name+' · '+s.score+(choice.source===s.source?' ★':''),s.source);
      option.title=s.reason;select.add(option);
    }
    select.value=lane.source;
    select.style.setProperty('--tint',labels.get(lane.source).color);
    select.onchange=()=>{
      snapshot();assign(plan,i,[key],select.value);draw();
      document.getElementById(select.id).focus({preventScroll:true});
    };
    const join=switching(plan.segments,i,key);
    Object.assign(fade,{type:'number',min:0,max:250,step:1,value:join?lane.fade:0,disabled:!join});
    fade.setAttribute('aria-label',title+' incoming transition in milliseconds');
    fade.onchange=()=>{
      if(!fade.value||!fade.checkValidity()){fade.value=lane.fade;message('Use 0–250 whole milliseconds.');return}
      snapshot();lane.fade=fade.valueAsNumber;check();
    };
    const explain=()=>{
      const manual=lane.source!==choice.source;
      const paired=scores!==choice.scores;
      hint.replaceChildren(el('strong',manual?'Manual · ':paired?'New pair · ':'★ '),
        manual||paired?scores.find(s=>s.source===lane.source).reason:choice.reason);
    };
    row.onmouseenter=row.onfocusin=explain;
    if(key===parameters[0])explain();
    row.append(label,select,fade,el('span','ms'));
    return row;
  }
  function card(i){
    const {start,end}=plan.segments[i],{rate}=project().song;
    const node=el('article'),head=el('header'),hint=el('small'),listen=line();
    head.append(el('span','P'+(i+1)+'　'+plan.spans[i].role.toUpperCase()),
      el('span',stamp(start/rate)+' – '+stamp(end/rate)),
      action('▶ All','Play passage '+(i+1),()=>preview(i)));
    hint.className='ctHint';listen.classList.add('ctListen');
    listen.append(el('span','SOLO'));
    for(const [group,label] of [['eq','EQ'],['compressor','Dynamics'],['width','Width']]){
      listen.append(action('▶ '+label,'Play '+label+' for passage '+(i+1),()=>preview(i,group)));
    }
    if(parameters.some(k=>switching(plan.segments,i,k))){
      listen.append(action('▶ Join','Play transition into passage '+(i+1),()=>preview(i,undefined,true)));
    }
    node.append(head,...parameters.map(k=>laneRow(i,k,hint)),hint,listen);
    return node;
  }
  function draw(){
    const cards=$('Passages'),strip=$('Tape'),offset=cards.scrollLeft;
    cards.replaceChildren();strip.replaceChildren();$('Plan').hidden=false;
    for(const [i,part] of plan.segments.entries()){
      const bar=el('div');
      bar.style.flex=String(part.end-part.start);
      bar.title='Passage '+(i+1);
      for(const k of parameters){
        const band=el('span'),source=labels.get(part.lanes[k].source);
        band.style.setProperty('--tint',source.color);bar.append(band);
        bar.title+='\n'+names[k]+' · '+source.name;
      }
      strip.append(bar);
      if(i>=first&&i<first+perPage){
        bar.className='ctPage';cards.append(card(i));
      }
    }
    $('Prev').disabled=first===0;
    $('Next').disabled=first+perPage>=plan.segments.length;
    $('Undo').disabled=!undo;
    cards.scrollLeft=offset;check();
  }
  function go(i){
    if($('Panel').disabled||i<0||i>=plan.segments.length)return;
    first=i-i%perPage;draw();
    $('Passages').children[i-first].scrollIntoView({block:'nearest',inline:'start'});
  }
  $('Prev').onclick=()=>go(first-perPage);
  $('Next').onclick=()=>go(first+perPage);
  $('Tape').onclick=e=>{
    const target=e.target.closest('#compTape>div');
    if(target)go([...$('Tape').children].indexOf(target));
  };
  $('Undo').onclick=()=>{
    ({plan,first}=undo);undo=null;review?.reset();draw();
  };
  $('Reset').onclick=()=>{snapshot();plan.segments=picks(plan);draw()};
  $('Split').onclick=()=>{
    try{
      const segments=structuredClone(plan.segments),i=split(segments,cursor());
      const next=analyse(plan.sources,project().pair,context().policy,plan.hold,segments);
      snapshot();plan=next;go(i);
    }catch(e){message(e.message)}
  };
  $('Preview').onclick=()=>{
    try{audition({take:flatten(plan,compile),from:0,to:project().song.frames,label:'Preview · Countertake'})}
    catch(e){message(e.message)}
  };
  $('Use').onclick=()=>task(async p=>{
    try{
      const take=flatten(plan,compile);
      message('Saving a new take…');
      await save(p,take,recipe(plan));
      if(project()===p)message('Master saved · sources protected · edit the score below or revise the lanes.');
    }catch(e){if(project()===p)message('Unable to save · '+e.message)}
  });
  return {...pool,review,lock(locked){pool.lock(locked);review?.lock(locked)}};
}
