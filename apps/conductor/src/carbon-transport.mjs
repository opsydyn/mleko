// Shared stereo graph. Changing the timebase never changes dry/echo routing.
export function createCarbonOutput(context){
  const master = context.createGain(), guard = context.createDynamicsCompressor();
  master.gain.value = 0.72;
  guard.threshold.value = -4;
  guard.knee.value = 2;
  guard.ratio.value = 16;
  guard.attack.value = 0.002;
  guard.release.value = 0.1;
  // An isolated peak can outrun a compressor. Preserve the centre of the
  // waveform exactly and round off the final 20% below digital full scale.
  const ceiling = context.createWaveShaper();
  ceiling.curve = Float32Array.from({length:4097}, (_, i) => {
    const x = i/2048 - 1, y = Math.abs(x);
    return y <= 0.8 ? x : Math.sign(x)*(0.8 + 0.2*Math.tanh((y-0.8)/0.2));
  });
  master.connect(guard).connect(ceiling);

  // The recorder taps ceiling. A take already contains that protected signal
  // and joins it downstream at unity, before either listening control. The
  // phones matrix can insert itself between trim and safety without changing
  // the printed programme. Safety also silences any private channels.
  const playback=context.createGain(), trim=context.createGain(), safety=context.createGain();
  safety.channelInterpretation='discrete';
  ceiling.connect(playback).connect(trim).connect(safety).connect(context.destination);

  let level=1,muted=false;
  const monitorOutput=Object.freeze({
    get state(){return {level,muted};},
    set(patch){
      const {level:next,muted:cut}={level,muted,...patch};
      if(!Number.isFinite(next)||next<0||next>1||typeof cut!=='boolean')
        throw RangeError('Monitor level must be within 0–1 and mute must be on or off');
      const now=context.currentTime;
      function ramp(param,target){
        if(now===0){param.value=target;return;}
        const from=param.value;
        hold(param,now);
        param.setValueAtTime(from,now);
        param.linearRampToValueAtTime(target,now+.004);
      }
      if(next!==level)ramp(trim.gain,next);
      if(cut!==muted)ramp(safety.gain,cut?0:1);
      level=next;muted=cut;
      return {level,muted};
    }
  });

  function hold(param, now) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else {
      const current = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(current,now);
    }
  }

  function voice(when,fade) {
    const dry = context.createGain();
    const wet = context.createGain(), delay = context.createDelay(8), output = context.createGain();
    dry.gain.value = wet.gain.value = 0;
    output.gain.setValueAtTime(0,when);
    output.gain.linearRampToValueAtTime(1,when+fade);
    dry.connect(output);
    delay.connect(wet).connect(output);
    output.connect(master);
    return {dry,wet,delay,output};
  }
  return {master,ceiling,hold,voice,playback,trim,safety,monitorOutput};
}

