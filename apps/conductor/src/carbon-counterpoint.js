// The arrangement is a view of the compiled score. Cell edits patch a
// single source token and requeue only gain automation on the running buses.
const sceneSources=['A','B','A + B','–'];
let sceneView;

function paintCell(button,i,k){
  const pick=plan.counterpoint.scenes[i].sources[k];
  button.dataset.pick=pick;
  put(button,sceneSources[pick]);
  const name=['Deck A','Deck B','Both decks','Rest'][pick];
  button.title='Scene '+(i+1)+' · '+stemNames[k]+' · '+name+' · Click to cycle, Shift-click to reverse';
  button.setAttribute('aria-label',button.title);
}

function buildScenes(){
  const cp=plan.counterpoint, rack=$('sceneRack');
  const present=!!cp && !plan.transition?.enabled;
  const lock=$('sceneLock'), on=!!cp?.enabled;
  lock.hidden=rack.hidden=!present;
  document.body.classList.toggle('counterpoint',present);
  const balance=on||!!(plan.relay && engine.carbon.handoff.ready(plan));
  $('auto').lastChild.nodeValue=balance?'Auto balance':'Auto mix';
  $('auto').title=balance?'Centre both deck levels (M)':'Follow the crossfader curve in the score';
  $('mix').setAttribute('aria-label',balance?'Balance decks A and B':'Crossfader from A to B');
  sceneView=conductView=undefined;
  rack.classList.remove('conducting');
  rack.replaceChildren();
  for(const v of views)for(const {row} of v.parts)row.classList.remove('unrouted');
  const assisted=present && on && plan.conduct;
  put($('sceneLabel'),assisted?'Adaptive':'Scenes');
  lock.title=assisted?'Switch between adaptive and written scenes (C)':'Toggle Counterpoint scenes (C)';
  lock.setAttribute('aria-pressed',assisted?assisted.enabled:on);
  lock.onclick=cp?()=>liveEdit(carbonSyntax(source).setCounterpoint(!plan.counterpoint.enabled)):null;
  if(!present)return;
  $('handoffLock').hidden=$('phraseBar').hidden=true;
  rack.classList.toggle('bypassed',!on);
  if(assisted){
    lock.onclick=()=>liveEdit(carbonSyntax(source).setConduct({enabled:!plan.conduct.enabled}));
    if(assisted.enabled)return buildConduct(rack);
  }
  rack.innerHTML='<div class="cpTools"><strong id="sceneState"></strong>'+
    '<button id="editScenes" aria-haspopup="dialog">Edit scenes <svg><use href="#i-next"/></svg></button>'+
    '<button id="sceneMap" aria-haspopup="dialog">Phrases <svg><use href="#i-next"/></svg></button></div>'+
    '<div class="cpLabels"><span class="tag">Beat</span></div><div class="cpScroll"><div id="sceneGrid"></div></div>';
  $('editScenes').onclick=()=>editor.open('scenes',sceneView.index??0);
  $('sceneMap').hidden=!plan.phrase;
  $('sceneMap').onclick=()=>$('phraseBar').click();
  stemNames.forEach((name,k)=>{
    const el=document.createElement('span');
    el.style.setProperty('--part',stemInk[k]);
    el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+stemPaths[k]+'"/></svg>'+name;
    rack.querySelector('.cpLabels').append(el);
  });
  const grid=$('sceneGrid');
  const columns=cp.scenes.map(({beat,fade,sources},i)=>{
    const span=(cp.scenes[i+1]?.beat??plan.cycle)-beat;
    const col=document.createElement('div');
    col.className='cpColumn';
    col.style.flexGrow=String(span);
    const head=document.createElement('button');
    head.className='cpHead';
    head.dataset.scene=i;
    head.title='Edit scene '+(i+1)+' · Score offset '+beat+' beats · Fade '+fade+' beats';
    head.setAttribute('aria-label',head.title);
    head.setAttribute('aria-haspopup','dialog');
    head.innerHTML='<span>'+pad(Number((beat+1).toFixed(8)))+'</span><i></i><small>'+fade+' beat fade</small>';
    head.onclick=()=>editor.open('scenes',i);
    col.append(head);
    sources.forEach((_,k)=>{
      const key=stemNames[k].toLowerCase();
      const el=document.createElement('button');
      el.className='cpCell';
      el.dataset.scene=i;
      el.dataset.role=key;
      paintCell(el,i,k);
      el.onclick=e=>{
        const pick=plan.counterpoint.scenes[i].sources[k];
        editStripScore(carbonSyntax(source).setScene(i,{[key]:(pick+(e.shiftKey?3:1))%4}));
        paintCell(el,i,k);
      };
      col.append(el);
    });
    grid.append(col);
    return {col,beat,span};
  });
  sceneView={columns,index:null,scroller:grid.parentElement};
}

function drawScenes(frame,row){
  if(conductView)return drawConduct(frame,row);
  if(!sceneView)return;
  const {columns}=sceneView;
  const runtime=transport.runtimePlan??plan;
  const cp=runtime.counterpoint;
  const solo=row.playA!==row.playB;
  let state=frame.stems?.scene;
  // A paused cursor previews the held position without opening audio buses.
  if(!row.playA&&!row.playB&&cp.enabled){
    state=engine.carbon.stemFrame(Array(8).fill(0),runtime,(runtime.master?frame.b:frame.a).beat,true).scene;
  }
  const index=state?.index??null;
  const lead=runtime.master?frame.b:frame.a;
  put($('sceneState'),!cp.enabled?'Bypassed':solo?'Single deck':!state?'Standby':
    (lead.beat<0?'Pickup · ':'Scene ')+pad(index+1));
  if(index!==sceneView.index){
    for(const [i,{col}] of columns.entries()){
      col.classList.toggle('current',i===index);
      col.firstChild.setAttribute('aria-current',i===index?'step':'false');
    }
    // Follow longer scores without moving a cell under the pointer or
    // taking focus away from a keyboard edit.
    const box=sceneView.scroller;
    if(!reduced && frame.stems?.scene && !box.matches(':hover,:focus-within')){
      const bounds=box.getBoundingClientRect(),pos=columns[index].col.getBoundingClientRect();
      if(pos.left<bounds.left || pos.right>bounds.right)box.scrollLeft+=pos.left-bounds.left;
    }
    sceneView.index=index;
  }
  if(state){
    const {col,beat,span}=columns[index];
    col.style.setProperty('--head',reduced?'0%':((state.beat-beat)*100/span).toFixed(3)+'%');
    col.classList.toggle('tracking',!reduced);
  }
  for(const v of views)for(const {index:j,row:strip} of v.parts)
    strip.classList.toggle('unrouted',!!frame.stems?.scene && frame.stems.scene.weights[j]===0);
}
