// Whole-track gestures latch across phrase boundaries. Apply the mix
// section's wet ceiling to each effect, including unmatched passages.
export function sections(pair,policy){
  const roles=new Map(pair.alignment?.pairs.map(p=>[p.i,p.a]));
  const rate=pair.songs[0].rate;
  return pair.profiles[0].map(({at},i)=>{
    const role=roles.get(i)??'cue';
    return {at:Math.round(at*rate),role,wet:(policy.automation[role]??policy.automation.cue)/100};
  });
}

export function sessionReader({take,sections}){
  let event=0,section=0;
  const weights=[1,1,1],current={...take.base};
  weights.direct=current;
  return frame=>{
    while(event<take.events.length&&take.events[event].frame<=frame){
      const {key,value}=take.events[event++];
      current[key]=value;
    }
    while(section<sections.length&&sections[section].at<=frame){
      const amount=sections[section++].wet;
      weights[0]=weights[1]=weights[2]=amount;
    }
    return weights;
  };
}

export function stage(take,sections){
  return {...take.base,width:take.base.spread,session:{take,sections}};
}
