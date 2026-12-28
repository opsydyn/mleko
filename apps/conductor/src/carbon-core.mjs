// Thin adapter for the native Carbon score record. Each checked score owns a
// snapshot. Native scratch buffers can be reused by previews and hot edits.
export function createCarbonCore(wasm, reserve, refreshViews, arrangement, harmonic, handoff) {
  // One reusable transaction buffer, sized by source bytes and possible
  // gesture declarations. Normal render frames never grow this buffer.
  const maxBytes = 64 * 1024 * 1024;
  let scratch = 0, capacity = 0;
  function ensureScratch(size) {
    if (size <= capacity) return;
    const next = 2 ** Math.ceil(Math.log2(Math.max(16384,size)));
    const ptr = wasm.blood_alloc(next,16) >>> 0;
    if (!ptr) throw Error('Could not reserve Carbon compiler memory');
    if (scratch) wasm.blood_free(scratch,capacity);
    scratch = ptr;
    capacity = next;
  }
  const text = reserve(Uint8Array, 512);
  const wire = reserve(Float64Array, 1312);
  const state = reserve(Float64Array, 21);
  const relayModes = ['', 'auto','space','impact','blend','fixed'];
  const timelines = new WeakMap();
  let measurements;
  const evidence = reserve(Float64Array, 20);
  const output = reserve(Float64Array, 28);
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const sections = ['flow','buildup','breakdown','drop'];
  const signals = ['', 'energy','bass','air','hit'];
  const roles = ['vocals','drums','bass','harmony'];
  const motions = ['none','veil','sparks','rings','threads'];
  const records = new WeakMap();
  // Wire order matches carbon_visual.blood. Resolve deck names once per
  // compiled score so independent editor previews never change live inputs.
  const projectionTargets = Object.freeze(['silk.fold','silk.width','silk.opacity',
    'ring.bend','ring.twist','ring.ripple','ring.opacity','ring.morph','ring.scatter','ring.abstract','backdrop.q13']);
  const deckPorts = ['energy','bass','air','hit','vocals','drums','sub','harmony','buildup','drop','breakdown'];
  const ports = new WeakMap();
  const visual = reserve(Float64Array, 37);
  function projectionSources(plan) {
    let names=ports.get(plan.decks);
    if(!names){
      names=Object.freeze([...plan.decks.flatMap(d=>deckPorts.map(name=>d.name+'.'+name)),
        'mix.position','mix.pull','mix.scatter','mix.flash','key.tension','key.change',
        'handoff.progress','handoff.vocals','handoff.drums','handoff.bass','handoff.harmony',
        'gesture.fader','gesture.cue','gesture.loop','gesture.jog']);
      ports.set(plan.decks,names);
    }
    return names;
  }
  // Mirror the target order in carbon_control.blood. A binding stores a
  // literal source and an index into the current deck names and visual ports.
  const destinations = new WeakMap();
  const deckControls = ['play','cue','loop','cue1','cue2','cue3','cue4','beatloop','pfl',
    'vocals','drums','sub','harmony','speed','pitch'];
  function controlTargets(plan){
    let targets=destinations.get(plan.decks);
    if(!targets){
      targets=Object.freeze(['mix.position','mix.volume','mix.play','mix.auto','mix.mute',
        ...plan.decks.flatMap(deck=>deckControls.map(name=>deck.name+'.'+name)),...projectionTargets]);
      destinations.set(plan.decks,targets);
    }
    return targets;
  }
  // Mirror the continuous destinations accepted by carbon_gesture.blood.
  const gestureLanes = new WeakMap();
  const curves = ['linear','smooth','hold','release'];
  function gestureTargets(plan){
    let targets=gestureLanes.get(plan.decks);
    if(!targets){
      const names=controlTargets(plan);
      targets=Object.freeze([...names.slice(0,2),...names.slice(14,18),...names.slice(29,33),...projectionTargets]);
      gestureLanes.set(plan.decks,targets);
    }
    return targets;
  }
  // Keep the entire private lane index in reclaimable host memory. Only the
  // page touched by the current playhead plus its next interpolation endpoint
  // ever needs to cross the ABI, even on a seek or a preview switch.
  const indexes = new WeakMap();
  const pageSize = 128, stride = 1 + (pageSize+1)*3;
  const pages = reserve(Float64Array,21*stride);
  const from = new Float64Array(21), until = new Float64Array(21);
  let resident;
  function selectPages({index,id},beat) {
    const dst=pages.view;
    for(let i=0;i<index.length;i++){
      const lane=index[i], at=i*stride;
      if(!lane){dst[at]=0;continue;}
      if(id===resident && beat>=from[i] && beat<until[i])continue;
      let lo=0, hi=Math.ceil(lane.length/(3*pageSize));
      while(hi-lo>1){
        const mid=(hi+lo)>>>1;
        if(lane[mid*pageSize*3]<=beat)lo=mid;
        else hi=mid;
      }
      const start=lo*pageSize*3, end=start+pageSize*3;
      from[i]=lo?lane[start]:-Infinity;
      until[i]=lane[end]??Infinity;
      const slice=lane.subarray(start,end+3);
      dst[at]=slice.length/3;
      dst.set(slice,at+1);
    }
    resident=id;
  }

  let current = null, installed = null, recent;
  function check(raw) {
    if (typeof raw !== 'string') return {ok:false, offset:0, line:1, column:1, message:'Expected a Carbon score'};
    // The editor and session loader can commit exactly the checked snapshot.
    if (recent?.raw===raw) return recent.plan;
    const skip = Number(raw.startsWith('\ufeff'));
    const code = raw.slice(skip);
    const fail = (message, at = 0) => {
      let line=1, column=1;
      for(let i=0;i<at;i++){
        const c=code.charCodeAt(i);
        if(c===13 || c===10){
          if(c===13 && code.charCodeAt(i+1)===10)i++;
          line++;
          column=1;
        }else if(c<0xdc00 || c>0xdfff)column++;
      }
      return {ok:false, offset:skip+at, line, column, message};
    };
    if (raw.length > maxBytes) return fail('Score exceeds 64 MiB');
    if (raw.isWellFormed ? !raw.isWellFormed() : /[\ud800-\udfff]/u.test(raw))
      return fail('Expected well-formed Unicode in the score');
    const bytes = encoder.encode(code);
    if (bytes.length+3*skip > maxBytes) return fail('Score exceeds 64 MiB');
    // Count possible rows only for sizing. Blood resolves comments, strings,
    // fields, units and syntax. Even the shortest valid row exceeds 24 bytes.
    let rows=0;
    for(let i=code.indexOf('gesture');i>=0 && rows*24<bytes.length;i=code.indexOf('gesture',i+7))rows++;
    const words=1+6*rows, offset=(bytes.length+3)&~3;
    ensureScratch(offset+words*4);
    new Uint8Array(wasm.memory.buffer,scratch,bytes.length).set(bytes);
    const error = wasm.mleko_carbon_trace_compile(scratch,bytes.length,wire.ptr,wire.size,
      text.ptr,text.size,scratch+offset,words);
    refreshViews();
    installed=null;
    const label = decoder.decode(text.view.subarray(0,text.view.indexOf(0)));
    const position=byte=>bytes.length===code.length?byte:decoder.decode(bytes.subarray(0,byte)).length;
    if (error) return fail(label,position(error-1));
    const marks=new Uint32Array(wasm.memory.buffer,scratch+offset,words);
    // Successful compiles clear the extension tags of shorter records.
    // Keep a private copy of just the occupied part of the wire.
    const length=wire.view[1119]?1120+4*wire.view[1119]:wire.view[1096]?1119:wire.view[1079]?1096:wire.view[1062]?1079:wire.view[1033]?1062:wire.view[934]?937+6*wire.view[936]:wire.view[869]?934:wire.view[864]?869:wire.view[852]?864:wire.view[654]?660+3*wire.view[659]:
      wire.view[62]?462+3*wire.view[63]:328+2*wire.view[60];
    const data = wire.view.slice(0,length);
    if (data[0]!==1) throw Error('Unsupported Carbon record');
    const [,master,cycle,n] = data;
    const decks = [], keys = [], routes = [], reactions = [];
    for (let d=0;d<2;d++) {
      const h=4+6*d, r=16+5*d;
      const name=decoder.decode(bytes.subarray(data[h],data[h+1]));
      const ink='#'+data[h+2].toString(16).padStart(6,'0');
      decks.push({name,ink,trim:data[h+3],tempo:data[h+4]<0?'auto':data[h+4],
        origin:data[h+5]<0?'auto':data[h+5]});
      if (data[r]) routes.push({kind:'duck',target:d,by:1-d,signal:signals[data[r]],depth:data[r+1]});
      if (data[r+2]) routes.push({kind:'echo',target:d,by:1-d,signal:signals[data[r+2]],
        send:data[r+3],delay:data[r+4]});
      for (const [j,section] of sections.entries()) {
        const i=26+16*d+4*j;
        const mix=data[320+4*d+j];
        if (data[i]) reactions.push({deck:d,section,pull:data[i+1],scatter:data[i+2],flash:data[i+3],
          ...(mix<0 ? {} : {mix})});
      }
    }
    for (let j=0;j<n;j++) {
      const i=64+4*j;
      keys.push({beat:data[i],mix:data[i+1],pull:data[i+2],scatter:data[i+3]});
    }
    const lock=data[58]?Object.freeze({follower:data[58]-1,leader:master,pitch:'preserve',
      offset:data[59],enabled:data[61]===1}):undefined;
    const pace=Array.from({length:data[60]},(_,j)=>({beat:data[328+2*j],speed:data[329+2*j]}));
    const phrase=data[62]?Object.freeze({
      length:data[62],search:data[456],confidence:data[457],enabled:data[458]===1,
      weights:Object.freeze({buildup:data[459],breakdown:data[460],drop:data[461]}),
      cues:Object.freeze(Array.from({length:data[63]},(_,j)=>{
        const at=462+3*j;
        return Object.freeze({deck:data[at],kind:sections[data[at+1]],beat:data[at+2]});
      }))
    }):undefined;
    const harmony=data[654]?Object.freeze({
      mode:data[654]===1?'compatible':'exact',limit:data[655],confidence:data[656],
      change:data[657],enabled:data[658]===1,
      keys:Object.freeze(Array.from({length:data[659]},(_,j)=>{
        const at=660+3*j;
        return Object.freeze({deck:data[at],beat:data[at+1],key:data[at+2]});
      }))
    }):undefined;
    const transition=data[852]?Object.freeze({
      from:master,to:1-master,anticipate:data[852],duration:data[853],arrive:sections[data[854]],
      harmony:data[855]===1?'compatible':'exact',tension:data[856]?'gradual':'linear',
      bass:data[857]?'exchange':'blend',resolve:data[858]?'native_key':'matched_key',enabled:data[859]===1,
      onTension:Object.freeze(data[860]<0?{}:{scatter:data[860],pull:data[861]}),
      onResolve:Object.freeze(data[862]<0?{}:{flash:data[862],merge:data[863]})
    }):undefined;
    const performance=data[1079]?Object.freeze(decks.map((_,i)=>{
      const k=1080+8*i;
      const pads=Object.freeze(Array.from(data.subarray(k,k+4),v=>v<0?null:v));
      const loop=data[k+4]?Object.freeze({at:data[k+5],length:data[k+6],enabled:!!data[k+7]}):null;
      return Object.freeze({pads,loop});
    })):null;
    const relay=data[1062]?Object.freeze(roles.map((role,i)=>{
      const k=1063+4*i;
      return Object.freeze({role,mode:relayModes[data[k]],at:data[k+1],window:data[k+2],fade:data[k+3]});
    })):undefined;
    const timbre=data[864]?Object.freeze({
      formants:data[865],bass:data[866],transients:data[867],enabled:data[868]===1
    }):undefined;
    const stems=data[869]?Object.freeze(Array.from({length:8},(_,i)=>{
      const k=870+8*i;
      return Object.freeze({deck:Math.floor(i/4),role:roles[i%4],declared:data[k]===1,
        gain:data[k+1],motion:motions[data[k+2]],depth:data[k+3],mute:data[k+4]===1,
        solo:data[k+5]===1,by:data[k+6]-1,duck:data[k+7]});
    })):undefined;
    const counterpoint=data[934]?Object.freeze({
      enabled:data[935]===1,
      scenes:Object.freeze(Array.from({length:data[936]},(_,i)=>{
        const k=937+6*i;
        return Object.freeze({beat:data[k],fade:data[k+1],sources:Object.freeze(Array.from(data.subarray(k+2,k+6)))});
      }))
    }):undefined;
    const conductor=data[1033]?Object.freeze({
      enabled:data[1034]===1,every:data[1035],fade:data[1036],confidence:data[1037],
      rules:Object.freeze(sections.map((section,i)=>{
        const k=1038+6*i;
        return Object.freeze({section,priority:data[k+1],sources:Object.freeze(Array.from(data.subarray(k+2,k+6)))});
      }))
    }):undefined;
    for(const rows of [decks,keys,routes,reactions,pace]) {
      rows.forEach(Object.freeze);
      Object.freeze(rows);
    }
    let projections;
    if(data[1096]){
      const names=projectionSources({decks});
      projections=Object.freeze(projectionTargets.flatMap((target,i)=>{
        const k=1097+2*i;
        return data[k]?[Object.freeze({target,by:names[data[k]-1],depth:data[k+1]})]:[];
      }));
    }
    let controls;
    if(data[1119]){
      const names=controlTargets({decks});
      controls=Object.freeze(Array.from({length:data[1119]},(_,i)=>{
        const k=1120+4*i,target=names[data[k]],kind=data[k+1];
        const a=data[k+2],b=data[k+3];
        return Object.freeze(kind===3?{target,kind:'osc',path:decoder.decode(bytes.subarray(a,b))}:
          {target,kind:kind===1?'cc':'note',channel:a,number:b});
      }));
    }
    let gestures, index;
    if(marks[0]){
      const names=gestureTargets({decks});
      // Blood supplies byte spans for validated decimal literals. Use the
      // host's correctly rounded string-to-binary64 conversion exactly once.
      const literal=bytes.length===code.length
        ? i=>code.slice(marks[i],marks[i+1])
        : i=>decoder.decode(bytes.subarray(marks[i],marks[i+1]));
      const number=i=>{
        const text=literal(i), value=Number(text);
        // Reject nonzero literals that would silently underflow to zero.
        return value===0 && text.length>325 && /[1-9]/.test(text)?NaN:value;
      };
      gestures=new Array(marks[0]);
      const lanes=names.map(()=>[]);
      for(let i=0;i<gestures.length;i++){
        const k=1+6*i, lane=marks[k];
        const beat=number(k+2), value=number(k+4);
        if(Number.isNaN(beat)||Number.isNaN(value))
          return fail('Gesture number is too small for binary64',position(marks[k+(Number.isNaN(beat)?2:4)]));
        gestures[i]=Object.freeze({target:names[lane],beat,value,curve:curves[marks[k+1]]});
        lanes[lane].push(i);
      }
      Object.freeze(gestures);
      index=new Array(names.length);
      for(let lane=0;lane<lanes.length;lane++){
        const order=lanes[lane];
        if(!order.length)continue;
        order.sort((a,b)=>gestures[a].beat-gestures[b].beat);
        const points=index[lane]=new Float64Array(3*order.length);
        for(let j=0;j<order.length;j++){
          const i=order[j], k=3*j, key=gestures[i];
          if(j && key.beat===points[k-3])
            return fail('Use one gesture per destination at each beat',position(marks[3+6*i]));
          points[k]=key.beat;
          points[k+1]=key.value;
          points[k+2]=marks[2+6*i];
        }
      }
    }
    const plan = Object.freeze({ok:true,kind:'carbon',title:label,decks,master,cycle,keys,routes,reactions,lock,pace,phrase,harmony,transition,timbre,stems,counterpoint,conduct:conductor,...(relay?{relay}:{}),...(performance?{performance}:{}),...(projections?{projections}:{}),...(controls?{controls}:{}),...(gestures?{gestures}:{})});
    records.set(plan,data);
    // Retaining the resident id never pins a discarded score or its index.
    if(index)indexes.set(plan,{index,id:Symbol()});
    recent=bytes.length>16384?{raw,plan}:undefined;
    installed=data;
    return plan;
  }
  function compile(code) {
    const checked=check(code);
    if (checked.ok) current=checked;
    return checked;
  }
  function setDeck(i, deck = {}) {
    const v=state.view;
    v[i]=deck.beat ?? 0;
    v[i+1]=deck.bpm>=20 && deck.bpm<=480?deck.bpm:120;
    v[i+2]=deck.energy ?? 0;
    v[i+3]=deck.bass ?? 0;
    v[i+4]=deck.air ?? 0;
    v[i+5]=deck.hit ?? 0;
    v[i+6]=deck.playing?1:0;
    v[i+7]=Math.max(0,sections.indexOf(deck.section));
    v[i+8]=deck.sectionAmount ?? 1;
  }
  // A new pairing changes who leads the next transition. Keep physical
  // deck routes, cues, gesture lanes and the authored score untouched.
  // Only derive a runtime view from this engine's own checked wire record.
  const rotated=new WeakMap();
  function orient(plan,leader,bias=0){
    const record=records.get(plan);
    if(!record || (leader!==0 && leader!==1) || !Number.isFinite(bias) || Math.abs(bias)>1e6)
      throw TypeError('Expected a checked Carbon score, leader and beat offset');
    if(rotated.get(plan)===bias && plan.master===leader)return plan;
    const data=record.slice(),follower=1-leader;
    data[1]=leader;
    if(data[58])data[58]=1+follower;
    const copy=Object.freeze({...plan,master:leader,
      lock:plan.lock&&Object.freeze({...plan.lock,leader,follower}),
      transition:plan.transition&&Object.freeze({...plan.transition,from:leader,to:follower})});
    records.set(copy,data);
    rotated.set(copy,bias);
    if(indexes.has(plan))indexes.set(copy,indexes.get(plan));
    return copy;
  }
  function install(plan) {
    const data=records.get(plan);
    if (!data) throw Error('Expected a checked Carbon score from this engine');
    refreshViews();
    if (installed!==data) { wire.view.set(data); installed=data; }
    return data.length;
  }
  function control(plan,index,value){
    const length=install(plan);
    if(!Number.isInteger(index)||index<0||index>=(plan.controls?.length??0)||!Number.isFinite(value))
      throw RangeError('Expected a bound controller index and finite value');
    const n=wasm.mleko_carbon_trace_control(wire.ptr,length,index,value,output.ptr,output.size);
    if(n!==3)throw RangeError('Invalid controller binding');
    const v=output.view;
    return {target:controlTargets(plan)[v[0]],trigger:v[1]===1,value:v[2]};
  }
  function gestureFrame(plan,beat){
    if(!records.has(plan))throw Error('Expected a checked Carbon score from this engine');
    if(!Number.isFinite(beat))throw RangeError('Expected a finite gesture beat');
    if(!plan.gestures)return {};
    refreshViews();
    selectPages(indexes.get(plan),beat);
    const names=gestureTargets(plan);
    const n=wasm.mleko_carbon_trace_frame(pages.ptr,pages.size,beat,output.ptr,output.size);
    if(n!==names.length)throw RangeError('Invalid gesture schedule');
    const result={};
    for(let i=0;i<n;i++)if(output.view[i]>=0)result[names[i]]=output.view[i];
    return result;
  }
  function project(plan,signals={}) {
    const length=install(plan);
    if(!plan.projections)return {};
    const names=projectionSources(plan);
    for(let i=0;i<names.length;i++){
      const v=signals[names[i]]??0;
      if(!Number.isFinite(v))throw RangeError('Expected a finite signal for '+names[i]);
      visual.view[i]=v;
    }
    const n=wasm.mleko_carbon_visual_frame(wire.ptr,length,visual.ptr,visual.size,output.ptr,output.size);
    if(n!==projectionTargets.length)throw RangeError('Invalid visual projection');
    const result={};
    for(let i=0;i<n;i++)if(output.view[i]>=0)result[projectionTargets[i]]=output.view[i];
    return result;
  }
  function pace(beat,plan=current) {
    const length=install(plan);
    const speed=wasm.mleko_carbon_pace(wire.ptr,length,beat);
    if(!(speed>0))throw RangeError('Invalid Carbon pace or clock beat');
    return speed;
  }
  function align(leaderBeat,followerBeat,plan=current) {
    const length=install(plan);
    const target=wasm.mleko_carbon_align(wire.ptr,length,leaderBeat,followerBeat);
    if(!(target>-1e25))throw RangeError('Expected a Carbon lock and two valid beat positions');
    return target;
  }
  // The transport captures un-routed source measurements on a musical
  // boundary. Only Blood selects the section, deck and combination.
  function conduct(plan,beat,readings) {
    const length=install(plan);
    if(!Number.isFinite(beat)||readings?.length!==2)
      throw RangeError('Expected a clock beat and two decks of evidence');
    for(let i=0;i<2;i++){
      const e=readings[i],offset=10*i;
      if(!Number.isFinite(e?.confidence)||e.levels?.length!==4||e.peaks?.length!==4)
        throw RangeError('Expected section confidence and four stem means and peaks');
      evidence.view[offset]=sections.indexOf(e.section);
      evidence.view[offset+1]=e.confidence;
      for(let j=0;j<4;j++){
        if(!Number.isFinite(e.levels[j])||!Number.isFinite(e.peaks[j]))
          throw RangeError('Expected numeric stem means and peaks');
        evidence.view[offset+j+2]=e.levels[j];
        evidence.view[offset+j+6]=e.peaks[j];
      }
    }
    const n=wasm.mleko_carbon_conduct(wire.ptr,length,beat,evidence.ptr,20,output.ptr,output.size);
    if(n!==8)throw RangeError('Expected enabled Conductor and valid section evidence');
    const v=output.view;
    return {section:sections[v[0]],focus:v[1],confidence:v[2],index:v[3],sources:Array.from(v.subarray(4,8))};
  }
  // Override absolute gain before Blood resolves mute, solo, ducking and
  // handoff. Always restore the scratch record, even on rejected input.
  function withStemGains(plan,values,render){
    const names=gestureTargets(plan);
    try{
      for(let i=0;i<8;i++){
        const name=names[2+i];
        if(!Object.hasOwn(values,name))continue;
        const value=values[name];
        if(!Number.isFinite(value)||value<0||value>1)throw RangeError('Expected a stem gain from 0 to 1');
        wire.view[871+i*8]=value;
      }
      return render();
    }finally{
      for(let i=0;i<8;i++)wire.view[871+i*8]=plan.stems[i].gain;
    }
  }
  function stemFrame(levels,plan=current,beat=0,paired=true,decision,values) {
    if(!Number.isFinite(beat)||Math.abs(beat)>1e12||typeof paired!=='boolean')
      throw RangeError('Expected a valid clock beat and a boolean paired flag');
    const length=install(plan);
    if(levels?.length!==8)throw RangeError('Expected eight Carbon stem levels');
    for(let i=0;i<8;i++){
      if(!Number.isFinite(levels[i]))throw RangeError('Expected numeric Carbon stem levels');
      state.view[i]=levels[i];
    }
    if(values && plan.stems)return withStemGains(plan,values,()=>stemMix(length,plan,beat,paired,decision));
    return stemMix(length,plan,beat,paired,decision);
  }
  function stemMix(length,plan,beat,paired,decision){
    let written;
    if(decision!=null && paired && plan.counterpoint?.enabled && plan.conduct?.enabled){
      const {from,to,elapsed}=decision;
      if(from?.length!==4||to?.length!==4||!Number.isFinite(elapsed))
        throw RangeError('Expected previous and current sources and elapsed beats');
      for(let i=0;i<4;i++){
        if(!Number.isInteger(from[i])||!Number.isInteger(to[i]))
          throw RangeError('Expected numeric stem sources');
        evidence.view[i]=from[i];
        evidence.view[i+4]=to[i];
      }
      evidence.view[8]=elapsed;
      written=wasm.mleko_carbon_conduct_frame(wire.ptr,length,state.ptr,8,beat,evidence.ptr,9,output.ptr,output.size);
      if(written!==28)throw RangeError('Invalid Conductor choice or fade position');
    }else{
      written=wasm.mleko_carbon_arrange(wire.ptr,length,state.ptr,8,beat,Number(paired),output.ptr,output.size);
    }
    if(written!==16&&written!==28)throw RangeError('Expected Carbon stem levels between zero and one');
    const v=output.view;
    const result={gains:Array.from(v.subarray(0,8)),lights:Array.from(v.subarray(8,16))};
    if(written===28)result.scene={index:v[16],previous:v[17],beat:v[18],progress:v[19],weights:Array.from(v.subarray(20,28))};
    return result;
  }
  // The plan and the two recordings determine a transfer once, when a
  // phrase pair is selected. The audio clock never scans the tracks per tick.
  function relayPlan(plan,levels){
    if(!plan.relay || levels?.length!==(plan.transition.duration*8+1)*8)
      throw RangeError('Expected eight stem readings at every eighth of a beat');
    measurements??=reserve(Float64Array,8*(64*8+1));
    const length=install(plan);
    measurements.view.set(levels);
    if(wasm.mleko_carbon_relay_plan(wire.ptr,length,measurements.ptr,levels.length,output.ptr,output.size)!==16)
      throw RangeError('Invalid relay rule or evidence');
    const raw=output.view.slice(0,16);
    const schedule=Object.freeze(plan.relay.map(({role,mode,at},i)=>Object.freeze({
      role,mode,at,start:raw[4*i],fade:raw[4*i+1],curve:relayModes[raw[4*i+2]],score:raw[4*i+3]
    })));
    timelines.set(schedule,raw);
    return schedule;
  }
  function relayFrame(plan,levels,schedule,beat,values){
    const length=install(plan),raw=timelines.get(schedule);
    if(!raw || levels?.length!==8 || !Number.isFinite(beat))
      throw RangeError('Expected a checked stem relay and eight levels');
    evidence.view.set(raw);
    state.view.set(levels);
    if(values && plan.stems)return withStemGains(plan,values,()=>relayMix(length,beat));
    return relayMix(length,beat);
  }
  function relayMix(length,beat){
    const n=wasm.mleko_carbon_relay_frame(wire.ptr,length,state.ptr,8,evidence.ptr,16,beat,output.ptr,output.size);
    if(n!==24)throw RangeError('Invalid relay levels or transfer point');
    const v=output.view;
    return {gains:Array.from(v.subarray(0,8)),lights:Array.from(v.subarray(8,16)),
      weights:Array.from(v.subarray(16,24))};
  }
  function frame(input={},plan=current) {
    const length=install(plan);
    setDeck(0,input.a);
    setDeck(9,input.b);
    const h=input.handoff;
    // Outside adaptive handoffs the score timeline shares the gesture
    // clock. A paused master promoted away from the mix cannot make its
    // last cycle position jump when the other source takes over.
    if(!h && !plan.transition?.enabled)state.view[9*plan.master]+=rotated.get(plan)??0;
    // Keep an arrived deck at unity until its next partner starts. An
    // explicit controller position or gesture always has precedence.
    const solo=!h && rotated.has(plan) && plan.transition?.enabled && !!input.a?.playing!==!!input.b?.playing;
    const manual=solo&&(input.mix==null||input.mix===-1)?Number(!!input.b?.playing):input.mix??-1;
    if(h&&(plan.counterpoint?.enabled||!plan.transition||(h.leader!==0&&h.leader!==1)||
        ![h.mix,h.tension,h.resolve].every(v=>Number.isFinite(v)&&v>=0&&v<=1)))
      throw RangeError('Invalid Carbon handoff state');
    const relay=h?.relay;
    if(relay){
      if(!plan.relay || !timelines.has(relay.schedule))throw RangeError('Invalid handoff schedule');
      const w=relay.weights;
      state.view[19]=Math.max(w[0],w[1],w[2],w[3]);
      state.view[20]=Math.max(w[4],w[5],w[6],w[7]);
    }
    state.view[18]=h&&!relay&&manual===-1?h.mix:manual;
    // Route timeline and section automation to the active musical clock.
    if(h)wire.view[1]=h.leader;
    const written=wasm.mleko_carbon_frame(wire.ptr,length,state.ptr,relay?21:19,output.ptr,output.size);
    if(h)wire.view[1]=plan.master;
    if (written!==16)
      throw RangeError('Invalid Carbon playhead or signal');
    const [mix,gainA,gainB,wetA,wetB,delayA,delayB,pull,scatter,flash,phase,autoMix,duckA,duckB,
      cycleBeat,reaction]=output.view;
    const frame={mix,gainA,gainB,wetA,wetB,delayA,delayB,pull,scatter,flash,phase,autoMix,duckA,duckB,
      cycleBeat,reaction};
    if(h){
      if(!relay)frame.autoMix=h.mix;
      const {onTension,onResolve}=plan.transition;
      if(onTension.pull!==undefined){
        frame.pull+=(onTension.pull-pull)*h.tension;
        frame.scatter+=(onTension.scatter-scatter)*h.tension;
      }
      if(onResolve.merge!==undefined){
        frame.flash=Math.max(flash,onResolve.flash*h.resolve);
        frame.merge=onResolve.merge*h.resolve;
      }
    }
    return frame;
  }
  // Score beats are absolute to each local recording. A shorter replacement
  // never silently retimes a saved loop, and weak grids remain playable.
  function loopFor(rule,deck){
    if(!rule?.enabled || !deck?.grid?.reliable)return null;
    const start=deck.grid.secondsAt(rule.at),end=deck.grid.secondsAt(rule.at+rule.length);
    return start>=-1e-8 && end>start && end<=deck.duration+1e-8?rule:null;
  }
  return Object.freeze({orient,gestureFrame,gestureTargets,control,controlTargets,project,projectionSources,projectionTargets,loopFor,captureBeat:wasm.mleko_carbon_capture_beat,loopBeat:wasm.mleko_carbon_loop_beat,check,compile,frame,conduct,stemFrame,relayPlan,relayFrame,pace,align,arrangement,harmonic,handoff,get current(){return current;}});
}
