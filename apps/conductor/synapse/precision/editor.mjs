import {initial,score,validate} from './curves.mjs';
import {windows,advise} from './advice.mjs';
import {graph} from './graph.mjs';
const $=id=>document.getElementById(id);
const button=(text,action)=>{
  const b=document.createElement('button');b.textContent=text;b.onclick=action;return b;
};
export function precisionEditor({studio,curve,pair,policy,edit,seek,review,stop}){
  let patch,layout,active,origin,locked,dirty;
  const code=$('sectionCode'),strip=$('sectionLane'),advisor=$('phraseAdvisor');
  const clips=()=>patch.precision.clips;
  const current=()=>clips().find(c=>c.phrase===active.phrase);
  const limit=w=>policy().automation[w.role];
  const points=()=>policy().precision.points;
  const parse=(text,w)=>validate(curve(text),w,limit(w),points(),policy().correction);
  const activeTarget=(c,k,v,neutral)=>c.direct?.[k]?.some(([,x])=>x!==neutral)??(v!==neutral);
  const enabled=c=>[['eq',activeTarget(c,'gain',patch.gain,0)],['dynamics',activeTarget(c,'ratio',patch.ratio,1)],['width',activeTarget(c,'spread',patch.width,100)]]
    .some(([k,on])=>on&&c[k].some(([,v])=>v>0));
  const invalid=()=>clips().find(c=>!enabled(c));
  const paintGraph=graph(()=>{
    dirty=false;
    edit(active.phrase);paint(false);
  });
  function paint(timeline=true){
    const c=current();
    if(!dirty)code.value=score(c);
    code.readOnly=locked;
    $('applyEnvelope').hidden=locked;$('resetEnvelope').hidden=!dirty;
    $('exportEnvelope').hidden=!locked;
    $('omitPhrase').disabled=locked||dirty||active.phrase===origin;
    $('sectionError').textContent=dirty?'Apply or undo your text edit.':invalid()?'Enable a non-neutral effect on phrase '+invalid().phrase+' or exclude it.':'';
    $('sectionHint').textContent='P'+active.phrase+' · '+active.role+' · '+active.at.toFixed(2)+' s · '+clips().length+' included · '+patch.precision.fade+' ms fade';
    paintGraph(c,limit(active),points(),locked||dirty);
    for(const input of $('targetInputs').querySelectorAll('input'))input.disabled=locked||dirty;
    studio?.dials({patch,clip:c,window:active,pair:pair(),stop,curve,policy:policy(),disabled:locked||dirty,apply});
    if(!timeline)return;
    const length=pair().lengths[0],scroll=$('sectionScroll');
    strip.style.minWidth=Math.min(160000,Math.ceil(90*length/Math.min(...layout.map(w=>w.duration))))+'px';
    const included=new Set(clips().map(c=>c.phrase));
    strip.replaceChildren(...layout.map(w=>{
      const exists=included.has(w.phrase);
      const b=button((exists?'':'＋ ')+'P'+w.phrase+'\n'+w.role,()=>choose(w));
      b.disabled=dirty||!limit(w)||(locked&&!exists);
      b.setAttribute('aria-pressed',String(active===w));
      b.title=(exists?'Audition':'Add')+' phrase '+w.phrase+' at '+w.at.toFixed(2)+' s';
      b.style.left=100*w.at/length+'%';b.style.width=100*w.duration/length+'%';
      b.style.setProperty('--depth',exists?'100%':'0%');
      return b;
    }));
    const b=strip.children[layout.indexOf(active)];
    if(b.offsetLeft<scroll.scrollLeft||b.offsetLeft+b.offsetWidth>scroll.scrollLeft+scroll.clientWidth)
      scroll.scrollLeft=b.offsetLeft-(scroll.clientWidth-b.offsetWidth)/2;
  }
  function choose(w){
    active=w;
    if(!current()){
      const c=initial(w.phrase,Math.min(limit(w),patch.amount),patch);
      clips().push(parse(score(c),w));clips().sort((a,b)=>a.at-b.at);edit(w.phrase);
    }
    paint();seek(w.row);
  }
  function targets(){
    const p=policy().correction;
    const rows=[['hz','Hz',40,16000,1],['gain','EQ dB',-p.eq,p.eq,.1],['threshold','dBFS',-48,-6,1],['ratio','Ratio',1,p.ratio,.1],['width','Width %',100-p.width,100+p.width,1]];
    $('targetInputs').replaceChildren(...rows.map(([key,label,min,max,step])=>{
      const host=document.createElement('label'),input=document.createElement('input');
      Object.assign(input,{type:'number',min,max,step,value:patch[key]});
      input.dataset.target=key;
      input.onchange=()=>{
        if(!input.value||!input.checkValidity()){input.value=patch[key];return}
        patch[key]=Number(input.value);edit();paint(false);
      };
      host.append(label,input);return host;
    }));
  }
  $('omitPhrase').onclick=()=>{
    clips().splice(clips().indexOf(current()),1);edit(active.phrase);
    choose(layout.find(w=>w.phrase===origin));
  };
  code.oninput=()=>{dirty=true;edit(active.phrase);paint()};
  $('resetEnvelope').onclick=()=>{dirty=false;edit(active.phrase);paint()};
  $('applyEnvelope').onclick=()=>apply(code.value);
  function apply(text){
    try{
      const c=parse(text,active);
      clips()[clips().indexOf(current())]=c;dirty=false;edit(active.phrase);paint();
    }catch(e){dirty=true;edit(active.phrase);paint();$('sectionError').textContent=e.message}
  };
  $('exportEnvelope').onclick=()=>{
    if(!patch||!locked)return;
    const link=document.createElement('a');
    link.download='Phrase-'+active.phrase+'.mleko';
    link.href=URL.createObjectURL(new Blob([score(current())+'\n'],{type:'text/plain'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  return {
    jump(phrase){
      const i=layout.findIndex(w=>w.phrase===phrase);
      if(i>=0&&!dirty&&!strip.children[i].disabled)choose(layout[i]);
    },
    get dirty(){return dirty||!!(patch&&invalid())},
    get selected(){return active?.phrase},
    get ids(){return patch?clips().map(c=>c.phrase):[]},
    open(item,kept){
      patch=item.patch;locked=kept;dirty=false;
      layout=windows(pair());origin=item.row.phrase;
      active=layout.find(w=>w.phrase===origin);
      if(!patch.precision){
        const c=patch.suggested??initial(origin,patch.amount,patch.manual?{gain:1,ratio:2,width:101}:patch);
        patch.precision={fade:policy().automation.fade,clips:[parse(score(c),active)]};
      }
      $('targets').open=!!patch.manual&&!kept;
      targets();paint();
      return active.row;
    },
    lock(){locked=true;paint()},
    clear(){
      studio?.dials(null);patch=layout=active=null;dirty=false;code.value='';strip.replaceChildren();
      $('targetInputs').replaceChildren();$('curveGraph').replaceChildren();
    },
    advise(){
      advisor.replaceChildren();
      if(!pair())return;
      const choices=windows(pair()),select=document.createElement('select'),note=document.createElement('span');
      select.setAttribute('aria-label','Local phrase analysis');
      for(const w of choices)select.add(new Option('P'+w.phrase+' · '+w.role+' · '+w.at.toFixed(2)+' s',w.phrase));
      const inspect=button('Local suggestion',()=>{
        const w=choices[select.selectedIndex],p=policy();
        if(!p?.reference.permit||!p.instruments.taffeta||!p.reasoning.experiments)return;
        const result=advise(w,p);note.textContent=result.note;
        if(result.patch){
          const item={row:w.row,patch:result.patch,author:'Local analysis',key:JSON.stringify(result.patch)};
          review(item);
        }
      });
      select.onchange=()=>{note.textContent=''};
      const manual=button('New stage',()=>{
        const w=choices[select.selectedIndex],p=policy();
        if(!p?.reference.permit||!p.instruments.taffeta||!p.reasoning.experiments)return;
        const amount=Math.min(limit(w),80);
        if(!amount){note.textContent='This section is disabled in the score.';return}
        const patch={manual:true,id:'manual-P'+w.phrase,section:w.role,amount,hz:1000,gain:0,threshold:-18,ratio:1,width:100};
        note.textContent='Set a stage target before auditioning.';
        review({row:w.row,patch,author:'Manual',key:crypto.randomUUID()});
      });
      advisor.append(select,inspect,manual,note);
    }
  };
}