// The audio clock owns both independent playheads. Blood evaluates the pair
// on that clock, ahead of the speakers, even when visual frames are skipped.
export function createCarbonTransport(context, evaluate, onChange = () => {}) {
  const clamp = (x, max) => Math.min(max, Math.max(0, Number.isFinite(x) ? x : 0));
  const indices = i => i === null ? [0,1] : [i];
  const decks = Array.from({length:2}, () => ({
    buffer:null, grid:null, voice:null, rate:1, loop:false, held:0, ticket:0, match:null,
  }));
  const {master,hold,voice}=createCarbonOutput(context);
  let volume = 0.72;
  const duration = d => d.buffer?.duration ?? 0;
  function position(d, now) {
    if (!d.voice) return d.held;
    const t = d.held + d.rate*Math.max(0, now-d.voice.anchor);
    return d.loop ? t % duration(d) : Math.min(t, duration(d));
  }
  function state(i) {
    const d = decks[i];
    return {time:position(d,context.currentTime), duration:duration(d),
      rate:d.rate, loop:d.loop, playing:!!d.voice};
  }
  // Each voice has a distinct delay line. Wet gain is applied to its return,
  // so even an echo already in flight follows a cut on the crossfader.
  const [a,b] = decks;
  const horizon = 0.20, step = 0.01, fade = 0.008, preroll = 0.016;
  let timer = null, through = -1;
  function automate(reset = false) {
    if (!a.voice && !b.voice) {
      if (timer !== null) clearInterval(timer);
      timer = null;
      through = -1;
      return;
    }
    const now = context.currentTime;
    if (reset || through < now) {
      for (const {voice:v} of decks) if (v) {
        hold(v.dry.gain,now);
        hold(v.wet.gain,now);
        hold(v.delay.delayTime,now);
      }
      through = now;
    }
    while (through < now+horizon) {
      const at = through+step;
      const x = position(a,at), y = position(b,at);
      const liveA = !!a.voice && x<duration(a);
      const liveB = !!b.voice && y<duration(b);
      const out = evaluate(x,y,liveA,liveB,a.rate,b.rate);
      for (const d of decks) {
        const v = d.voice;
        if (!v) continue;
        const [gain,wet,delay,bpm,t] = d === a
          ? [out.gainA,out.wetA,out.delayA,out.bpmA,x]
          : [out.gainB,out.wetB,out.delayB,out.bpmB,y];
        const tail = d.loop ? 1 : clamp((duration(d)-t)/(0.012*d.rate),1);
        v.dry.gain.linearRampToValueAtTime(clamp(gain,2)*tail,at);
        v.wet.gain.linearRampToValueAtTime(clamp(wet,2)*tail,at);
        const seconds = clamp(delay*60/bpm,8);
        v.delay.delayTime.linearRampToValueAtTime(seconds,at);
      }
      through = at;
    }
    if (timer === null) {
      timer = setInterval(automate,35);
      timer.unref?.();
    }
  }
  function refresh() { automate(true); }
  function changed() { refresh(); onChange(); }

  function disconnect(v) {
    for (const node of [v.source,v.dry,v.delay,v.wet,v.output]) node.disconnect();
  }
  function begin(d, when) {
    const source=context.createBufferSource(), {dry,wet,delay,output}=voice(when,fade);
    const v = d.voice = {source, dry, wet, delay, output, when, anchor:when};
    source.buffer = d.buffer;
    source.loop = d.loop;
    source.playbackRate.value = d.rate;
    source.connect(dry);
    source.connect(delay);
    source.onended = () => {
      disconnect(v);
      if (d.voice !== v) return;
      d.voice = null;
      d.held = duration(d);
      changed();
    };
    source.start(when,d.held);
  }
  function stop(d, now) {
    d.ticket++;
    d.match = null;
    const v = d.voice;
    if (!v) return;
    d.held = position(d,now);
    d.voice = null;
    if (now <= v.when) {
      v.source.stop(now);
      disconnect(v);
    } else {
      hold(v.output.gain,now);
      v.output.gain.linearRampToValueAtTime(0,now+fade);
      v.source.stop(now+fade);
    }
  }

  function setGrid(i,grid) {
    if (['beatAt','secondsAt','tempoAt'].some(key => typeof grid?.[key] !== 'function'))
      throw TypeError('Expected a deck timeline');
    decks[i].grid = grid;
    a.match = b.match = null;
  }
  function load(i,buffer,grid) {
    if (!(buffer?.duration>0 && Number.isFinite(buffer.duration)))
      throw TypeError('Expected decoded audio');
    setGrid(i,grid);
    const d = decks[i];
    stop(d,context.currentTime);
    Object.assign(d,{buffer,held:0,rate:1,loop:false});
    changed();
  }
  async function play(i = null) {
    const selected = indices(i).map(id=>decks[id]).filter(d=>d.buffer);
    if (!selected.length) return false;
    const pending = selected.filter(d=>!d.voice).map(d=>[d,++d.ticket]);
    if (!pending.length) return true;
    if (context.state !== 'running') await context.resume();
    const when = context.currentTime + preroll;
    let started = false;
    for (const [d,ticket] of pending) {
      if (d.ticket !== ticket) continue;
      // A cue armed against a moving leader needs the phase at launch,
      // even if the performer waits a few bars between Sync and Play.
      if (d.match?.voice) {
        const aligned = alignment(d,d.match,when);
        if (aligned) Object.assign(d,aligned);
      }
      d.match = null;
      if (d.held >= duration(d)) d.held = 0;
      begin(d,when);
      started = true;
    }
    if (started) changed();
    return started;
  }
  function pause(i = null) {
    const now = context.currentTime;
    for (const id of indices(i)) stop(decks[id],now);
    changed();
  }
  function seek(i,seconds) {
    const d = decks[i];
    if (!d.buffer || !Number.isFinite(seconds)) return;
    const now = context.currentTime, resume = !!d.voice;
    stop(d,now);
    d.held = clamp(seconds,duration(d));
    if (resume && d.held < duration(d)) begin(d,now+preroll);
    changed();
  }
  function setRate(i,value) {
    const d = decks[i];
    if (!Number.isFinite(value)) return;
    const now = context.currentTime, v = d.voice;
    d.held = position(d,now);
    d.match = null;
    d.rate = Math.max(0.5,Math.min(2,value));
    if (v) {
      v.anchor = Math.max(now,v.when);
      v.source.playbackRate.setValueAtTime(d.rate,now);
    }
    changed();
  }
  function setLoop(i,value) {
    const d = decks[i], v = d.voice, now = context.currentTime;
    d.held = position(d,now);
    d.loop = !!value;
    if (v) {
      v.anchor = Math.max(now,v.when);
      v.source.loop = d.loop;
    }
    changed();
  }

  // One-shot local beat alignment. Match the fractional phase at the actual
  // restart time, retaining the follower's nearest beat inside its file.
  // Changing playback speed shifts pitch too. There is no hidden time stretch.
  function alignment(d,leader,when) {
    const ref = position(leader,when), here = position(d,when);
    const leadBeat = leader.grid.beatAt(ref);
    const nearest = leadBeat + Math.round(d.grid.beatAt(here)-leadBeat);
    const target = [nearest,nearest+1,nearest-1].map(b=>d.grid.secondsAt(b))
      .filter(t=>Number.isFinite(t) && t>=0 && t<duration(d))
      .sort((x,y)=>Math.abs(x-here)-Math.abs(y-here))[0];
    if (target === undefined) return false;
    const rate = leader.grid.tempoAt(ref)*leader.rate / d.grid.tempoAt(target);
    if (!(rate>=0.5 && rate<=2)) return false;
    return {held:target,rate};
  }
  function sync(i) {
    const d = decks[i], leader = decks[1-i];
    if (!d?.buffer || !leader?.buffer) return false;
    const now = context.currentTime, resume = !!d.voice, when = now+preroll;
    const aligned = alignment(d,leader,resume?when:now);
    if (!aligned) return false;
    stop(d,now);
    Object.assign(d,aligned);
    if (resume) begin(d,when);
    else if (leader.voice) d.match = leader;
    changed();
    return true;
  }

  return {
    load,play,pause,seek,setRate,setLoop,sync,state,refresh,setGrid,
    get volume() { return volume; },
    set volume(value) {
      if (!Number.isFinite(value)) return;
      volume = clamp(value,1);
      master.gain.setTargetAtTime(volume,context.currentTime,0.004);
    },
  };
}
