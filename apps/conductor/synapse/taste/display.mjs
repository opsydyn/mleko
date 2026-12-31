import {el} from '../comp/sources.mjs';
import {axes,describe,labels} from './profile.mjs';

export const $=key=>document.getElementById('ts'+key);
export const show=(key,text)=>$(key).textContent=text;
const names={tone:'Tone',dynamics:'Dynamics',width:'Stereo'};
const fmt=n=>Number(n.toFixed(2));
const date=time=>new Date(time).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});

function meter(key,[negative,positive],weight,rules,isolated){
  const card=el('div'),rail=el('div'),fill=el('span');
  const count=negative+positive,agreement=count?100*Math.max(negative,positive)/count:0;
  const preference=isolated?(
    key==='dynamics'?weight<0?'Compressed':'Original':
    weight<0?'Original':key==='tone'?'Shelf boost':'Wider'
  ):labels[key][weight>0?1:0];
  const text=weight?preference:!count?'No votes':count<rules.minimum?'Learning':!rules.influence?'Off':'Mixed';
  card.dataset.direction=weight>0?'positive':weight<0?'negative':'neutral';
  rail.className='tsScale';rail.setAttribute('aria-hidden','true');
  // Fixed 20-point full scale keeps settings visually comparable.
  fill.style.left=(50+Math.min(0,weight)*2.5)+'%';
  fill.style.width=Math.abs(weight)*2.5+'%';
  rail.append(fill);
  const support=count<rules.minimum?count+' / '+rules.minimum+' passages':
    count+' passages · '+Math.floor(agreement)+'% agree';
  card.append(el('small',isolated&&key==='tone'?'EQ':names[key].toUpperCase()),el('b',text),rail,
    el('small',support+' · '+fmt(Math.abs(weight))+'% influence'));
  return card;
}

export function display({history,weights,votes},rules,forget,local){
  const n=history.length;
  show('Count',(local?history.filter(h=>h.active).length+' matching / ':'')+n+' saved · '+rules.confidence+'% confidence · local only');
  show('Policy',rules.minimum+' passages per attribute · '+rules.agreement+'% agreement · '+
    rules.influence+'% maximum influence · up to '+rules.retain+' days');
  $('Meters').replaceChildren(...axes.map(key=>meter(key,votes[key],weights[key],rules,local?.isolated)));
  $('Rows').replaceChildren(...history.map(({row,direction,active},i)=>{
    const item=el('div'),remove=el('button','Forget');
    remove.setAttribute('aria-label','Forget test '+(n-i));
    remove.onclick=()=>forget(row.id);
    const result=local?.isolated?(direction>0?'Adjusted':'Original'):describe(row,direction);
    item.append(el('span','#'+(n-i)+' · '+date(row.saved)),el('b',direction?result:'Held by confidence rule'),
      el('span',row.correct+'/'+row.trials+' correct · '+Math.max(row.left,row.right)+' of '+(row.left+row.right)+' votes'),
      el('span','Expires '+date(row.expires)),remove);
    if(local){
      const tag=el('span',local.label(row));
      tag.className='cxTag';tag.title=local.describe(row);
      item.dataset.context=active?'active':'other';
      item.firstElementChild.append(tag);
    }
    return item;
  }));
  if(!n)$('Rows').append(el('p','No saved tests. You decide after each qualifying test whether to keep the evidence.'));
}

export function pick(advice,results,product='Taste'){
  $('Advice').hidden=!advice;
  if(!advice){show('Pick','');return}
  const winner=results.rows.find(r=>r.index===advice.index);
  const signed=advice.adjustment<0?' − ':' + ';
  show('Pick',winner.agent+' · '+winner.name+'　/　'+fmt(advice.fit)+' fit'+signed+
    fmt(Math.abs(advice.adjustment))+' '+product+' = '+fmt(advice.score)+' points');
}
