import {arrange,flatten,recipe,passages} from './arrangement.mjs';
import {suggest} from './agents.mjs';

import {sourcePool,$,el,stamp,message,line,action} from './sources.mjs';

export function compPanel(options){
  const {context,project,store,compile,save,task,cursor,audition}=options;
  let plan;
  const pool=sourcePool(options,{
    draw,current:()=>plan,update:next=>plan=next,
    arrange(p,ids,hold,saved){
      if(saved?.version===2)throw Error('The flattened score is loaded. Open Countertake to revise individual sources.');
      return arrange(p,store,compile,context().policy,ids,hold,saved?.segments);
    }
  });
  const {labels}=pool;
  // The full-length colour strip remains usable when the passage cards scroll.
  $('Tape').onclick=e=>{
    const i=[...$('Tape').children].indexOf(e.target);
    if(i>=0&&!$('Panel').disabled){
      const card=$('Passages').children[i];
      card.scrollIntoView({block:'nearest',inline:'center'});
      card.querySelector('select').focus({preventScroll:true});
    }
  };
  const assembled=()=>flatten(plan,compile);
  function check(){
    const count=new Set(plan.segments.map(s=>s.source)).size;
    const joins=plan.segments.filter((s,i,a)=>i&&s.source!==a[i-1].source).length;
    $('Use').disabled=count<2;
    $('Summary').textContent=count+' takes · '+joins+' joins · '+plan.segments.length+' passages';
    message(count<2?'One take leads throughout. Select a different source for at least one passage to combine takes.':
      'Scores out of 100 guide the picks. Audition a passage or join, then save a new take.');
  }
  function preview(i,sourceOnly){
    const part=plan.segments[i],rate=project().song.rate;
    const active=plan.sources.find(s=>s.id===part.source);
    const from=sourceOnly?part.start:Math.max(0,part.start-rate);
    const to=sourceOnly?part.end:Math.min(part.end,part.start+2*rate);
    audition({take:sourceOnly?active.take:assembled(),from,to,
      label:'Preview · '+(sourceOnly?labels.get(part.source).name:'Comp join')+' · P'+(i+1)});
  }
  function draw(){
    const {segments,suggestions,spans}=plan;
    const {rate}=project().song;
    const cards=$('Passages'),strip=$('Tape'),offset=cards.scrollLeft;
    cards.replaceChildren();strip.replaceChildren();$('Plan').hidden=false;
    for(const [i,part] of segments.entries()){
      const {source,start,end}=part,choice=suggestions[i],label=labels.get(source);
      const bar=el('div'),card=el('article'),head=el('header'),controls=line(),tools=line();
      bar.style.flex=String(end-start);
      for(const n of [bar,card])n.style.setProperty('--tint',label.color);
      bar.title='P'+(i+1)+' · '+label.name;
      head.append(el('span','P'+(i+1)+'　'+spans[i].role.toUpperCase()),
        el('span',stamp(start/rate)+' – '+stamp(end/rate)));
      const select=el('select');
      select.setAttribute('aria-label','Passage '+(i+1)+' take');
      for(const s of choice.scores){
        const option=new Option(labels.get(s.source).name+' · '+s.score+(choice.source===s.source?' ★':''),s.source);
        option.title=s.reason;select.add(option);
      }
      select.value=source;
      select.onchange=()=>{
        part.source=select.value;
        for(const j of [i,i+1]){
          if(!j||!segments[j])continue;
          const s=segments[j];
          s.fade=s.source===segments[j-1].source?0:suggestions[j].fade||40;
        }
        draw();
      };
      const join=i>0&&segments[i-1].source!==source;
      const fade=el('input');
      Object.assign(fade,{type:'number',min:0,max:250,step:1,value:join?part.fade:0,disabled:!join});
      fade.setAttribute('aria-label','Passage '+(i+1)+' incoming transition in milliseconds');
      fade.onchange=()=>{
        if(fade.value===''||!fade.checkValidity()){fade.value=part.fade;message('Use 0–250 whole milliseconds.');return}
        part.fade=fade.valueAsNumber;check();
      };
      controls.append(select,fade,el('span','ms'));
      const reason=source===choice.source?choice.reason:'Manual · '+choice.scores.find(s=>s.source===source).reason;
      tools.append(action('▶ Source','Play source passage '+(i+1),()=>preview(i,true)));
      if(join)tools.append(action('▶ Join','Play transition into passage '+(i+1),()=>preview(i,false)));
      tools.append(el('small',reason));
      card.append(head,controls,tools);cards.append(card);strip.append(bar);
    }
    cards.scrollLeft=offset;check();
  }
  $('Reset').onclick=()=>{
    plan.segments=plan.spans.map(({start,end},i)=>{
      const {source,fade}=plan.suggestions[i];return {start,end,source,fade};
    });
    draw();
  };
  $('Split').onclick=()=>{
    const cut=cursor(),i=plan.segments.findIndex(s=>s.start<cut&&cut<s.end);
    if(i<0){message('Position the full-track playhead inside a passage first.');return}
    if(plan.segments.length>=2048){message('Passage limit reached.');return}
    const part=plan.segments[i];
    plan.segments.splice(i,1,{...part,end:cut},{...part,start:cut,fade:0});
    plan.spans=passages(project().pair,plan.sources,plan.segments);
    plan.suggestions=suggest(plan.sources,plan.spans,context().policy);
    draw();$('Passages').children[i+1].scrollIntoView({block:'nearest',inline:'nearest'});
  };
  $('Preview').onclick=()=>{
    try{audition({take:assembled(),from:0,to:project().song.frames,label:'Preview · full comp'})}
    catch(e){message(e.message)}
  };
  $('Use').onclick=()=>task(async p=>{
    try{
      const take=assembled();
      message('Saving a new take…');
      await save(p,take,recipe(plan));
      if(project()===p)message('Comp saved · sources protected · edit the master below or revise the picks.');
    }catch(e){if(project()===p)message('Unable to save · '+e.message)}
  });
  return pool;
}
