import {contrast} from './analysis.mjs';

export const axes=['tone','dynamics','width'];
export const labels={tone:['Darker','Brighter'],dynamics:['Less crest','More crest'],width:['Narrower','Wider']};
const validIndex=index=>index===0||index===1;
const validChoice=key=>key==='a'||key==='b';

// Accept only a completed in-memory run. Recount the physical source votes
// independently of correctness, ignoring the display names and reported p.
export function evidence(kernel,rules,blind,report,clips,isolated){
  const {total,rounds,levels,policy,passage}=report;
  const invalid=()=>{throw Error('Use a complete matched test under the active score.')};
  if(total!==blind.trials||rounds?.length!==total||!['listen','trials','fade','confidence'].every(k=>policy?.[k]===blind[k])||
     levels?.length!==2||!levels.every(s=>Number.isFinite(s.matched)&&Number.isFinite(s.gain)&&s.gain<=0)||
     Math.abs(levels[0].matched-levels[1].matched)>.1||clips?.length!==2||
     !clips.every(c=>c.rate===passage.rate&&c.left.length===passage.frames))invalid();
  const votes=[0,0];
  let correct=0;
  for(const r of rounds){
    if(!validIndex(r.a)||r.b!==1-r.a||!validIndex(r.x)||!validChoice(r.answer)||
       !(r.preference===null||validChoice(r.preference))||r.correct!==(r[r.answer]===r.x))invalid();
    if(r.correct)correct++;
    if(r.preference!==null)votes[r[r.preference]]++;
  }
  const [left,right]=votes;
  if(correct!==report.correct||left!==report.preferences?.[0]||right!==report.preferences?.[1]||
     total-left-right!==report.neutral)invalid();
  const result=kernel.qualify(rules,blind,correct,left,right);
  if(!result.direction)return result;
  // Contrast points from source one to source two. The stored counts tell
  // us which way to orient it, even when the setup order is swapped.
  const change=isolated??contrast(...clips);
  if(!axes.some(k=>change[k]))return result;
  return {...result,entry:{trials:total,confidence:blind.confidence,correct,left,right,...change}};
}

// A content key for the exact original PCM window. Source order, proposal
// choice, mix filename and reference never participate in this key.
export async function passageId(mix,{rate,start,frames},axis){
  const end=start+frames;
  if(!Number.isInteger(start)||!Number.isInteger(frames)||!Number.isInteger(rate)||
     rate!==mix.rate||start<0||frames<.4*rate||frames>8*rate||
     end>mix.left.length||end>mix.right.length)throw Error('Check the original passage.');
  const digest=async data=>new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  // Discern tests each processor independently. Keep the original key
  // format for Taste and Context. Changing labels or amounts never adds votes.
  if(axis!==undefined&&!axes.includes(axis))throw Error('Unknown Discern processor.');
  const key=new Uint8Array(axis===undefined?68:69);
  if(axis!==undefined)key[68]=axes.indexOf(axis);
  new DataView(key.buffer).setUint32(0,rate,true);
  key.set(await digest(mix.left.subarray(start,end)),4);
  key.set(await digest(mix.right.subarray(start,end)),36);
  return Array.from(await digest(key),v=>v.toString(16).padStart(2,'0')).join('');
}

// Each qualifying passage contributes at most one sign per attribute.
// A stricter confidence setting can withhold old tests immediately.
export function profile(kernel,rules,blind,rows,now=Date.now(),accept=()=>true){
  const votes=Object.fromEntries(axes.map(k=>[k,[0,0]]));
  const used=new Set(),history=[];
  for(const row of rows){
    if(used.has(row.id)||row.saved>now||Math.min(row.expires,row.saved+rules.retain*86400000)<=now)continue;
    used.add(row.id);
    const policy={trials:row.trials,confidence:Math.max(blind.confidence,row.confidence)};
    const {direction}=kernel.qualify(rules,policy,row.correct,row.left,row.right);
    const active=accept(row);
    history.push({row,direction,active});
    if(!direction||!active)continue;
    for(const key of axes){
      const sign=direction*row[key];
      if(sign)votes[key][sign>0?1:0]++;
    }
  }
  const weights=Object.fromEntries(axes.map(k=>[k,kernel.weight(rules,...votes[k])]));
  return {votes,weights,history};
}

export function describe(entry,direction){
  return axes.filter(key=>entry[key]).map(key=>labels[key][entry[key]*direction>0?1:0]).join(' · ');
}
