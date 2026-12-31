// Draw the exact envelope shapes produced by Blood, sampled only when a
// schedule changes. The cursor uses the same source beat as the audio.
const relayCharts=new WeakMap();
function relayChart(c,w,y,relay,large){
  const {schedule,beat,weights}=relay;
  const {duration,from,to}=(transport.runtimePlan??plan).transition;
  let chart=relayCharts.get(schedule);
  if(!chart){
    const neutral=new Float64Array(8);
    chart=schedule.map(({start,fade},k)=>{
      const lane=[];
      for(let j=0;j<=32;j++){
        const at=Math.min(duration,start+fade*j/32);
        const gains=engine.carbon.relayFrame(transport.runtimePlan??plan,neutral,schedule,at).weights;
        lane.push([at,gains[k],gains[k+4]]);
      }
      return [[0,Number(!from),from],...lane,[duration,Number(!to),to]];
    });
    relayCharts.set(schedule,chart);
  }
  const narrow=w<445,pad=large?12:4;
  const x0=pad+(narrow?59:81),x1=w-pad-(narrow?54:large?136:111);
  const top=large?25:2,height=(y-top-2)/4;
  const x=t=>x0+(x1-x0)*t/duration;
  const size=large&&!narrow?12:10;
  c.textBaseline='middle';
  c.lineJoin='round';
  c.font=size+'px monospace';
  const ticks=Math.max(1,Math.ceil(duration/Math.max(1,(x1-x0)/42)));
  for(let j=0;j<=duration;j++){
    const xx=x(j);
    c.fillStyle=j%4===0?'#93b6d540':'#93b6d516';
    c.fillRect(xx,top,1,y-top);
    if(large && (j===duration || j%ticks===0 && duration-j>=ticks)){
      c.fillStyle='#a8bada';c.textAlign='center';c.fillText('+'+j,xx,14);
    }
  }
  for(const [k,lane] of schedule.entries()){
    const mid=top+(k+.5)*height,lo=mid+height*.30,amp=height*.6;
    c.textAlign='left';
    c.font='bold '+size+'px monospace';
    c.fillStyle=stemInk[k];
    c.fillText(stemNames[k].toUpperCase(),pad,mid);
    c.fillStyle='#dbe6f4';c.textAlign='right';
    c.font=size+'px monospace';
    const label='+'+lane.start;
    if(narrow && large){
      c.fillText(label,w-pad,mid-7);
      c.fillStyle='#b1bfd5';c.fillText(lane.curve.toUpperCase(),w-pad,mid+6);
    }else{
      c.fillText(narrow?label:lane.curve.toUpperCase()+'  '+label,w-pad,mid);
    }
    c.fillStyle=stemInk[k]+'1c';
    c.fillRect(x(lane.start),mid-height*.46,x(lane.start+lane.fade)-x(lane.start),height*.92);
    for(const i of [from,to]){
      c.beginPath();
      for(const point of chart[k])c.lineTo(x(point[0]),lo-point[1+i]*amp);
      c.strokeStyle=plan.decks[i].ink;
      c.lineWidth=large?1.8:1.45;
      c.stroke();
      c.lineTo(x1,lo);c.lineTo(x0,lo);c.closePath();
      c.fillStyle=plan.decks[i].ink+'26';c.fill();
      if(weights && weights[k+4*i]>.01){
        c.beginPath();c.arc(x(beat),lo-amp*weights[k+4*i],large?3.5:2.4,0,Math.PI*2);
        c.fillStyle=plan.decks[i].ink;c.fill();
      }
    }
  }
  if(weights){
    c.fillStyle='#fff1d8';c.fillRect(x(beat)-.7,top,1.4,y-top);
  }
}
// The two plot lines are the pre-duck equal-power levels. The larger
// inspector also shows where the selected overlap lies on each source.
function bridgePlot(canvas,h,large){
  canvas.classList.toggle('relayChart',!!h.relay);
  const w=canvas.clientWidth,y=canvas.clientHeight;
  if(!w||!y)return;
  const scale=min(2,devicePixelRatio||1);
  if(canvas.width!==round(w*scale)||canvas.height!==round(y*scale)){
    canvas.width=round(w*scale);canvas.height=round(y*scale);
  }
  const c=canvas.getContext('2d');
  c.setTransform(scale,0,0,scale,0,0);
  c.clearRect(0,0,w,y);
  if(h.relay){
    c.save();relayChart(c,w,y,h.relay,large);c.restore();
    return;
  }
  const {duration,from,tension}=(transport.runtimePlan??plan).transition;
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
  const {from,to,duration,arrive,resolve}=(transport.runtimePlan??plan).transition;
  const heading=letters[from]+' → '+letters[to];
  const label=titleCase(arrive);
  const pair=h.pair;
  const next=h.phase==='waiting',landed=h.phase==='landed';
  const remaining=Math.ceil(h.remaining);
  const title=!pair?'Finding a '+arrive:landed?letters[to]+' leads':heading+' · '+label;
  const sub=!pair?'No pair in range':landed?(resolve==='native_key'?'Native key':'Matched key'):
    next?'Mix in '+(remaining-duration)+' beats':remaining+' beats to go';
  const override=h.direction==='hold'?'Routing held':h.direction==='manual'?'Manual crossfader':null;
  put($('upcoming'),override??title);
  put($('when'),!override&&manual>=0?(h.relay?'Manual balance':'Manual mix'):sub);
  put($('places'),pair?placePair(pair):heading);
  put($('correction'),override?title:!pair?'Edit cues':h.phase==='mixing'?round(h.progress*100)+'% complete':duration+(h.relay?' beat relay':' beat fade'));
  $('phraseBar').disabled=false;
  displayed={handoff:h,phrase:row.phrase??forecast,focus:pair};
  bridgePlot($('paths'),h,false);
}
function showTransitionMap(h){
  const {from,to,duration,anticipate,arrive,harmony,resolve,bass}=(transport.runtimePlan??plan).transition;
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
  put($('bridgeMode'),h.relay?'Stem relay · '+mode:(bass==='exchange'?'Bass exchange':'Bass blend')+' · '+mode);
  put($('bridgeStart'),letters[from]+' leads');
  put($('bridgeEnd'),letters[to]+' leads');
  let selected=h.pair;
  const previews=new Map([[selected,h.relay]]);
  const paint=()=>{
    plotMap($('mapPlot'),{route:{pairs:selected?[selected]:[]}},selected,true);
    if(!selected)return;
    if(h.relay&&!previews.has(selected)){
      const schedule=engine.carbon.handoff.relayFor(engine.carbon,transport.runtimePlan??plan,decks,selected);
      if(schedule)previews.set(selected,{schedule});
    }
    const relay=previews.get(selected);
    const canvas=$('bridgeCurve');
    canvas.setAttribute('aria-label',relay?relay.schedule.map(l=>l.role+' '+l.curve+
      ' from beat '+l.start+' over '+l.fade+' beats').join(', '):'Outgoing and incoming gain through the transition');
    bridgePlot(canvas,{...h,relay},true);
  };
  const info=h.pair?
    duration+' beats · '+titleCase(harmony)+' keys · '+anticipate+' beats ahead. '+
      (h.options.length>1?'Ranked by key fit, section confidence, tempo and cue distance.':'One matching pair in range.'):
    'No shared '+arrive+' with enough room for a '+duration+'-beat fade in the next '+anticipate+' beats. Add cues in Phrases or adjust the lookahead.';
  put($('mapInfo'),info+(h.relay?' Shaded bands show each fade. Times are beats from the start of the handoff.':''));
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
