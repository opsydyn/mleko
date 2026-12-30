import {matchClips} from '../blindfold/audio.mjs';
import {axes} from '../taste/profile.mjs';
import {nudge} from '../taste/agent.mjs';
import {deltas} from '../taste/analysis.mjs';
import {schema as context} from '../context/map.mjs';

const controls={
  tone:{key:'eq',min:1,max:6,sign:1,name:'EQ',setting:n=>'+'+n+' dB shelf',hint:'Choose a passage with bass and treble.'},
  dynamics:{key:'ratio',min:2,max:4,sign:-1,name:'Dynamics',setting:n=>n+':1 compression',hint:'Choose a passage with clear peaks.'},
  width:{key:'width',min:1,max:50,sign:1,name:'Stereo width',setting:n=>'+'+n+'% side',hint:'Choose a passage with a stereo image.'}
};
export const tested=Object.freeze(Object.fromEntries(axes.map(k=>[k,controls[k].sign])));

// Stay on the tested side of neutral. Discern only tested a high shelf,
// compression and widening. A low bell or a narrowing is a different test.
export function adjust(key,value,hz,weights,limits,changes){
  const neutral={gain:0,ratio:1,spread:100}[key];
  if(key==='gain'&&hz<2000||value<=neutral||value>limits[key][1])return value;
  return nudge(key,value,hz,weights,limits,changes);
}

export function setting({axis,amount}){
  const control=controls[axis];
  return control.name+' · '+control.setting(amount);
}

// Do not migrate comparisons of complete renders into the isolated profile.
// Reject any row containing a second vote, even if read back from storage.
export const schema={
  name:'mleko.synapse.discern',
  fields:[...context.fields,'axis','amount','listen','fade'],
  check(row){
    const {axis,amount,listen,fade}=row;
    if(!Number.isInteger(listen)||listen<250||listen>5000||!Number.isInteger(fade)||fade<5||fade>50)return false;
    if(!context.check(row)||!axes.includes(axis)||!Number.isInteger(amount))return false;
    const {sign,min,max}=controls[axis];
    return amount>=min&&amount<=max&&axes.every(key=>row[key]===(key===axis?sign:0));
  }
};

export function active(row,policy){
  return schema.check(row)&&row.amount===policy?.discern?.[controls[row.axis].key]&&
    row.trials===policy.blindfold.trials&&row.listen>=policy.blindfold.listen&&row.fade===policy.blindfold.fade;
}

// Use the original mix clock, regardless of the selected master or proposals.
// Never combine a short tail with samples across a section boundary.
export function passages(pair){
  const mix=pair.songs[0],{rate}=mix,limit=mix.left.length;
  if(!Number.isInteger(rate)||rate<8000||rate>192000||mix.right.length!==limit)
    throw Error('Check the mix sample clock.');
  const result=[];
  for(const {at,duration} of pair.spectrum?.track??pair.profiles[0]){
    const end=Math.min(limit,Math.round((at+duration)*rate));
    for(let start=Math.round(at*rate);start<end;start+=8*rate){
      const frames=Math.min(end-start,8*rate);
      if(frames>=Math.ceil(.4*rate))result.push({start,frames});
    }
  }
  return result;
}

export function isolation(kernel){
  // Only a monitor pair produced here can earn a vote. Do not infer
  // attribution from a UI selection, user filename or downloaded report.
  const verified=new WeakMap();
  function prepare(mix,cue,axis,policy){
    const {rate}=mix,{start,frames}=cue,end=start+frames;
    const rules=policy?.discern;
    if(!axes.includes(axis)||!rules||!Number.isSafeInteger(start)||start<0||
       !Number.isSafeInteger(frames)||frames<=0||end>mix.left.length||end>mix.right.length)
      throw Error('Choose an isolated test and a valid passage.');
    const {key,hint,name}=controls[axis],amount=rules[key];
    if(!(amount<=policy.correction?.[key]))throw Error('Check the correction limits.');
    const original={left:mix.left.subarray(start,end),right:mix.right.subarray(start,end),rate};
    const processed=kernel.render(original,axis,rules);
    return {
      names:['Original mix',setting({axis,amount})],cue:{start,frames},rate,
      async match(blind,cancelled){
        const matched=await matchClips(blind,[original,processed],cancelled);
        const delta=deltas(...matched.clips);
        const sign=delta&&kernel.direction(axis,...delta);
        if(!sign)throw Error(name+' change too small after matching. '+hint);
        verified.set(matched.clips,{start,frames,rate,axis,amount,sign});
        return matched;
      }
    };
  }
  function attribute(clips,passage,policy){
    const test=verified.get(clips);
    if(!test)throw Error('Listening only. Full renders cannot teach a single preference.');
    verified.delete(clips);
    const {axis,amount,sign,start,frames,rate}=test;
    if(policy?.discern?.[controls[axis].key]!==amount||passage.start!==start||
       passage.frames!==frames||passage.rate!==rate)
      throw Error('The test settings or passage changed. Nothing to save.');
    const {listen,fade}=policy.blindfold;
    return {axis,amount,listen,fade,tone:0,dynamics:0,width:0,[axis]:sign};
  }
  return {prepare,attribute,schema,setting,active,adjust,tested};
}
