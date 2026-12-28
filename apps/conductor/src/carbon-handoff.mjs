// The host locates source beats on two potentially drifting grids. Blood
// compares the candidate windows and drives the tempo, tuning and gain curves.
export function createCarbonHandoff(wasm,reserve,refreshViews){
  let sample,result;
  function buffers(){
    if(!sample){
      sample=reserve(Float64Array,7*129);
      result=reserve(Float64Array,11);
    }
    refreshViews();
  }
  const clamp=x=>Math.min(2,Math.max(.5,x));
  const bpm=(d,t)=>d.grid.tempoAt(t);
  const ready=plan=>plan.transition?.enabled && plan.lock?.enabled && plan.phrase?.enabled && plan.harmony?.enabled;
  function rank(core,plan,tracks,grace=0){
    buffers();
    const {from,to,anticipate,duration,arrive,harmony}=plan.transition;
    const m=tracks[from],f=tracks[to],current=m.grid.beatAt(m.time),other=f.grid.beatAt(f.time);
    const {search,confidence,weights}=plan.phrase;
    const bias=plan.lock.offset>.5?plan.lock.offset-1:plan.lock.offset;
    const eligible=(d,start,end)=>(d.grid.markers??[]).filter(e=>e.kind===arrive &&
      e.confidence>=confidence && e.beat>=start-1e-6 && e.beat<=end+1e-6).slice(0,32);
    if(weights[arrive]===0)return [];
    const left=eligible(m,current+duration-grace,current+anticipate);
    const right=eligible(f,other-bias,other+anticipate+search-bias);
    const candidates=[];
    for(const a of left)for(const b of right){
      const shift=b.beat+bias-a.beat;
      const travel=Math.abs(shift-(other-current));
      if(travel>search+1e-6 || f.grid.secondsAt(b.beat+bias-duration)<-1e-8 ||
          f.grid.secondsAt(b.beat+bias)>=f.duration || m.grid.secondsAt(a.beat)>=m.duration)continue;
      let j=0,ok=true;
      for(let i=0;i<=duration*2;i++){
        const x=a.beat-duration+i/2,y=x+shift;
        const ta=m.grid.secondsAt(x),tb=f.grid.secondsAt(y);
        const ka=core.harmonic.keyAt(m.grid,ta,0,0),kb=core.harmonic.keyAt(f.grid,tb,0,0);
        const ma=bpm(m,ta),fb=bpm(f,tb);
        const u=ma*clamp(m.speed*core.pace(x,plan)),v=fb*clamp(f.speed*core.pace(y,plan));
        const p=i/(duration*2),rate=u+(v-u)*p*p*(3-2*p);
        if(rate<Math.max(ma,fb)*.5||rate>Math.min(ma,fb)*2){ok=false;break;}
        const lane=sample.view;
        lane[j++]=ka.key;lane[j++]=kb.key;lane[j++]=ka.confidence;lane[j++]=kb.confidence;
        lane[j++]=u;lane[j++]=v;
        lane[j++]=Number(!!((ka.manual&&ka.key<0)||(kb.manual&&kb.key<0)));
      }
      const strength=Math.min(a.confidence,b.confidence);
      if(!ok||!wasm.mleko_carbon_offer(sample.ptr,j,strength,Math.min(1,travel/Math.max(1,search)),
        Math.min(1,(a.beat-current)/anticipate),plan.harmony.confidence,plan.harmony.limit,
        Number(harmony==='exact'),result.ptr,result.size))continue;
      const [score,interval,fit,coverage,strain]=result.view;
      // In strict mode a confident mode clash or out-of-range target
      // must not masquerade as a successful exact match.
      if(harmony==='exact'&&coverage>=.25&&fit<coverage*.5)continue;
      candidates.push(Object.freeze({kind:arrive,leader:a.beat,follower:b.beat,shift,
        change:Math.round(shift-(other-current)),confidence:strength,score,interval,fit,coverage,strain,
        start:a.beat-duration,manual:a.manual||b.manual}));
    }
    return Object.freeze(candidates.sort((a,b)=>b.score-a.score||a.leader-b.leader||a.follower-b.follower));
  }

  // Align the evidence on the actual two source clocks, including each
  // tempo map, the chosen cue displacement and the lock offset. Blood
  // alone decides which windows, directions and fade shapes to use.
  function relayFor(core,plan,tracks,pair){
    if(!pair || !plan.relay || !tracks.every(d=>d.split?.at))return;
    const readings=new Float64Array((plan.transition.duration*8+1)*8);
    for(let i=0;i<2;i++){
      const {grid,split}=tracks[i];
      const start=pair.start+(i===plan.transition.to?pair.shift:0);
      for(let j=0;j<=plan.transition.duration*8;j++){
        const t=grid.secondsAt(start+j/8);
        readings.set(split.at(t),j*8+i*4);
      }
    }
    return core.relayPlan(plan,readings);
  }

  function clock(core,plan,tracks,resume){
    buffers();
    const decks=tracks.map(d=>({...d})),[a,b]=decks;
    const rule=plan.transition,{from,to,duration}=rule,m=decks[from],f=decks[to];
    const flags=Number(rule.tension==='gradual')+2*Number(rule.resolve==='native_key')+4*Number(rule.bass==='exchange');
    let options=resume?.options??rank(core,plan,decks),pair=options[0];
    let schedule=resume?.relay?.schedule??relayFor(core,plan,decks,pair);
    function relayAt(beat){
      const {weights}=core.relayFrame(plan,silence,schedule,beat);
      return {schedule,beat,weights};
    }
    const silence=new Float64Array(8);
    // Check on the first row where a new cue enters the horizon, even
    // when duration equals anticipation and the scan never hits beat zero.
    function review(now){
      const marker=m.grid.markers?.find(e=>e.kind===rule.arrive&&e.beat>now+rule.anticipate+1e-6);
      return marker?marker.beat-rule.anticipate:Infinity;
    }
    let landed=resume?.phase==='landed',retry=review(m.grid.beatAt(m.time));
    let left=pair?pair.leader-m.grid.beatAt(m.time):Infinity;
    let shift=pair?.shift??core.align(m.grid.beatAt(m.time),f.grid.beatAt(f.time),plan)-m.grid.beatAt(m.time);
    let elapsed=resume?.elapsed??0;
    const pace=(d,t)=>clamp(d.speed*core.pace(d.grid.beatAt(t),plan));
    function changeAt(x){
      const y=x+shift;
      const mt=m.grid.secondsAt(x),ft=f.grid.secondsAt(y);
      const ma=bpm(m,mt),fb=bpm(f,ft);
      const u=ma*pace(m,mt),v=fb*pace(f,ft);
      if(!wasm.mleko_carbon_bridge(pair?pair.leader-x:duration+1,duration,u,v,
        pair?.interval??0,from,flags,result.ptr,result.size))throw Error('Invalid Carbon transition');
      return result.view;
    }
    function next(dt=.01){
      const x=m.grid.beatAt(m.time);
      if(!pair&&x>=retry){
        options=rank(core,plan,decks,Math.min(.08,dt*8));
        pair=options[0];retry=review(x);
        if(pair){
          shift=pair.shift;
          schedule=relayFor(core,plan,decks,pair);
        }
      }
      if(pair&&!landed){
        left=pair.leader-x;
        if(left<=1e-8){landed=true;elapsed=Math.max(0,-left);}
      }
      // Once landed the incoming source owns the clock, including loops.
      // The silent original deck can reach its end without killing the lead.
      if(!landed){
        f.time=Math.max(0,Math.min(f.duration,f.grid.secondsAt(x+shift)));
      }
      const pos=landed?pair.leader+elapsed:x;
      const [progress,mix,tempo,owner,bassA,bassB,shiftA,shiftB,tension,resolve,curve]=changeAt(pos);
      const phase=landed?'landed':!pair?'searching':left<=duration?'mixing':'waiting';
      const leader=landed?to:owner;
      const actual=landed?bpm(f,f.time)*pace(f,f.time):tempo;
      f.rate=clamp(actual/bpm(f,f.time));m.rate=clamp(actual/bpm(m,m.time));
      const handoff={phase,progress,mix,leader,bassA,bassB,shiftA,shiftB,tension,resolve,curve,
        pair,options,elapsed,remaining:landed?0:left,tempo:actual};
      if(schedule){
        handoff.relay=relayAt(landed?duration:Math.max(0,duration-left));
        handoff.bassA=handoff.bassB=0;
      }
      const key=(d)=>core.harmonic.keyAt(d.grid,d.time,0,0);
      const ka=key(a),kb=key(b);
      const harmony={a:ka,b:kb,leader,shiftA,shiftB,shift:landed?(to?shiftB:shiftA):pair?.interval??0,
        status:landed?'arrived':pair?'bridge':'searching',quantized:true,
        outputA:core.harmonic.transpose(ka.key,Math.round(shiftA)),
        outputB:core.harmonic.transpose(kb.key,Math.round(shiftB))};
      const phrase={route:{pairs:pair?[pair]:[],edits:[],rejected:0},next:landed?null:pair,
        remaining:handoff.remaining,last:landed?pair:null,index:Number(landed)};
      const row={timeA:a.time,timeB:b.time,rateA:a.rate,rateB:b.rate,playA:a.playing,playB:b.playing,
        shift,reason:'locked',pace:decks[leader].rate,handoff,harmony,phrase};
      if(!m.playing&&!f.playing)return row;
      if(landed){
        const prior=f.grid.beatAt(f.time);
        f.time+=dt*pace(f,f.time+.5*dt*f.rate);
        const step=f.grid.beatAt(f.time)-prior;
        elapsed+=step;
        if(m.playing)m.time=m.grid.secondsAt(x+step);
        if(f.time>=f.duration){
          if(f.loop)f.time%=f.duration;
          else{f.time=f.duration;a.playing=b.playing=false;}
        }
        if(m.time>=m.duration){
          if(m.loop)m.time%=m.duration;
          else{m.time=m.duration;m.playing=false;}
        }
      }else{
        // Integrate in beat space. Crossing the landing keeps the fractional
        // overshoot, so the clock swap cannot insert a repeated or lost beat.
        const middle=x+.5*dt*actual/60;
        const beat=x+dt*changeAt(middle)[2]/60;
        m.time=m.grid.secondsAt(beat);
        f.time=Math.max(0,f.grid.secondsAt(beat+shift));
        // Commit the transfer before handling either file boundary. The
        // outgoing file can wrap in the very hop containing the arrival.
        if(pair && beat>=pair.leader-1e-8){
          landed=true;elapsed=Math.max(0,beat-pair.leader);
        }
        if(m.time>=m.duration){
          if(m.loop){m.time%=m.duration;retry=-Infinity;}
          else{
            m.time=m.duration;m.playing=false;
            if(!landed)f.playing=false;
          }
        }
        if(f.time>=f.duration){
          if(landed&&f.loop)f.time%=f.duration;
          else{
            f.time=f.duration;
            if(landed)a.playing=b.playing=false;
          }
        }
      }
      return row;
    }
    // A lane-only edit can reuse all pitch-corrected PCM and the locked
    // section pair. Replace pending gain decisions, never either playhead.
    function replan(nextPlan,rows){
      plan=nextPlan;
      schedule=relayFor(core,plan,decks,pair);
      if(!schedule)return;
      for(const row of rows){
        const h=row.handoff;
        if(h.relay)h.relay=relayAt(h.relay.beat);
      }
    }
    const cursor=i=>({time:decks[i].time,playing:decks[i].playing});
    return {next,replan,cursor,interpolate(p,q,u){
      if(!q||u<=0)return p;
      if(u>=1)return q;
      if(p.handoff.phase!==q.handoff.phase||p.handoff.pair!==q.handoff.pair)return p;
      const blend=(x,y)=>x+(y-x)*u;
      const time=(x,y)=>Math.abs(x-y)<.026?blend(x,y):x;
      const handoff={...p.handoff};
      for(const key of ['mix','progress','remaining','elapsed','tempo','tension','resolve']){
        if(Number.isFinite(handoff[key]))handoff[key]=blend(handoff[key],q.handoff[key]);
      }
      if(p.handoff.relay)handoff.relay=relayAt(blend(p.handoff.relay.beat,q.handoff.relay.beat));
      return {...p,handoff,timeA:time(p.timeA,q.timeA),timeB:time(p.timeB,q.timeB),
        rateA:blend(p.rateA,q.rateA),rateB:blend(p.rateB,q.rateB)};
    }};
  }
  return Object.freeze({rank,ready,clock,relayFor});
}
