import {recorder} from "../touch/record.mjs";
import {studioDials} from '../../hardware/synapse.ts';
import {parameters,ranges,score,valueAt} from '../precision/curves.mjs';
const $=id=>document.getElementById(id);
const labels=['Frequency','Gain','Threshold','Ratio','Width'];
const units=[' Hz',' dB',' dBFS',':1','%'];
const base=k=>k==='spread'?'width':k;
const norm=(k,v,[a,b])=>a===b?0:k==='hz'?Math.log(v/a)/Math.log(b/a):(v-a)/(b-a);
export function dials(){
  let state,selected='gain',write=false;
  const time=() => +$('paramTime').value;
  const line=k=>state.clip.direct?.[k];
  const touch=TOUCH?recorder(paint):null;
  const read=k=>touch?.value(k)??(line(k)?valueAt(line(k),time()):state.patch[base(k)]);
  function change(k,v){
    if(!state||state.disabled||!Number.isFinite(v))return;
    selected=k;
    const {clip,patch,policy,apply}=state;
    const [lo,hi]=ranges(policy.correction)[k];
    v=Math.min(hi,Math.max(lo,Math.round(v*100)/100));
    if(touch?.move(k,v)){paint();return}
    if(!write&&!line(k)){
      const input=document.querySelector('[data-target="'+base(k)+'"]');
      input.value=(Math.round(v/Number(input.step))*Number(input.step)).toFixed(2);
      input.dispatchEvent(new Event('change'));return;
    }
    if(!write){paint();$('writeStatus').textContent='This lane is automated. Enable Write point or clear the lane.';return}
    const value=patch[base(k)];
    const points=new Map(line(k)??[[0,value],[100,value]]);
    points.set(time(),v);
    if(points.size>policy.precision.points){$('writeStatus').textContent='Point limit reached. Edit existing points or the phrase text.';return}
    const direct={...clip.direct,[k]:[...points].sort((a,b)=>a[0]-b[0])};
    apply(score({...clip,direct}));
  }
  const set=studioDials($('studioDials'),(k,x)=>{
    if(!state)return;
    const [a,b]=ranges(state.policy.correction)[k];
    change(k,k==='hz'?a*(b/a)**x:a+x*(b-a));
  });
  $('studioDials').onclick=e=>{
    const k=e.target.closest('[data-parameter]')?.dataset.parameter;
    if(k){selected=k;paint()}
  };
  $('armParam').onclick=()=>{write=!write;paint()};
  $('paramTime').oninput=()=>paint();
  $('paramNumber').onchange=e=>change(selected,e.target.valueAsNumber);
  $('eraseParam').onclick=()=>{
    const direct={...state.clip.direct};delete direct[selected];
    state.apply(score({...state.clip,direct}));
  };
  $('paramPlot').onclick=e=>{
    const r=e.currentTarget.getBoundingClientRect();
    $('paramTime').value=Math.round((e.clientX-r.left)/r.width*100);paint();
  };
  function paint(){
    if(!state)return;
    const {disabled,policy}=state;
    const caps=ranges(policy.correction);
    parameters.forEach((k,i)=>{
      const v=read(k),range=caps[k];
      set({key:k,label:labels[i],text:+v.toFixed(2)+units[i],value:norm(k,v,range),
        rest:norm(k,[1000,0,-18,1,100][i],range),disabled:disabled||range[0]===range[1]});
      const b=$('studioDials').querySelector('[data-parameter="'+k+'"]');
      b?.setAttribute('aria-pressed',String(selected===k));
    });
    const points=line(selected),range=caps[selected];
    const y=v=>46-40*norm(selected,v,range);
    const data=Array.from({length:101},(_,i)=>i*5+','+y(points?valueAt(points,i):read(selected))).join(' ');
    $('paramPlot').innerHTML='<polyline fill="none" stroke="#ffbf81" stroke-width="2" points="'+data+'"/>'+
      '<path d="M'+time()*5+' 0v52" stroke="#ffffdc"/>'+(points??[]).map(([t,v])=>'<circle cx="'+Math.max(4,Math.min(496,5*t))+'" cy="'+y(v)+'" r="4" fill="#ffcf9d"/>').join('');
    $('paramPosition').textContent=time()+'%';
    Object.assign($('paramNumber'),{min:range[0],max:range[1],step:.01,value:read(selected).toFixed(2),disabled});
    $('eraseParam').disabled=disabled||!points;
    $('armParam').disabled=disabled;
    $('armParam').setAttribute('aria-pressed',String(write));
    $('writeStatus').textContent=labels[parameters.indexOf(selected)]+' · '+(points?points.length+' points':'Stage target')+
      (disabled?' · locked':write?' · turn a knob to write at '+time()+'%':' · Write point is off');
  }
  const sync=next=>{
    if(state?.patch!==next?.patch){write=false;selected='gain';$('paramTime').value=50}
    touch?.update(next);state=next;paint();
  };
  sync.cancel=touch?.cancel;return sync;
}
