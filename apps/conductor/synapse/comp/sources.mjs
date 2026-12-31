const $=name=>document.getElementById('comp'+name);
const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
const colors=['#81e6d5','#ff92b4','#f5c07c','#b1a9ff','#7bd4ff','#ddac8c',
  '#bdd974','#ec95eb','#ff9377','#76c1ae','#f3e594','#859cf8'];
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

// Common source pool, project lifetimes and archive refresh for both editors.
export function sourcePool({project,task},{arrange,draw,update,current}){
  const labels=new Map();

  function reset(){
    update(null);$('Plan').hidden=true;$('Tape').replaceChildren();$('Passages').replaceChildren();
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
      const name=(row.recipeVersion===2?'Countertake ':row.comp?'Comp ':'Take ')+(i+1),color=colors[i%colors.length];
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
    const plan=current();
    if(!plan||plan.sources.some(s=>!labels.has(s.id))||selected().join()!==previous.join())reset();
    else draw();
  }
  $('Sources').onchange=reset;$('Hold').onchange=reset;
  async function build(p,saved){
    const ids=saved?.sources??selected(),hold=saved?.hold??$('Hold').checked;
    message('Comparing performances…');
    try{
      const next=await arrange(p,ids,hold,saved);
      if(project()!==p)return;
      update(next);
      for(const b of $('Sources').querySelectorAll('input'))b.checked=ids.includes(b.value);
      $('Suggest').disabled=false;
      $('Hold').checked=hold;
      draw();
      if(saved)message('Restored saved choices and joins · saving again creates another take.');
    }catch(e){
      if(project()===p){reset();message(e.message+(!hold&&e.message.includes('covers')?' Enable Hold tails to continue the last settings.':''))}
    }
  }
  $('Suggest').onclick=()=>task(p=>build(p));
  return {labels,library,lock:locked=>{$('Panel').disabled=locked},
    restore:build,clear(){labels.clear();$('Sources').replaceChildren();$('Hold').checked=false;reset()}};
}

export {$,el,stamp,message,line,action};
