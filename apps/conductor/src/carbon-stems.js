// The same controls address a deck and a typed role in the score and
// the live mixer. The editor owns syntax changes, including comments.
const stemNames=['Vocals','Drums','Bass','Harmony'];
const stemInk=['#e7aaff','#ffb170','#7debd0','#8cbffe'];
const stemPaths=[
  'M2 12Q7 -4 12 12T22 12M2 12Q7 24 12 12T22 12',
  'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3',
  'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  'M2 8q5-7 10-1t10-1M2 13q5-7 10-1t10-1M2 18q5-7 10-1t10-1'
];
let showRacks=true;
async function splitTrack(i,d,current){
  try{
    return await engine.splitDeck(i,d.buffer,n=>{
      if(!current())return false;
      put(views[i].name,'Separating '+round(n*100)+'%');
      return true;
    });
  }catch{
    if(current())notify('Could not separate deck '+letters[i]+'. Try a shorter recording.');
  }
}
function prepareStems(i,d,preview){
  return deckJobs.queue(i,async current=>{
    const needed=()=>current() && decks[i]===d && (preview?preview():!!plan.stems);
    if(!needed())return;
    const split=await splitTrack(i,d,needed);
    if(!split || !needed())return;
    // A preview of a stem score over an unsplit mix borrows only the
    // recording. Its temporary layers die with the rehearsal.
    if(preview)return split;
    d.split=split;
    transport.setParts(i,split);
    return true;
  },preview?'preview':'live').catch(()=>{
    if(!disposed)notify('Could not prepare deck '+letters[i]+'.');
  });
}

