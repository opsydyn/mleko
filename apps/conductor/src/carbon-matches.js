// The paired rails stay in original recording time. The connecting curves
// are the itinerary of the running audio clock, including its next edit.
function sourceBeat(pair,deck){
  return (transport.runtimePlan??plan).master===deck?pair.leader:pair.follower;
}
function placePair(pair){
  return 'A '+sourceBeat(pair,0)+'  ↔  B '+sourceBeat(pair,1);
}
function changeText(pair){
  if(!pair.change)return 'No edit';
  return letters[1-(transport.runtimePlan??plan).master]+(pair.change>0?' skips ':' repeats ')+Math.abs(pair.change)
    +(Math.abs(pair.change)===1?' beat':' beats');
}
function titleCase(name){return name[0].toUpperCase()+name.slice(1)}
function plotMap(canvas,phrase,focus,large=false){
  const scale=Math.min(2,devicePixelRatio||1);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(canvas.width!==w*scale||canvas.height!==h*scale){
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  }
  const c=canvas.getContext('2d');
  c.setTransform(scale,0,0,scale,0,0);
  c.clearRect(0,0,w,h);
  if(!decks.every(Boolean))return;
  const inset=large?17:9, span=w-inset*2;
  const y=large?[32,h-32]:[12,h-12];
  const colors=plan.decks.map(d=>d.ink);
  const x=(i,t)=>inset+t/decks[i].scan.duration*span;
  const pos=(i,beat)=>x(i,decks[i].grid.secondsAt(beat));
  for(const pair of phrase?.route.pairs??[]){
    const left=pos(0,sourceBeat(pair,0)),right=pos(1,sourceBeat(pair,1));
    const ink=c.createLinearGradient(left,y[0],right,y[1]);
    ink.addColorStop(0,colors[0]);ink.addColorStop(.5,'#cfb6ff');ink.addColorStop(1,colors[1]);
    c.beginPath();c.moveTo(left,y[0]);c.bezierCurveTo(left,h*.54,right,h*.46,right,y[1]);
    c.strokeStyle=ink;c.globalAlpha=focus===pair?1:.55;c.lineWidth=focus===pair?2:1.3;c.stroke();
  }
  for(const [i,d] of decks.entries()){
    const ink=colors[i],py=y[i],duration=d.scan.duration;
    const head=x(i,transport.state(i).time);
    c.fillStyle=ink;c.globalAlpha=.32;c.fillRect(inset,py-.5,span,1);
    c.globalAlpha=.83;c.fillRect(inset,py-.75,head-inset,1.5);
    const end=d.grid.beatAt(duration),length=plan.phrase.length;
    const stride=Math.max(1,Math.ceil((end-d.grid.beatAt(0))/span*5));
    c.globalAlpha=.44;
    for(let b=0;b<=end;b+=stride){
      const px=pos(i,b),size=b%length===0?4:2;
      c.fillRect(px,py-size,1,size*2);
    }
    let until=-1;
    for(const marker of d.grid.markers||[]){
      const px=x(i,marker.time);
      const chosen=focus&&marker.beat===sourceBeat(focus,i);
      c.globalAlpha=chosen?1:marker.confidence>=plan.phrase.confidence?.84:.38;
      c.lineWidth=1.45;c.strokeStyle=ink;
      const r=chosen?6.4:4.4;
      c.fillStyle=chosen?ink:'#070c18';c.beginPath();
      if(marker.kind==='drop'){
        c.moveTo(px,py-r);c.lineTo(px+r,py);c.lineTo(px,py+r);c.lineTo(px-r,py);
      }else{
        const dir=marker.kind==='buildup'?1:-1;
        c.moveTo(px,py-dir*r);c.lineTo(px+r,py+dir*r*.7);c.lineTo(px-r,py+dir*r*.7);
      }
      c.closePath();c.fill();c.stroke();
      if(large && px>until){
        c.fillStyle=ink;c.font='11px monospace';c.textAlign='center';
        c.fillText(marker.beat,px,py+(i?22:-13));
        until=px+34;
      }
    }
    c.globalAlpha=1;c.fillStyle='#fff2df';c.fillRect(head-1,py-8,2,16);
  }
}
function showMatches(frame,row){
  const phrase=row.phrase??forecast;
  const beat=((transport.runtimePlan??plan).master?frame.b:frame.a).beat;
  const landed=phrase?.last && beat-phrase.last.leader<1;
  const focus=landed?phrase.last:phrase?.next;
  let title='Beat lock only',when='No shared cue',places='View sections',detail='Phrase map';
  if(!plan.lock?.enabled){title='Free playback';when='Beat lock off'}
  else if(!plan.phrase.enabled){title='Phrase lock off';when='Following beats'}
  else if(!decks.every(Boolean)){title='Analysing';when='Waiting for audio'}
  else if(row.reason==='pulse'){title='Waiting for tempo';when='Check source grids'}
  else if(row.reason==='range'||row.reason==='short'){title='No beat lock';when='Check tempo or length'}
  else if(focus){
    title=(landed?titleCase(focus.kind)+' aligned':'Next '+focus.kind);
    const count=Math.max(1,Math.ceil(phrase.remaining));
    when=landed?'On the grid':'In '+count+(count===1?' beat':' beats');
    places=placePair(focus);
    detail=landed?'Matched':phrase.pending?.leader===focus.leader?changeText(focus):'In phase';
  }else if(row.playA!==row.playB){title='Standing by';when='Play both to match'}
  else if(phrase?.last){title='In phase';when='No further pair'}
  displayed={phrase,focus};
  $('phraseBar').disabled=!decks.every(Boolean);
  put($('upcoming'),title);put($('when'),when);put($('places'),places);put($('correction'),detail);
  plotMap($('paths'),phrase,focus);
}
function showAlignment(){
  const {phrase,focus}=displayed;
  $('bridgePlot').hidden=true;
  if(displayed.handoff)return showTransitionMap(displayed.handoff);
  put($('mapTitle'),'Section matches');
  put($('alignment').querySelector('header .tag'),'Carbon  /  Phrase lock');
  put($('alignment').querySelector('footer span'),'Cue both decks up to four beats before the match.');
  put($('editMatches'),'Edit phrases');
  const pairs=phrase?.route.pairs??[];
  const items=$('mapPairs');
  items.replaceChildren();
  $('mapNames').replaceChildren(...decks.map((d,i)=>{
    const el=document.createElement('strong');
    el.textContent=letters[i]+'  ·  '+d.name;el.style.color=plan.decks[i].ink;return el;
  }));
  put($('mapInfo'),pairs.length
    ?'Source beats from the current plan. '+letters[(transport.runtimePlan??plan).master]+' leads. The follower can skip or repeat whole beats between matches.'
    :'No section pair is scheduled here. Check both tempo grids and the confidence threshold, or add cues in Edit phrases.');
  for(const pair of pairs){
    const row=document.createElement('div'),label=document.createElement('strong'),beats=document.createElement('span');
    const detail=document.createElement('small'),cue=document.createElement('button');
    row.className='pairLine';
    const manual=decks.some((d,i)=>d.grid.markers?.find(m=>m.beat===sourceBeat(pair,i))?.manual);
    label.textContent=titleCase(pair.kind);
    beats.textContent=placePair(pair);
    detail.textContent=(manual?'Score cue':round(pair.confidence*100)+'% confidence')+' · '+changeText(pair);
    cue.textContent='Cue both';
    cue.onclick=()=>{
      $('alignment').close();
      if(!transport.cuePair(pair))notify('The pair is outside this recording.');
    };
    row.onpointerenter=row.onfocusin=()=>plotMap($('mapPlot'),phrase,pair,true);
    row.append(label,beats,detail,cue);items.append(row);
  }
  $('alignment').showModal();
  const paint=()=>plotMap($('mapPlot'),phrase,focus,true);
  paint();
  const observer=new ResizeObserver(paint);
  observer.observe($('mapPlot'));
  $('alignment').addEventListener('close',()=>{observer.disconnect();refresh();},{once:true});
}
$('phraseBar').onclick=showAlignment;
$('mapClose').onclick=()=>$('alignment').close();
$('editMatches').onclick=()=>{
  $('alignment').close();editor.open();
  document.querySelector($('bridgePlot').hidden?'[data-view=phrases]':'[data-view=handoff]').click();
};
