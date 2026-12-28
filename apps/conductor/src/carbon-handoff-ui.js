// The two plot lines are the pre-duck equal-power levels. The larger
// inspector also shows where the selected overlap lies on each source.
function bridgePlot(canvas,h,large){
  const w=canvas.clientWidth,y=canvas.clientHeight;
  if(!w||!y)return;
  const scale=min(2,devicePixelRatio||1);
  if(canvas.width!==round(w*scale)||canvas.height!==round(y*scale)){
    canvas.width=round(w*scale);canvas.height=round(y*scale);
  }
  const c=canvas.getContext('2d');
  c.setTransform(scale,0,0,scale,0,0);
  c.clearRect(0,0,w,y);
  const {duration,from,tension}=plan.transition;
  const pad=large?17:7,width=w-pad*2,base=y-(large?17:6),height=y-(large?34:12);
  const phase=t=>tension==='linear'?t:t*t*(3-2*t);
  const x=t=>pad+width*t;
  const pos=(i,t)=>base-height*Math.sin(Math.PI*.5*(i===from?1-phase(t):phase(t)));
  const len=large?duration:Math.min(32,duration);
  for(let j=0;j<=len;j++){
    const px=round(x(j/len));
    c.fillStyle=j===len/2?'#ffe2b788':j%4===0?'#8291b657':'#8291b626';
    c.fillRect(px,base-height-2,1,height+4);
  }
  for(let i=0;i<2;i++){
    const ink=plan.decks[i].ink;
    c.beginPath();c.moveTo(x(0),pos(i,0));
    for(let j=1;j<=160;j++)c.lineTo(x(j/160),pos(i,j/160));
    c.lineWidth=large?2.2:1.65;c.strokeStyle=ink;c.stroke();
    c.lineTo(x(1),base);c.lineTo(x(0),base);c.closePath();
    const fill=c.createLinearGradient(0,base-height,0,base);
    fill.addColorStop(0,ink+'42');fill.addColorStop(1,ink+'06');c.fillStyle=fill;c.fill();
    c.beginPath();c.arc(x(h.progress),pos(i,h.progress),large?5:3.4,0,Math.PI*2);
    c.fillStyle=ink;c.fill();
  }
  c.fillStyle='#fff5e6';
  c.fillRect(x(h.progress)-.65,base-height-5,1.3,height+10);
}
function showHandoff(h,row){
  const {from,to,duration,arrive,resolve}=plan.transition;
  const heading=letters[from]+' → '+letters[to];
  const label=titleCase(arrive);
  const pair=h.pair;
  const next=h.phase==='waiting',landed=h.phase==='landed';
  const remaining=Math.ceil(h.remaining);
  const title=!pair?'Finding a '+arrive:landed?letters[to]+' leads':heading+' · '+label;
  const sub=!pair?'No pair in range':landed?(resolve==='native_key'?'Native key':'Matched key'):
    next?'Mix in '+(remaining-duration)+' beats':remaining+' beats to go';
  put($('upcoming'),title);
  put($('when'),manual>=0?'Manual mix':sub);
  put($('places'),pair?placePair(pair):heading);
  put($('correction'),!pair?'Edit cues':h.phase==='mixing'?round(h.progress*100)+'% complete':duration+' beat fade');
  $('phraseBar').disabled=false;
  displayed={handoff:h,phrase:row.phrase??forecast,focus:pair};
  bridgePlot($('paths'),h,false);
}
function showTransitionMap(h){
  const {from,to,duration,anticipate,arrive,harmony,resolve,bass}=plan.transition;
  const mode=resolve==='native_key'?'Native key':'Matched key';
  const title=letters[from]+' → '+letters[to];
  put($('mapTitle'),title+' · '+titleCase(arrive));
  put($('alignment').querySelector('header .tag'),'Carbon  /  Handoff');
  put($('alignment').querySelector('footer span'),'Cue mix positions both decks at the start of the fade.');
  put($('editMatches'),'Edit handoff');
  $('mapNames').replaceChildren(...decks.map((d,i)=>{
    const el=document.createElement('strong');
    el.textContent=letters[i]+'  ·  '+d.name;el.style.color=plan.decks[i].ink;return el;
  }));
  const items=$('mapPairs');items.replaceChildren();
  $('bridgePlot').hidden=!h.pair;
  put($('bridgeMode'),(bass==='exchange'?'Bass exchange':'Bass blend')+' · '+mode);
  put($('bridgeStart'),letters[from]+' leads');
  put($('bridgeEnd'),letters[to]+' leads');
  let selected=h.pair;
  const paint=()=>{
    plotMap($('mapPlot'),{route:{pairs:selected?[selected]:[]}},selected,true);
    if(selected)bridgePlot($('bridgeCurve'),h,true);
  };
  const info=h.pair?
    duration+' beats · '+titleCase(harmony)+' keys · '+anticipate+' beats ahead. '+
      (h.options.length>1?'Ranked by key fit, section confidence, tempo and cue distance.':'One matching pair in range.'):
    'No shared '+arrive+' with enough room for a '+duration+'-beat fade in the next '+anticipate+' beats. Add cues in Phrases or adjust the lookahead.';
  put($('mapInfo'),info);
  for(const pair of h.options){
    const row=document.createElement('div'),name=document.createElement('strong'),
      beats=document.createElement('span'),detail=document.createElement('small'),cue=document.createElement('button');
    row.className='pairLine';
    name.textContent=pair===h.pair?'Selected':'Alternative';
    beats.textContent=placePair(pair);
    const pitch=pair.interval?(pair.interval<0?'−':'+')+Math.abs(pair.interval)+' st':'No shift';
    detail.textContent=(pair.manual?'Score cue':round(pair.confidence*100)+'% cue confidence')+' · '+pitch;
    cue.textContent='Cue mix';
    cue.onclick=()=>{
      $('alignment').close();
      if(!transport.cueHandoff(pair))notify('This transition is outside the recording.');
      else mix(-1);
    };
    row.onpointerenter=row.onfocusin=()=>{selected=pair;paint();};
    row.append(name,beats,detail,cue);items.append(row);
  }
  $('alignment').showModal();
  paint();
  const observer=new ResizeObserver(paint);
  observer.observe($('mapPlot'));
  $('alignment').addEventListener('close',()=>{observer.disconnect();refresh();},{once:true});
}
