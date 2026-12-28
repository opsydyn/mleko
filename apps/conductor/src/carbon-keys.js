// The inspector takes a still of the playing (or preview) clock. Inspecting
// an estimate never seeks either deck or changes the scheduled audio.
function keyName(key,full=false){
  if(key<0)return full?'Unpitched or unclear':'—';
  const root=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'][key%12];
  return root+(key<12?(full?' major':''):(full?' minor':'m'));
}
function keyPath(keys,i){
  const input=i?keys.b:keys.a,output=i?keys.outputB:keys.outputA;
  return letters[i]+'  '+keyName(input.key)+(input.key===output?'':' → '+keyName(output));
}
function keyResult(keys){
  if(keys.manualTune){
    const st=n=>(n>0?'+':'')+Number(n.toFixed(3));
    return 'Tune A '+st(keys.shiftA)+' / B '+st(keys.shiftB)+' st';
  }
  if(keys.status==='bridge'){
    const amount=keys.shift;
    return amount?(amount>0?'+':'−')+Math.abs(amount)+' st · '+(plan.transition.resolve==='native_key'?'Glide':'Hold'):'No shift';
  }
  const reason={arrived:'Landed',searching:'Listening',exact:'Same key',relative:'Relative',fifth:'Fifth',unknown:'No clear key',
    weak:'Low confidence',limit:'Over limit',mode:'Modes differ',off:'Off',solo:'Solo'}[keys.status];
  return (keys.shift?(keys.shift<0?'−':'+')+Math.abs(keys.shift)+' st · ':'')+reason;
}
function showKeys(keys,row){
  const el=$('keyDetails');
  el.disabled=!keys;
  if(!keys){put($('keyA'),'');put($('keyB'),'');put($('keyResult'),'Listening…');return;}
  put($('keyA'),keyPath(keys,0));put($('keyB'),keyPath(keys,1));
  put($('keyResult'),keyResult(keys));
  const label=((row.playA||row.playB)?'Live':'Preview')+' key map. '+
    keyPath(keys,0)+', '+keyPath(keys,1)+', '+keyResult(keys);
  if(el.getAttribute('aria-label')!==label)el.setAttribute('aria-label',label);
}
function openKeys(){
  const row=transport.rowAt(),keys=transport.performanceKeys(row.harmony??keyPreview);
  if(!keys||!decks.every(Boolean))return;
  const preview=!row.playA&&!row.playB;
  const position=preview?transport.preview():row;
  const transition=position.handoff?plan.transition:null;
  const rule=plan.harmony;
  const tracks=$('toneTracks');
  tracks.replaceChildren();
  const kind=(preview?'Preview':'Snapshot')+' · Lead '+letters[keys.leader];
  const info={bridge:'Disc labels show the nearest key during the transition.',
    searching:'Waiting for a shared section.',arrived:'The incoming deck now sets the clock.',mode:'Transposing cannot change major into minor.',limit:'No permitted shift fits.',
    weak:'An estimate falls below the confidence threshold.',unknown:'One or both keys are unclear.',
    off:'Enable beat and key lock for matching.',solo:'Play both decks for matching.',
    relative:'Relative major and minor share a key signature.',fifth:'The keys are neighbours on the circle of fifths.',
    exact:'The keys have the same root and mode.'};
  put($('toneResult'),kind+' · '+keyResult(keys)+'\n'+(keys.manualTune?
    'Manual tuning follows key matching. Disc labels show the nearest key. Total shift is limited to ±6 semitones.':
    info[keys.status]+(!keys.shift?' No pitch shift.':'')));
  put($('tonePolicy'),titleCase(transition?.harmony??rule.mode)+' · ±'+rule.limit+' st · '+round(rule.confidence*100)+
    '% minimum'+(transition?' · '+transition.duration+'-beat handoff':
    keys.quantized?' · Every '+rule.change+' beat'+(rule.change===1?'':'s'):' · Source time'));
  for(const [i,d] of decks.entries()){
    const block=document.createElement('section');
    block.style.setProperty('--tone',plan.decks[i].ink);
    const header=document.createElement('div'),path=document.createElement('strong'),track=document.createElement('span');
    track.textContent=d.name;
    path.textContent=keyPath(keys,i);
    header.append(track,path);
    const strip=document.createElement('div'),infoLine=document.createElement('div');
    strip.className='toneStrip';
    infoLine.className='toneReadout';
    infoLine.setAttribute('aria-live','polite');
    const grid=d.grid,events=grid.keys;
    const now=i?keys.b:keys.a;
    let active;
    for(const [j,e] of events.entries()){
      const end=events[j+1]?.time??grid.duration;
      const span=(end-e.time)/grid.duration;
      const source=keyName(e.key,true);
      const desc=e.manual?'Score cue':e.key<0?'No estimate':round(100*e.confidence)+'% confidence';
      const label=e.time.toFixed(2)+'–'+end.toFixed(2)+' s  ·  '+source+'  ·  '+desc;
      const btn=document.createElement('button');
      btn.style.width=100*span+'%';
      btn.style.setProperty('--strength',e.key<0?'6%':(15+41*e.confidence)+'%');
      btn.title=label;btn.setAttribute('aria-label',label);
      const name=document.createElement('b');
      name.textContent=keyName(e.key);
      btn.append(name);
      btn.setAttribute('aria-pressed','false');
      btn.onclick=()=>{
        active?.setAttribute('aria-pressed','false');active=btn;
        btn.setAttribute('aria-pressed','true');put(infoLine,label);
      };
      strip.append(btn);
      if(e===now || e.time===now.time)btn.click();
    }
    if(!active)strip.firstChild?.click();
    const playhead=document.createElement('i');
    playhead.style.left=100*(i?position.timeB:position.timeA)/grid.duration+'%';
    strip.append(playhead);
    block.append(header,strip,infoLine);tracks.append(block);
  }
  $('tonality').showModal();
}
$('keyDetails').onclick=openKeys;
$('toneClose').onclick=()=>$('tonality').close();
$('tonality').onclose=refresh;
$('toneEdit').onclick=()=>{
  $('tonality').close();editor.open();
  document.querySelector('[data-view=harmony]').click();
};
