import {studioDials} from '../../hardware/synapse.ts';
import {parameters,ranges} from '../precision/curves.mjs';
const labels=['Frequency','Gain','Threshold','Ratio','Width'];
const units=[' Hz',' dB',' dBFS',':1','%'];
const colors=['#9fafff','#ffc078','#ff85b1','#57d9c9','#a0d683'];
const $=id=>document.getElementById(id);
const scale=(k,v,[a,b])=>a===b?.5:k==='hz'?Math.log(v/a)/Math.log(b/a):(v-a)/(b-a);
export const defaults={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};

export function surface(turn,seek){
  const root=$('sessionDials'),plot=$('sessionGraph'),ctx=plot.getContext('2d');
  let bounds,take,parts,selected='gain',held,locked,w,h,drawn=0,values;
  const set=studioDials(root,(key,x)=>{
    if(locked||!bounds)return;
    selected=key;
    const [a,b]=bounds[key];
    turn(key,Math.round(100*(key==='hz'?a*(b/a)**x:a+x*(b-a)))/100);
  });
  function knobs(current,disabled){
    held=current;locked=disabled;
    for(const [i,key] of parameters.entries()){
      const v=current[key],range=bounds[key];
      set({key,label:labels[i],text:v+units[i],value:scale(key,v,range),
        rest:scale(key,defaults[key],range),disabled:disabled||range[0]===range[1]});
      const label=root.children[i].querySelector('button');
      label.setAttribute('aria-pressed',String(selected===key));
      label.style.color=colors[i];
    }
  }
  root.onclick=e=>{
    const key=e.target.closest('button')?.dataset.parameter;
    if(key&&held){selected=key;knobs(held,locked);redraw()}
  };
  const x=frame=>frame/take.frames*w;
  const y=(i,v)=>h/5*(i+.9-.8*scale(parameters[i],v,bounds[parameters[i]]));
  function add(){
    if(!take||!w)return;
    for(;drawn<take.events.length;drawn++){
      const {frame,key,value}=take.events[drawn],i=parameters.indexOf(key);
      const left=x(frame),top=y(i,value);
      ctx.clearRect(left,i*h/5,w-left,h/5);
      ctx.strokeStyle=colors[i];ctx.lineWidth=key===selected?2:1.2;
      ctx.beginPath();ctx.moveTo(left,y(i,values[key]));ctx.lineTo(left,top);ctx.lineTo(w,top);ctx.stroke();
      values[key]=value;
    }
  }
  function redraw(){
    if(!take||!plot.clientWidth)return;
    const d=Math.min(2,devicePixelRatio);
    w=plot.clientWidth;h=plot.clientHeight;
    plot.width=w*d;plot.height=h*d;ctx.scale(d,d);
    values={...take.base};drawn=0;
    // Draw large imported scores in one pass per lane.
    for(const [i,key] of parameters.entries()){
      ctx.strokeStyle=colors[i];ctx.lineWidth=key===selected?2:1.2;
      ctx.beginPath();ctx.moveTo(0,y(i,values[key]));
      for(const event of take.events)if(event.key===key){
        const at=x(event.frame);
        ctx.lineTo(at,y(i,values[key]));values[key]=event.value;ctx.lineTo(at,y(i,event.value));
      }
      ctx.lineTo(w,y(i,values[key]));ctx.stroke();
    }
    drawn=take.events.length;
  }
  function bind(next,sections,limits){
    take=next;parts=sections;bounds=ranges(limits);
    bounds.hz[1]=Math.min(16000,Math.floor((take.rate-1)/2));
    plot.parentElement.querySelectorAll('span').forEach(n=>n.remove());
    const stride=Math.max(1,Math.ceil(parts.length/180));
    for(const [i,part] of parts.entries()){
      if(i%stride)continue;
      const marker=document.createElement('span');
      marker.style.cssText='position:absolute;pointer-events:none;border-left:1px solid #adcbef33;top:0;bottom:0;left:'+100*part.at/take.frames+'%';
      if(parts.length<14)marker.textContent=' P'+(i+1);
      plot.parentElement.append(marker);
    }
    $('sessionSeek').max=take.frames-1;
    redraw();
  }
  function position(frame){
    $('sessionSeek').value=frame;
    $('sessionCursor').style.left=100*frame/take.frames+'%';
    const t=frame/take.rate;
    $('sessionClock').textContent=Math.floor(t/60)+':'+(t%60).toFixed(2).padStart(5,'0');
    $('sessionCount').textContent=take.events.length+' moves';
  }
  new ResizeObserver(redraw).observe(plot);
  plot.onclick=e=>seek(Math.round(e.offsetX/plot.clientWidth*(take.frames-1)));
  $('sessionSeek').oninput=e=>seek(+e.target.value);
  $('sessionHome').onclick=()=>seek(0);
  return {bind,knobs,position,add,clear(){take=held=null}};
}