// Dry source-length export, before pitch, gain, sidechain and deck FX.
// IEEE float retains signed overshoots and supports a clean DAW null test.
async function exportStem(i,k){
  const d=decks[i],part=d?.split?.parts[k];
  if(!part)return;
  const n=d.buffer.length;
  if(n*8>0xffffffff-48)return notify('This recording is too long for a standard WAV file.');
  try{
    const header=new DataView(new ArrayBuffer(56));
    const text=(at,s)=>[...s].forEach((c,j)=>header.setUint8(at+j,c.charCodeAt(0)));
    const u32=(at,v)=>header.setUint32(at,v,true);
    const u16=(at,v)=>header.setUint16(at,v,true);
    text(0,'RIFF');u32(4,48+n*8);text(8,'WAVEfmt ');u32(16,16);
    u16(20,3);u16(22,2);u32(24,48000);u32(28,384000);u16(32,8);u16(34,32);
    text(36,'fact');u32(40,4);u32(44,n);text(48,'data');u32(52,n*8);
    // Seal each small chunk into browser-managed storage as it is made.
    // Reuse the staging arrays; never expand a full harmony plane or hold
    // the entire interleaved WAV in JavaScript in addition to its Blob.
    const chunks=[header],block=Math.min(65536,n);
    const chunk=new DataView(new ArrayBuffer(block*8));
    const left=part.readResidual?new Float32Array(block):part.left;
    const right=part.readResidual?(d.buffer.numberOfChannels===1?left:new Float32Array(block)):part.right;
    let deadline=performance.now()+8;
    for(let base=0;base<n;base+=block){
      if(d.buffer.prefetch)await d.buffer.prefetch(base-32768,block+65536);
      if(d.split?.warm)await d.split.warm(base/d.buffer.sampleRate);
      const size=Math.min(block,n-base);
      const offset=part.readResidual?0:base;
      if(part.readResidual){
        part.readResidual(0,base,left);
        if(left!==right)part.readResidual(1,base,right);
      }
      for(let j=0;j<size;j++){
        chunk.setFloat32(j*8,left[offset+j],true);
        chunk.setFloat32(j*8+4,right[offset+j],true);
      }
      chunks.push(new Blob([new Uint8Array(chunk.buffer,0,size*8)]));
      if(n>262144 && base+size<n && performance.now()>=deadline){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(decks[i]!==d)return;
        deadline=performance.now()+8;
      }
    }
    const link=document.createElement('a');
    link.download=d.name+' - '+stemNames[k]+'.wav';
    link.href=URL.createObjectURL(new Blob(chunks,{type:'audio/wav'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch{notify('Not enough space for this WAV. Try a shorter file.');}
}

function editLiveStem(index,patch,stamp){
  if(patch.gain!==undefined && traceControls?.touchStem(index,patch.gain,stamp))return;
  editStripScore(carbonSyntax(source).setStem(index,patch));
}
function editStripScore(text){
  const next=engine.compile(text);
  if(!next.ok){notify(next.message);syncStemRacks();return;}
  source=text;
  plan=next;
  // No timeline or file has changed. Reuse the queue and grid.
  transport.configure(next,decks.map(d=>d?.grid));
  traceControls?.onScore();
}
function buildStemRack(v,i){
  const rack=v.rack=v.root.querySelector('.stemRack');
  rack.id='rack'+i;
  rack.setAttribute('aria-label','Estimated stems on deck '+letters[i]);
  v.parts=stemNames.map((name,k)=>{
    const index=i*4+k,prefix='Deck '+letters[i]+' '+name.toLowerCase();
    const row=document.createElement('div');
    row.className='stemRow';
    row.dataset.stem=index;
    row.style.setProperty('--part',stemInk[k]);
    row.innerHTML='<button class="stemEdit" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+stemPaths[k]+'"/></svg>'+name+'</button>'+
      '<span class="stemAssignment"></span><span class="stemLevel" aria-hidden="true"><i></i></span>'+
      '<input type="range" min="0" max="100" step=".1" value="100">'+
      '<button class="stemMute">M</button><button class="stemSolo">S</button>'+
      '<button class="stemWav"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg></button>';
    rack.append(row);
    function control(selector,label){
      const e=row.querySelector(selector);
      e.title=label+' · '+prefix;
      e.setAttribute('aria-label',e.title);
      return e;
    }
    const open=control('.stemEdit','Edit routing');
    const mute=control('.stemMute','Mute'),solo=control('.stemSolo','Solo');
    const gain=control('input','Level'),wav=control('.stemWav','Download dry 32-bit WAV');
    open.onclick=()=>editor.open('stems',index);
    gain.oninput=event=>editLiveStem(index,{gain:round(Number(gain.value)*10)/1000},event.timeStamp);
    solo.onclick=()=>editLiveStem(index,{solo:!plan.stems[index].solo});
    mute.onclick=()=>editLiveStem(index,{mute:!plan.stems[index].mute});
    wav.onclick=()=>exportStem(i,k);
    return {row,mute,solo,gain,wav,open,index,level:row.querySelector('i'),motion:row.querySelector('.stemAssignment')};
  });
  if(i===0)$('stemToggle').onclick=()=>{
    showRacks=!showRacks;
    syncStemRacks();resize();
  };
}
function syncStemRacks(){
  const stems=plan.stems,visible=!!stems && showRacks;
  $('stemToggle').hidden=!stems;
  $('stemToggle').setAttribute('aria-expanded',visible);
  document.body.classList.toggle('stems',!!stems);
  document.body.classList.toggle('expandedStems',visible);
  for(const [i,v] of views.entries()){
    v.rack.hidden=!visible;
    if(!visible)continue;
    const ready=!!decks[i]?.split;
    const anySolo=stems.some(s=>s.deck===i&&s.solo);
    for(const {row,index,open,motion,mute,solo,gain,wav} of v.parts){
      const s=stems[index];
      const off=s.mute || (anySolo&&!s.solo);
      row.classList.toggle('muted',off);
      put(motion,s.motion);
      open.title='Edit '+s.role+' · '+s.motion+(s.by<0?'':' · ducked by '+letters[stems[s.by].deck]+' '+stems[s.by].role);
      motion.title=open.title;
      mute.setAttribute('aria-pressed',s.mute);
      solo.setAttribute('aria-pressed',s.solo);
      gain.value=round(1000*s.gain)/10;
      gain.style.setProperty('--gain',gain.value+'%');
      gain.setAttribute('aria-valuetext',gain.value+' percent');
      gain.title=s.role+' · '+gain.value+'%';
      gain.disabled=mute.disabled=solo.disabled=wav.disabled=!ready;
      if(!ready)row.querySelector('i').style.transform='scaleX(0)';
    }
  }
  hardware?.sync();
}
function drawStemRack(i,frame){
  if(!frame.stems)return;
  const {levels,gains}=frame.stems;
  for(const {index,level} of views[i].parts){
    const v=reduced?0:levels[index]*gains[index];
    level.style.transform='scaleX('+v.toFixed(3)+')';
  }
}
