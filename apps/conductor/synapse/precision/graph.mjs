import {names,valueAt} from './curves.mjs';
const $=id=>document.getElementById(id);
const colors={eq:'#80efd4',dynamics:'#ff94b5',width:'#f8c07e'};
const x=t=>30+4.55*t,y=v=>120-v;
const clamp=(v,min,max)=>Math.min(max,Math.max(min,Math.round(v)));
export function graph(change){
  const svg=$('curveGraph');
  let lane='eq',key=0,c,cap,max,disabled,drag;
  const points=()=>c[lane];
  const add=(t,v)=>{
    const p=points();
    if(disabled||p.length>=max)return;
    if(t===undefined){
      const gaps=p.slice(1).map(([x],i)=>x-p[i][0]);
      const j=gaps.indexOf(Math.max(...gaps));
      t=Math.round((p[j][0]+p[j+1][0])/2);
      v=Math.round(valueAt(p,t));
    }
    if(p.some(a=>a[0]===t))return;
    key=p.findIndex(a=>a[0]>t);
    if(key<=0)return;
    p.splice(key,0,[t,v]);change();
  };
  function move(t,v){
    if(disabled)return;
    const p=points();
    if(key>0&&key<p.length-1)p[key][0]=clamp(t,p[key-1][0]+1,p[key+1][0]-1);
    p[key][1]=clamp(v,0,cap);change();
  }
  function position(e){
    const b=svg.getBoundingClientRect();
    return [clamp(((e.clientX-b.left)*500/b.width-30)/4.55,0,100),
      clamp(120-(e.clientY-b.top)*144/b.height,0,cap)];
  }
  svg.onpointerdown=e=>{
    if(disabled||e.button!==0||e.target.dataset.key===undefined)return;
    drag=e.pointerId;svg.setPointerCapture(drag);key=+e.target.dataset.key;paint();
  };
  svg.onpointermove=e=>{if(e.pointerId===drag)move(...position(e))};
  svg.onlostpointercapture=()=>{drag=undefined};
  svg.ondblclick=e=>add(...position(e));
  $('addKey').onclick=()=>add();
  $('deleteKey').onclick=()=>{points().splice(key,1);key--;change()};
  $('prevKey').onclick=()=>{key--;paint()};
  $('nextKey').onclick=()=>{key++;paint()};
  for(const id of ['keyTime','keyWet'])$(id).onchange=()=>move(+$('keyTime').value,+$('keyWet').value);
  for(const b of $('curveModes').children)b.onclick=()=>{lane=b.dataset.lane;key=0;paint()};
  function paint(){
    svg.replaceChildren();
    const node=(tag,attrs,text)=>{
      const n=document.createElementNS(svg.namespaceURI,tag);
      for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
      if(text)n.textContent=text;
      svg.append(n);
    };
    for(const t of [0,25,50,75,100]){
      node('path',{d:'M30 '+y(t)+'H485 M'+x(t)+' 20V120',stroke:'#223147',fill:'none'});
      node('text',{x:x(t),y:136,'text-anchor':'middle'},t+'%');
      node('text',{x:25,y:y(t)+3,'text-anchor':'end'},String(t));
    }
    for(const k of [...names.filter(k=>k!==lane),lane]){
      const p=c[k];
      let d='M30 '+y(p[0][1]);
      for(let i=1;i<p.length;i++){
        const [start,a]=p[i-1],[end,b]=p[i],w=(end-start)/3;
        d+=' C'+x(start+w)+' '+y(a)+' '+x(end-w)+' '+y(b)+' '+x(end)+' '+y(b);
      }
      if(k===lane)node('path',{d:d+' V120 H30 Z',fill:colors[k],opacity:.09});
      node('path',{d,fill:'none',stroke:colors[k],'stroke-width':k===lane?2.6:1.5,opacity:k===lane?1:.5});
    }
    const p=points();key=Math.min(key,p.length-1);
    p.forEach(([t,v],j)=>node('circle',{cx:x(t),cy:y(v),r:j===key?7:5,fill:j===key?'#fff5de':colors[lane],stroke:'#101729','stroke-width':2,'data-key':j}));
    for(const b of $('curveModes').children){
      b.setAttribute('aria-pressed',String(b.dataset.lane===lane));b.style.setProperty('--ink',colors[b.dataset.lane]);
    }
    const edge=key===0||key===p.length-1;
    $('prevKey').disabled=key===0;$('nextKey').disabled=key===p.length-1;
    $('keyTime').value=p[key][0];$('keyWet').value=p[key][1];$('keyWet').max=cap;
    $('keyTime').disabled=$('deleteKey').disabled=disabled||edge;
    $('keyWet').disabled=disabled;$('addKey').disabled=disabled||p.length>=max;
    $('curveInfo').textContent='Point '+(key+1)+' / '+p.length+' · '+cap+'% ceiling';
  }
  return (clip,limit,points,locked)=>{
    if(c!==clip)key=0;
    c=clip;cap=limit;max=points;disabled=locked;paint();
  };
}
