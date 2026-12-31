// The host maps a shared musical position onto both independent source
// timelines. Blood owns pitch analysis, musical quantisation and choice of
// relationship. The same decision drives the PCM renderer and display.
export function createCarbonHarmonic(wasm,detect) {
  const unknown=Object.freeze({time:0,key:-1,confidence:0});
  const reasons=['invalid','unknown','weak','mode','limit'];
  const families=['','exact','relative','fifth'];
  function indexAt(rows,time){
    let lo=0,hi=rows.length;
    while(lo<hi){
      const i=(lo+hi)>>>1;
      if(rows[i].time<=time+1e-9)lo=i+1;else hi=i;
    }
    return lo-1;
  }
  function lookup(rows,time){
    return rows[indexAt(rows,time)];
  }
  function bind(grid,duration,keys,plan,index){
    // Key cues are in source beats. 'auto' releases a manual override,
    // 'none' deliberately marks percussion or unpitched material.
    const rules=plan.harmony.keys.filter(k=>k.deck===index)
      .map(k=>Object.freeze({...k,manual:true,confidence:1,
        time:k.beat===0?0:Math.max(0,grid.secondsAt(k.beat))}))
      .filter(k=>k.time<duration).sort((a,b)=>a.time-b.time);
    const times=new Set([0,...keys.map(r=>r.time),...rules.map(r=>r.time)]);
    const events=[];
    for(const time of [...times].sort((a,b)=>a-b)){
      const rule=lookup(rules,time);
      const live=rule&&rule.key!==-2?rule:lookup(keys,time)??unknown;
      const prior=events.at(-1);
      if(prior?.key===live.key && prior.manual===!!live.manual && prior.confidence===live.confidence)continue;
      events.push(Object.freeze({time,key:live.key,confidence:live.confidence,manual:!!live.manual}));
    }
    return Object.freeze(events);
  }
  function keyAt(grid,time,delta,confidence){
    if(!grid?.keys)return unknown;
    const current=indexAt(grid.keys,time);
    const now=grid.keys[current]??unknown;
    if(!delta||now.manual||now.key<0||now.confidence<confidence)return now;
    const probe=grid.secondsAt(grid.beatAt(time)+delta);
    if(probe<0||probe>=grid.duration)return now;
    const target=indexAt(grid.keys,probe);
    // Only quantize within a continuous run of reliable estimates. A short
    // rest or a score override is a barrier even if both ends are pitched.
    for(let j=Math.min(current,target);j<=Math.max(current,target);j++){
      const sample=grid.keys[j];
      if(!sample||sample.manual||sample.key<0||sample.confidence<confidence)return now;
    }
    return grid.keys[target];
  }
  function decide(rule,lead,follow){
    const code=wasm.mleko_carbon_harmonize(lead.key,follow.key,lead.confidence,follow.confidence,
      rule.confidence,rule.limit,Number(rule.mode==='exact'));
    if(!code)throw RangeError('Invalid Carbon key or matching policy');
    if(code<16)return {status:reasons[code],shift:0};
    return {status:families[code>>4],shift:(code&15)-6};
  }
  function transpose(key,n){
    return key<0?key:12*Math.floor(key/12)+(key+12+n)%12;
  }
  function at(plan,decks,reason){
    const rule=plan.harmony;
    if(!rule)return;
    const i=plan.master,m=decks[i];
    const running=decks.every(d=>d.playing);
    const enabled=plan.lock?.enabled && rule.enabled;
    const sync=enabled && reason==='locked';
    const beat=sync?m.grid.beatAt(m.time):0;
    const delta=sync?wasm.mleko_carbon_key_probe(beat,rule.change)-beat:0;
    const a=keyAt(decks[0].grid,decks[0].time,delta,rule.confidence);
    const b=keyAt(decks[1].grid,decks[1].time,delta,rule.confidence);
    const {status,shift}=enabled&&running?decide(rule,i?b:a,i?a:b):
      {status:enabled?'solo':'off',shift:0};
    const shiftA=i?shift:0,shiftB=i?0:shift;
    return {a,b,leader:i,status,shift,shiftA,shiftB,
      outputA:transpose(a.key,shiftA),outputB:transpose(b.key,shiftB),quantized:sync};
  }
  return Object.freeze({detect,bind,keyAt,decide,at,transpose});
}
