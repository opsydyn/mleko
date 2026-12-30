import {stamp} from '../comp/sources.mjs';
import {probeKernel} from './probes.mjs';
import {isolation,passages} from './isolation.mjs';

const $=name=>document.getElementById('ds'+name);
const buttons=['Tone','Dynamics','Width'];
const hint=message=>$('Hint').textContent=message;

export async function prepareDiscern(bytes,spectrum){
  const tests=isolation(await probeKernel(bytes));
  return {...tests,...spectrum?.extend(tests),spectrum,mount:actions=>rack(tests,actions)};
}

function rack(tests,{start,focus}){
  let enabled=false,mix,cues=[],axis='tone',policy;
  function clear(){
    mix=policy=null;cues=[];
    $('Rack').hidden=true;
    $('Cue').replaceChildren();
    hint('');
  }
  function select(){
    const cue=cues[$('Cue').selectedIndex];
    $('Start').disabled=!enabled||!cue;
    if(cue)focus(cue);
    hint('');
  }
  $('Cue').onchange=select;
  for(const key of buttons)$(key).onclick=()=>{
    axis=key.toLowerCase();
    for(const k of buttons)$(k).setAttribute('aria-pressed',String(k===key));
    hint('');
  };
  $('Start').onclick=()=>{
    if($('Start').disabled)return;
    select();
    try{
      const cue=cues[$('Cue').selectedIndex];
      start(()=>tests.prepare(mix.songs[0],cue,axis,policy),hint);
    }catch(e){hint(e.message)}
  };
  function update(pair,p,{usable,busy,remaining,stale}){
    if(!p.discern||!pair)return clear();
    if(mix!==pair){
      mix=pair;cues=passages(mix);
      $('Cue').replaceChildren(...cues.map(c=>{
        const rate=pair.songs[0].rate;
        return new Option(stamp(c.start/rate)+' – '+stamp((c.start+c.frames)/rate),c.start+'-'+c.frames);
      }));
      hint('');
    }
    policy=p;
    $('Rack').hidden=false;
    $('Cue').disabled=!cues.length;
    enabled=usable&&!busy;
    $('Start').disabled=!enabled||$('Cue').selectedIndex<0;
    const {eq,ratio,width}=p.discern;
    $('Shelf').textContent='+'+eq+' dB';
    $('Ratio').textContent=ratio+':1';
    $('Side').textContent='+'+width+'%';
    $('Limits').textContent=p.blindfold.trials+' trials · '+p.blindfold.listen+' ms per label · '+remaining+' runs left';
    const insufficient=p.taste.consent==='explicit'&&2**(1-p.blindfold.trials)>(100-p.taste.confidence)/100;
    $('Guide').textContent=stale?'Compare again after the analysis settings changed.':
      !remaining?'Laboratory allowance reached.':!usable?'Check the score permissions or finish the active task.':
      !cues.length?'Choose a mix with a passage of at least 400 ms.':
      insufficient?'Listening only. Increase trials to reach the preference threshold.':
      'Original mix vs one adjustment · loudness matched · one run per test';
  }
  function choose({start,end}){
    const i=cues.findIndex(c=>c.start>=start&&c.start+c.frames<=end);
    $('Cue').selectedIndex=i;
    $('Start').disabled=i<0||!enabled;
    if(i>=0)select();
    else hint('This passage is too short. Choose another passage.');
  }
  return {clear,update,choose};
}
