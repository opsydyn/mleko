import {arrange,flatten,recipe,passages} from './arrangement.mjs';
import {suggest} from './agents.mjs';

const $=name=>document.getElementById('comp'+name);
const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
const colors=['#81e6d5','#ff92b4','#f5c07c','#b1a9ff','#7bd4ff','#ddac8c'];
function stamp(seconds){
  const cs=Math.round(seconds*100);
  return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0');
}
const message=text=>$('Status').textContent=text;
const selected=()=>[...$('Sources').querySelectorAll('input:checked')].map(b=>b.value);
const line=()=>{const row=el('div');row.className='compLine';return row};
function action(label,title,fn){
  const b=el('button',label);b.title=title;b.setAttribute('aria-label',title);
  b.onclick=()=>{try{fn()}catch(e){message(e.message)}};
  return b;
}

export function compPanel({context,project,store,compile,save,task,cursor,audition}){
  const labels=new Map();
  let plan;
  function reset(){
    plan=null;$('Plan').hidden=true;$('Tape').replaceChildren();$('Passages').replaceChildren();
    const count=selected().length;
    $('Suggest').disabled=count<2||count>12;
    message(count<2?'Record two passes or import each .mleko performance and save a copy.':
      count>12?'Choose up to 12 takes.':'Compare timing, expression and reference balance across '+count+' takes.');
  }
  function library(rows){
    const previous=selected(),had=new Set(labels.keys());
    labels.clear();$('Sources').replaceChildren();
    for(const [i,row] of rows.slice().reverse().entries()){
      if(!row.complete)continue;
      const name=(row.comp?'Comp ':'Take ')+(i+1),color=colors[i%colors.length];
      labels.set(row.id,{name,color});
      const b=el('input'),label=el('label');
      b.type='checkbox';b.value=row.id;
      b.checked=had.has(row.id)?previous.includes(row.id):!row.comp&&labels.size<=12;
      label.style.setProperty('--tint',color);
      const length=stamp(row.recordedFrames/row.header.rate);
      label.title=new Date(row.created).toLocaleString()+' · '+row.count+' moves · '+length;
      label.append(b,name+(row.recordedFrames<row.header.frames?' / '+length:''));
      $('Sources').append(label);
    }
    if(!plan||plan.sources.some(s=>!labels.has(s.id))||selected().join()!==previous.join())reset();
    else draw();
  }
  // The full-length colour strip remains usable when the passage cards scroll.
  $('Tape').onclick=e=>{
    const i=[...$('Tape').children].indexOf(e.target);
    if(i>=0&&!$('Panel').disabled){
      const card=$('Passages').children[i];
      card.scrollIntoView({block:'nearest',inline:'center'});
      card.querySelector('select').focus({preventScroll:true});
    }
  };
  $('Sources').onchange=reset;$('Hold').onchange=reset;
  async function build(p,saved){
    const ids=saved?.sources??selected(),hold=saved?.hold??$('Hold').checked;
    message('Comparing performances…');
    try{
      const next=await arrange(p,store,compile,context().policy,ids,hold,saved?.segments);
      if(project()!==p)return;
      plan=next;
      for(const b of $('Sources').querySelectorAll('input'))b.checked=ids.includes(b.value);
      $('Suggest').disabled=false;
      $('Hold').checked=hold;
      draw();
      if(saved)message('Restored passage choices and joins · saving again creates another take.');
    }catch(e){
      if(project()===p){reset();message(e.message+(!hold&&e.message.includes('covers')?' Enable Hold tails to continue the last settings.':''))}
    }
  }
  $('Suggest').onclick=()=>task(p=>build(p));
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
  return {library,lock:locked=>{$('Panel').disabled=locked},
    restore:build,clear(){labels.clear();$('Sources').replaceChildren();$('Hold').checked=false;reset()}};
}
