// Port drives the same transport, score and visual paths as the console.
function installPort(){
  const core=engine.carbon, panel=$('portPanel'),trims=new Map();
  const knobs=['vocals','drums','sub','harmony'];
  const banks=[['Mix',0,5],['Deck A',5,20],['Deck B',20,35],['Visuals',35,46]];
  const roles=['PLAY','CUE','LOOP','PAD 1','PAD 2','PAD 3','PAD 4','BEAT LOOP','PFL','VOCALS','DRUMS','BASS','HARMONY','SPEED','PITCH'];
  const legends=['FADER','MASTER','PLAY BOTH','AUTO','MUTE',...roles,...roles,
    'FOLD','WIDTH','SILK LEVEL','BEND','TWIST','RIPPLE','RING LEVEL','MORPH','SCATTER','ABSTRACT','SPARKLE'];
  const mint='#87efcf',ice='#89e5ff',peach='#ffac87',rose='#ff8da5',gold='#ffd286',violet='#cca3ff';
  const colors=[mint,ice,peach,violet];
  let bank=0,slot=0,protocol='midi',captured=false,last,prevPlan,lastRules,ready=false,paintId=0;
  let notice='',faces={},disposedIO=false;
  const number=() => banks[bank][1]+slot;
  const target=()=>core.controlTargets(plan)[number()];
  const type=b=>b.kind==='osc'?'osc':'midi';
  const label=b=>b.kind==='osc'?b.path:(b.kind==='cc'?'CC':'NOTE')+' '+b.number+' · CH '+b.channel;
  const find=(name,kind)=>plan.controls?.find(b=>b.target===name&&type(b)===kind);
  const el=id=>$('port'+id);
  const buttons=new Map();
  const attach=(id,parent)=>{
    const holder=document.createElement('span');
    holder.dataset.portKey=id;
    parent.append(holder);
    return holder;
  };
  attach('open',$('stageExpand'));
  banks.forEach((b,i)=>attach('bank'+i,el('Banks')));
  const pads=Array.from({length:15},(_,i)=>{
    const host=document.createElement('div'),desc=document.createElement('small');
    attach('pad'+i,host);host.append(desc);el('Destinations').append(host);
    return {host,desc};
  });
  document.querySelectorAll('[data-port-key]').forEach(s=>buttons.set(s.dataset.portKey,s));
  const bars=Array.from({length:16},()=>el('Bars').appendChild(document.createElement('i')));
  const allowed=()=>!disposedIO&&!disposed&&!busy.some(Boolean)&&!takeControls?.restoring&&
    !captured&&!$('studio').open&&(!document.querySelector('dialog[open]')||panel.open);
  const isVisual=name=>core.projectionTargets.includes(name);
  function level(name){
    const live=traceControls?.level(name);
    if(live!==undefined)return live;
    if(name==='mix.position')return manual>=0?manual:Number($('mix').value)/1000;
    if(name==='mix.volume')return transport.volume;
    const [deck,part]=name.split('.'),i=plan.decks.findIndex(d=>d.name===deck);
    if(i<0||isVisual(name))return;
    if(part==='pitch')return (transport.state(i).tune+6)/12;
    if(part==='speed')return (transport.state(transport.trimDeck(i)).speed-.92)/.16;
    const role=knobs.indexOf(part);
    if(role>=0)return plan.stems?.[4*i+role]?.gain;
  }
  function applyControl(name,v,bus){
    if(traceControls?.touch(name,v,bus))return;
    if(isVisual(name)){
      const fresh=!trims.has(name);
      trims.set(name,{value:v,bus});
      refresh();
      if(fresh)sync();
      return;
    }
    if(name==='mix.position'){
      $('mix').value=round(v*1000);mix(v);stageControls.strike('fader');return;
    }
    if(name==='mix.volume'){volume(round(v*1000)/10);return;}
    if(name==='mix.mute')return $('mute').click();
    if(name==='mix.auto')return $('auto').click();
    if(name==='mix.play')return toggle();
    const [deck,part]=name.split('.'),i=plan.decks.findIndex(d=>d.name===deck);
    if(i<0||!decks[i])return;
    if(part==='play')return toggle(i);
    if(part==='cue'||part==='loop')return views[i][part].click();
    if(part==='beatloop'||part==='pfl')return performanceControls.act(part==='pfl'?'pfl':'loop',i);
    if(/^cue[1-4]$/.test(part))return performanceControls.act('pad',i,Number(part[3])-1);
    // MIDI centre (64) is an exact detent. OSC centre is 0.5.
    const normalized=bus==='midi'&&Math.abs(v-64/127)<1e-8 ? .5 : v;
    if(part==='pitch')return transport.setTune(i,round((normalized-.5)*12000)/1000);
    if(part==='speed')return transport.setRate(i,round((.92+.16*normalized)*1e5)/1e5);
    const role=knobs.indexOf(part);
    if(role>=0&&plan.stems){
      editLiveStem(i*4+role,{gain:round(v*1000)/1000});
      syncStemRacks();refresh();
    }
  }
  function release(bus){
    let changed=false;
    for(const [name,row] of trims)if(!bus||bus===row.bus){trims.delete(name);changed=true;}
    if(changed)refresh();
  }
  function feedback(binding,value,status){
    last={binding,value,status};
    if(!panel.open||paintId)return;
    paintId=requestAnimationFrame(()=>{
      paintId=0;
      if(!last||disposedIO)return;
      put(el('Last'),label(last.binding)+'  ·  '+last.status);
      put(el('Value'),Math.round(last.value*100)+'%');
      bars.forEach((bar,i)=>bar.classList.toggle('on',i<Math.round(last.value*bars.length)));
    });
  }
  const router=createPortRouter({core,plan:()=>plan,allowed,level,apply:applyControl,signal:feedback,
    capture:(...event)=>traceControls?.capture(...event),
    learned:b=>{
      captured=true;
      protocol=type(b);fill(b);
      notice='Captured '+label(b)+' · Assign to '+target()+' or cancel';
      sync();
    }});
  const io=createPortInput({timed:true,receive:router.receive,reset(bus){
    router.reset(bus);release(bus);traceControls?.disconnect(bus);
    if(router.state.learning)router.learn(false);
  },update:sync});
  const audio=createPortAudio(context,transport.enablePerformance().phones,message=>{
    if(message)notice=message;
    hardware?.sync();sync();
  });
  function fill(binding){
    const kind=binding?.kind??(protocol==='osc'?'osc':'cc');
    el('Kind').value=kind;
    el('Channel').parentElement.hidden=el('Number').parentElement.hidden=kind==='osc';
    el('Path').parentElement.hidden=kind!=='osc';
    el('Channel').value=binding?.channel??1;
    el('Number').value=binding?.number??'';
    el('Path').value=binding?.path??'';
  }
  function select(index,keep=false){
    slot=index;
    cancelLearn();
    if(!keep && !find(target(),protocol))protocol=find(target(),'midi')?'midi':find(target(),'osc')?'osc':protocol;
    fill(find(target(),protocol));
    sync();
  }
  function cancelLearn(){
    if(router.state.learning||captured)router.learn(false);
    captured=false;
    notice='';
  }
  function write(clear){
    const kind=el('Kind').value;
    const binding=clear?null:kind==='osc'?{kind,path:el('Path').value.trim()}:
      {kind,channel:el('Channel').valueAsNumber,number:el('Number').valueAsNumber};
    const name=target();
    try{
      const used=binding&&plan.controls?.find(b=>b.kind===kind&&(kind==='osc'?b.path===binding.path:
        b.number===binding.number&&b.channel===binding.channel)&&b.target!==name);
      if(used)throw Error(label(used)+' already controls '+used.target+' · Unassign it first');
      const code=carbonSyntax(source).setControl(name,protocol,binding);
      const checked=core.check(code);
      if(!checked.ok)throw Error(checked.message);
      cancelLearn();
      apply(code,checked,true);
      notice=(clear?'Unassigned ':'Assigned '+label(binding)+' → ')+name;
      fill(find(target(),protocol));
    }catch(error){notice=error.message;}
    sync();
  }
  function options(select,items,id){
    const key=JSON.stringify(items);
    if(select._optionsKey!==key){
      select.replaceChildren(...items.map(([v,t])=>new Option(t,v)));
      select._optionsKey=key;
    }
    select.value=id;
    select.title=select.selectedOptions[0]?.textContent??'';
  }
  function onScore(){
    if(plan===prevPlan)return;
    prevPlan=plan;
    const rule=JSON.stringify([plan.decks.map(d=>d.name),plan.controls]);
    if(rule===lastRules)return;
    lastRules=rule;router.sync();release();
    if(ready){cancelLearn();fill(find(target(),protocol));sync();}
  }
  function sync(){
    if(!ready||disposedIO)return;
    const state=router.state, input=io.read(),sound=audio.read();
    const count=plan.controls?.length??0,enabled=input.selected||input.ready;
    faces={};
    const face=(id,legend,caption,ring=mint,on,disabled=false)=>{
      faces[id]={legend,label:caption,ring,on,disabled};
      buttons.get(id).dispatchEvent(new Event('mleko:io'));
    };
    face('open','I/O','MIDI, OSC and desktop audio',state.muted?gold:mint,!!enabled&&!state.muted);
    face('midi',input.enabled||input.waiting?'Off':'Enable','Toggle MIDI input',ice,input.enabled||input.waiting);
    face('osc',input.connected?'Off':'Enable','Toggle local OSC input',peach,input.connected);
    face('scan','Scan','Refresh available outputs',ice,undefined,!sound.supported||sound.busy);
    face('choose','Choose','Choose an audio interface',mint,undefined,!sound.canChoose||sound.busy);
    options(el('Midi'),[['',input.enabled?'Select input':'MIDI off'],...input.inputs.map(d=>[d.id,d.name])],input.selected);
    el('Midi').disabled=!input.enabled;
    put(el('MidiInfo'),input.midiMessage||'CC and note input · 16 channels');
    put(el('OscAddr'),input.ready?'127.0.0.1  /  '+input.port:'127.0.0.1');
    put(el('OscInfo'),input.ready?'Receiving OSC over UDP':input.oscMessage||'Local bridge · UDP 9000');
    options(el('Output'),sound.devices.map(d=>[d.id,d.label]),sound.id);
    el('Output').disabled=sound.busy||!sound.supported;
    put(el('AudioInfo'),(sound.sampleRate/1000)+' kHz · '+sound.channels+' ch'+
      (sound.latency==null?'':' · ~'+round(sound.latency)+' ms')+(sound.supported?'':' · System routing'));
    put(el('Count'),String(count));
    banks.forEach(([name],i)=>face('bank'+i,name,'Map '+name,colors[i],i===bank));
    const names=core.controlTargets(plan),[,start,end]=banks[bank];
    pads.forEach(({host,desc},i)=>{
      const idx=start+i;
      host.hidden=idx>=end;
      const name=names[idx],m=find(name,'midi'),o=find(name,'osc');
      const text=m?(m.kind==='cc'?'CC ':'N ')+m.number+' / '+m.channel+(o?' + OSC':''):o?.path??'—';
      host.dataset.target=host.hidden?'':name;
      host.className=m||o?'bound':'';
      put(desc,text);desc.title=[m&&label(m),o?.path].filter(Boolean).join('  ·  ');
      face('pad'+i,legends[idx]??'–','Select '+name,colors[bank],slot===i,host.hidden);
    });
    put(el('Target'),target());
    face('learn',captured||state.learning?'Cancel':'Learn','Learn from the next MIDI or OSC message',gold,captured||state.learning,state.muted);
    face('assign','Assign','Write assignment to score',mint,undefined,state.learning);
    face('clear','Clear','Remove the selected assignment',rose,undefined,!find(target(),protocol)||state.learning);
    face('pickup','Pickup','Wait until MIDI CC reaches the current value',ice,state.pickup);
    face('bypass','Bypass','Bypass incoming control messages',rose,state.muted);
    face('release','Release','Release manual visual overrides',violet,undefined,!trims.size);
    put(el('Message'),notice||(state.muted?'Controller input bypassed':state.learning?'Move a control or press a pad…':
      'Choose a destination, then learn or enter a source. Assign updates the score.'));
  }
  function unlock(){if(context.state==='suspended')context.resume().catch(()=>notify('Press Play to enable audio'));}
  function press(id){
    if(faces[id]?.disabled)return;
    if(id==='open'){
      if(disposed||takeControls?.restoring||$('studio').open)return;
      onScore();select(slot);panel.showModal();return;
    }
    if(id.startsWith('bank')){bank=Number(id.slice(4));select(0);return;}
    if(id.startsWith('pad')){select(Number(id.slice(3)));return;}
    notice='';
    if(id==='midi'){if(!io.read().enabled)unlock();io.midi();}
    if(id==='osc'){if(!io.read().connected)unlock();io.osc();}
    if(id==='scan')audio.refresh();
    if(id==='choose')audio.choose();
    if(id==='learn'){
      if(captured||router.state.learning)select(slot,true);
      else if(!io.read().selected&&!io.read().ready)notice='Enable a MIDI input or the OSC bridge first';
      else router.learn(true);
    }
    if(id==='pickup')router.pickup(!router.state.pickup);
    if(id==='bypass'){cancelLearn();router.bypass(!router.state.muted);release();traceControls?.disconnect('midi');traceControls?.disconnect('osc');}
    if(id==='release'){router.cancelVisuals();release();notice='Visual controls returned to the score';}
    if(id==='assign'||id==='clear')return write(id==='clear');
    sync();
  }
  panel.keys={face:id=>faces[id],press};
  el('Midi').onchange=e=>io.select(e.target.value);
  el('Output').onchange=e=>audio.select(e.target.value);
  el('Kind').onchange=e=>{
    const kind=e.target.value;
    protocol=kind==='osc'?'osc':'midi';
    const b=find(target(),protocol);
    cancelLearn();fill(b?.kind===kind?b:{kind});sync();
  };
  el('Close').onclick=()=>panel.close();
  panel.addEventListener('close',()=>{cancelLearn();sync();});
  ready=true;onScore();select(0);
  return Object.freeze({onScore,read:()=>({io:io.read(),audio:audio.read(),last,state:router.state,
    overrides:Object.fromEntries([...trims].map(([key,row])=>[key,row.value]))}),
    project(params){for(const [target,row] of trims)params[target]=row.value;},
    flush:router.flush,
    clearVisuals(name){
      router.cancelVisuals(name);
      if(name)trims.delete(name);
      else release();
      sync();
    },
    reset(){cancelLearn();router.reset();release();onScore();sync();},
    suspend(){io.disconnect();cancelLearn();release();},
    dispose(){disposedIO=true;cancelAnimationFrame(paintId);io.dispose();router.dispose();audio.dispose();}});
}
