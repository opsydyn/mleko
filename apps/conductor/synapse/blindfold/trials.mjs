// The operating system supplies fresh independent entropy on every trial.
// Only the switch callback needs a physical source index before the reveal.
const secureRandom=()=>globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
const labels=['a','b','x'];
const empty=()=>({a:0,b:0,x:0});
const inRange=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;

export function trials(policy,kernel,random=secureRandom){
  const rules={...policy};
  if(!inRange(rules.trials,4,32)||!inRange(rules.listen,250,5000)||
     !inRange(rules.fade,5,50)||!inRange(rules.confidence,90,99))throw Error('Invalid Blindfold policy.');
  const rounds=[];
  let aborted=false,summary=null,route=draw();
  let active=null,heard=empty(),since=0,last=0;

  function draw(){
    const entropy=random();
    if(!inRange(entropy,0,0xffffffff))throw Error('Missing random trial data.');
    const {a,b,x}=kernel.route(entropy);
    if(![a,b,x].every(index=>index===0||index===1)||a===b)throw Error('Invalid trial routing.');
    return {a,b,x};
  }
  function clock(now){
    if(!Number.isFinite(now)||now<last)throw Error('Use the current audio clock.');
    last=now;
  }
  function checkOpen(){
    if(aborted||summary)throw Error('This listening test has ended.');
  }
  function status(now){
    clock(now);
    const times={...heard};
    if(active)times[active]+=1000*Math.max(0,now-since);
    // Compensate for floating-point error at an exact millisecond boundary.
    for(const label of labels)times[label]=Math.floor(times[label]+1e-7);
    return {trial:Math.min(rounds.length+1,rules.trials),active,heard:times,
      ready:!aborted&&!summary&&labels.every(k=>times[k]>=rules.listen),complete:!!summary,aborted};
  }
  function pause(now){
    clock(now);
    if(active)heard[active]+=1000*Math.max(0,now-since);
    active=null;
  }
  function listen(label,now,switchFn){
    checkOpen();
    if(!labels.includes(label)||typeof switchFn!=='function')throw Error('Select A, B or X.');
    pause(now);
    const delay=switchFn(route[label]);
    if(!Number.isFinite(delay)||delay<0)throw Error('Invalid monitor switch time.');
    since=now+delay;
    active=label;
  }
  function abort(){
    active=route=summary=null;
    heard=empty();rounds.length=0;aborted=true;
  }
  function answer(label,preference,now){
    checkOpen();
    if(!['a','b'].includes(label))throw Error('Choose A or B for X.');
    if(preference===undefined)preference=null;
    if(!['a','b',null].includes(preference))throw Error('Choose A, B or no preference.');
    if(!status(now).ready)throw Error('Listen to A, B and X for the minimum time first.');
    active=null;heard=empty();
    rounds.push({...route,answer:label,preference,correct:route[label]===route.x});
    try{
      if(rounds.length<rules.trials){
        route=draw();
        return;
      }
      route=null;
      // Preference is tallied by physical source, independently of X accuracy.
      const preferences=[0,0];
      let correct=0,neutral=0;
      for(const round of rounds){
        if(round.correct)correct++;
        if(round.preference===null)neutral++;
        else preferences[round[round.preference]]++;
      }
      const total=rounds.length;
      const {probability,significant}=kernel.verdict(rules,correct,total);
      summary={correct,total,probability,significant,preferences,neutral,rounds};
    }catch(error){
      abort();
      throw error;
    }
  }
  return {status,listen,pause,answer,abort,result:()=>summary&&structuredClone(summary)};
}
