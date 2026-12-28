// Thin adapter for the native Carbon score record. Each checked score owns a
// snapshot. Native scratch buffers can be reused by previews and hot edits.
export function createCarbonCore(wasm, reserve, refreshViews, arrangement, harmonic) {
  const source = reserve(Uint8Array, 16384);
  const text = reserve(Uint8Array, 512);
  const wire = reserve(Float64Array, 852);
  const state = reserve(Float64Array, 19);
  const output = reserve(Float64Array, 16);
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const sections = ['flow','buildup','breakdown','drop'];
  const signals = ['', 'energy','bass','air','hit'];
  const records = new WeakMap();
  let current = null, installed = null;

  function check(raw) {
    if (typeof raw !== 'string') return {ok:false, offset:0, line:1, column:1, message:'Expected a Carbon score'};
    const skip = Number(raw.startsWith('\ufeff'));
    const code = raw.slice(skip);
    const fail = (message, at = 0) => {
      const lines = code.slice(0,at).split(/\r\n|\n|\r/);
      return {ok:false, offset:skip+at, line:lines.length, column:[...lines.at(-1)].length+1, message};
    };
    if (code.length > source.size) return fail('Score exceeds 16 KiB');
    const bytes = encoder.encode(code);
    if (bytes.length > source.size) return fail('Score exceeds 16 KiB');
    refreshViews();
    source.view.set(bytes);
    const error = wasm.mleko_carbon_compile(source.ptr,bytes.length,wire.ptr,wire.size,text.ptr,text.size);
    refreshViews();
    const label = decoder.decode(text.view.subarray(0,text.view.indexOf(0)));
    if (error) return fail(label,decoder.decode(bytes.subarray(0,error-1)).length);
    // Old records end after their final pace key. A phrase record has
    // a fixed extension after all 64 pace slots, followed by cue triples.
    // The harmony tag is cleared by Blood on success for shorter scores.
    const length=wire.view[654]?660+3*wire.view[659]:wire.view[62]?462+3*wire.view[63]:328+2*wire.view[60];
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
    for(const rows of [decks,keys,routes,reactions,pace]) {
      rows.forEach(Object.freeze);
      Object.freeze(rows);
    }
    const plan = Object.freeze({ok:true,kind:'carbon',title:label,decks,master,cycle,keys,routes,reactions,lock,pace,phrase,harmony});
    records.set(plan,data);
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
  function install(plan) {
    const data=records.get(plan);
    if (!data) throw Error('Expected a checked Carbon score from this engine');
    refreshViews();
    if (installed!==data) { wire.view.set(data); installed=data; }
    return data.length;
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
  function frame(input={},plan=current) {
    const length=install(plan);
    setDeck(0,input.a);
    setDeck(9,input.b);
    state.view[18]=input.mix ?? -1;
    if (wasm.mleko_carbon_frame(wire.ptr,length,state.ptr,state.size,output.ptr,output.size)!==16)
      throw RangeError('Invalid Carbon playhead or signal');
    const [mix,gainA,gainB,wetA,wetB,delayA,delayB,pull,scatter,flash,phase,autoMix,duckA,duckB,
      cycleBeat,reaction]=output.view;
    return {mix,gainA,gainB,wetA,wetB,delayA,delayB,pull,scatter,flash,phase,autoMix,duckA,duckB,
      cycleBeat,reaction};
  }
  return Object.freeze({check,compile,frame,pace,align,arrangement,harmonic,get current(){return current;}});
}
