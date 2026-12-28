// An inspectable view of the decision that the audio queue is using.
// The bright trace is the target. Dim traces show the alternatives.
const conductNames=['Flow','Buildup','Breakdown','Drop'];
const conductPicks=['Deck A','Deck B','Both','Rest','Auto','Focus','Other','Scene'];
let conductView;

function buildConduct(rack){
  rack.classList.add('conducting');
  rack.innerHTML='<div class="cpTools"><strong id="conductState">Listening</strong>'+
    '<button id="editRules" aria-haspopup="dialog">Edit rules <svg><use href="#i-next"/></svg></button>'+
    '<button id="sceneMap" aria-haspopup="dialog">Phrases <svg><use href="#i-next"/></svg></button></div>'+
    '<div id="choiceBank"><div id="reading"><b id="readA"></b><b id="readB"></b>'+
    '<span id="decisionLength"></span></div><div id="partChoices"></div></div>';
  $('editRules').onclick=()=>editor.open('conduct',conductView.index);
  $('sceneMap').hidden=!plan.phrase;
  $('sceneMap').disabled=true;
  $('sceneMap').onclick=()=>$('phraseBar').click();
  const parts=stemNames.map((name,k)=>{
    const key=name.toLowerCase();
    const el=document.createElement('button');
    el.className='choice';
    el.dataset.role=key;
    el.style.setProperty('--role',stemInk[k]);
    el.innerHTML='<span class="choiceName"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+stemPaths[k]+'"/></svg>'+name+
      '</span><b class="choiceResult"></b><canvas width="480" height="88" aria-hidden="true"></canvas>'+
      '<span class="choicePolicy"></span>';
    const cycle=[4,0,1,2,3,5,6,7];
    el.onclick=e=>{
      // Change the rule currently displayed, even if a new beat is queued.
      const i=conductView.index, pick=plan.conduct.rules[i].sources[k];
      const next=cycle[(cycle.indexOf(pick)+(e.shiftKey?7:1))%cycle.length];
      editStripScore(carbonSyntax(source).setArrange(i,{[key]:next}));
    };
    $('partChoices').append(el);
    return {el,policy:el.querySelector('.choicePolicy'),result:el.querySelector('.choiceResult'),
      ctx:el.querySelector('canvas').getContext('2d')};
  });
  conductView={parts,index:0};
}

function drawConduct(frame,row){
  const v=conductView, live=frame.stems?.conductor;
  const solo=row.playA!==row.playB;
  const c=live??(!row.playA&&!row.playB?v.preview:undefined);
  const {every,fade,rules}=plan.conduct;
  $('sceneMap').disabled=$('phraseBar').disabled;
  v.index=c?rules.findIndex(rule=>rule.section===c.section):0;
  const rule=rules[v.index];
  put($('conductState'),solo?'Single deck':!c?'Listening':conductNames[v.index]);
  put($('decisionLength'),solo?'Play both to combine':(live?'':'Preview · ')+
    'Every '+every+(every===1?' beat':' beats')+' · '+fade+' beat fade');
  const parts=v.parts;
  for(const [i,node] of [$('readA'),$('readB')].entries()){
    const ev=c?.evidence[i],focused=c?.focus===i;
    const section=ev?ev.section[0].toUpperCase()+ev.section.slice(1):'';
    put(node,letters[i]+' · '+(ev?section:'—'));
    const confidence=ev?.confidence?round(100*ev.confidence)+'%':'';
    if(node.dataset.strength!==confidence)node.dataset.strength=confidence;
    node.classList.toggle('focus',focused);
    node.title=(focused?'Focus · ':'')+section+(ev?.confidence?' · '+round(ev.confidence*100)+'% confidence':'');
  }
  if(v.last!==c?.evidence || v.rule!==rule || v.reduced!==reduced){
    v.last=c?.evidence;
    v.rule=rule;
    v.reduced=reduced;
    for(const [k,{el,policy,result,ctx}] of parts.entries()){
      const pick=c?.sources[k], action=conductPicks[rule.sources[k]];
      put(policy,action);
      put(result,pick==null?'—':['A','B','A + B','Rest'][pick]);
      el.dataset.pick=pick??'';
      el.disabled=!c;
      el.title=conductNames[v.index]+' · '+stemNames[k]+' · '+action+
        (c?' → '+conductPicks[pick]:'')+' · Click to cycle, Shift-click to reverse';
      el.setAttribute('aria-label',el.title);
      ctx.clearRect(0,0,480,88);
      if(!c)continue;
      for(let d=0;d<2;d++){
        const trace=c.evidence[d].trace[k];
        ctx.fillStyle=plan.decks[d].ink;
        ctx.globalAlpha=(pick===d||pick===2) ? .96 : .27;
        for(let j=0;j<trace.length;j++){
          const h=Math.max(1,trace[j]*41);
          ctx.fillRect(j*10+1,d?46:42-h,7,h);
        }
      }
    }
  }
  const track=$('partChoices');
  track.classList.toggle('moving',!!live&&!reduced);
  if(live&&!reduced)track.style.setProperty('--elapsed',(100*live.elapsed/every).toFixed(2)+'%');
  for(const view of views)for(const {index:j,row:strip} of view.parts)
    strip.classList.toggle('unrouted',!!live && frame.stems.scene.weights[j]===0);
}
