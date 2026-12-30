import {findings} from '../reference/compare.mjs';
import {suggest} from '../correction/rules.mjs';
import {proposals} from '../correction/patch.mjs';

export function windows(pair){
  const matched=pair.alignment?.pairs;
  const list=matched?.length?matched:pair.profiles[0].map((mix,i)=>({mix,ref:pair.profiles[1][i],i,a:'cue',b:'cue'}));
  return list.map(({mix,ref,i,a,b})=>({
    phrase:i+1,role:a,at:mix.at,duration:mix.duration,
    row:{id:'phrase-'+i,phrase:i+1,slot:7,name:'Phrase '+(i+1),unit:'LUFS',mix,ref,
      x:mix.level,y:ref.level,match:a+' / '+b,role:a}
  }));
}
export function advise(w,policy){
  const {mix,ref}=w.row;
  const rows=findings([mix],[ref]).map(f=>({...f,id:'00000000-F'+f.slot,role:w.role}));
  const report=rows.map(f=>'['+f.id+'] '+f.name+' A '+f.x+' · A−B '+f.delta.toFixed(2)+' · section '+w.role).join('\n');
  const reply=suggest(report,{...policy.correction,automation:policy.automation});
  const patches=proposals(reply,rows,policy.correction,policy.automation);
  if(!patches.length)return {note:'No supported gap exceeds the local thresholds.'};
  const p={...patches[0],id:'local-P'+w.phrase};
  const reasons=[];
  for(const patch of patches){
    if(patch.gain){p.gain=patch.gain;p.hz=patch.hz}
    if(patch.ratio!==1)p.ratio=patch.ratio;
    if(patch.width!==100)p.width=patch.width;
    const f=rows.find(r=>r.id===patch.id);
    reasons.push(f.name+' '+(f.delta>0?'+':'')+f.delta.toFixed(1)+(f.slot===2?' dB':' pp'));
  }
  return {patch:p,note:'Mix minus reference · '+reasons.join(' · ')};
}
