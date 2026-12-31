export const roles=['intro','buildup','drop','breakdown','verse','chorus','cue'];
export function source(levels){
  return ['automation {','  fade '+levels.fade+' ms',...roles.map(k=>'  '+k+' '+levels[k]),'}'].join('\n');
}
export function layoutFor(pair,row){
  if(row.role==='cue')return [{at:row.mix.at,duration:row.mix.duration,role:'cue',row}];
  return pair.alignment.pairs.filter(p=>roles.includes(p.a)).map(p=>({
    at:p.mix.at,duration:p.mix.duration,role:p.a,
    row:{id:'phrase-'+p.i,slot:7,name:'Phrase loudness',unit:'LUFS',mix:p.mix,ref:p.ref,
      x:p.mix.level,y:p.ref.level,match:p.a+' / '+p.b+' · '+p.score+'%'}
  }));
}
export function automation(levels,limits,layout,cited){
  if(!levels[cited])throw Error('Keep the cited section active or discard this proposal.');
  for(const key of roles){
    if(levels[key]>limits[key])throw Error(key+' exceeds the score limit of '+limits[key]+'%.');
    if(levels[key]&&!layout.some(w=>w.role===key))throw Error('No matched '+key+' section.');
  }
  const spans=[];
  for(const {at,duration,role} of layout){
    const amount=levels[role]/100;
    if(amount)spans.push({start:at,end:at+duration,amount});
  }
  return {levels,spans};
}

// Join adjacent active spans across a centred transition. At a dry boundary
// fade entirely inside the enabled span, keeping unselected PCM untouched.
export function envelope({levels,spans},rate,offset=0){
  const fade=Math.round(levels.fade*rate/1000);
  const a=spans.map(s=>({start:Math.round(s.start*rate),end:Math.round(s.end*rate),v:s.amount}));
  for(let i=0;i<a.length;i++){
    const p=a[i-1],s=a[i],q=a[i+1],half=Math.floor((s.end-s.start)/2);
    const before=p?.end===s.start,after=q?.start===s.end;
    s.inTime=before?Math.min(fade/2,half,(p.end-p.start)/2):Math.min(fade,half);
    s.outTime=after?Math.min(fade/2,half,(q.end-q.start)/2):Math.min(fade,half);
    s.from=before?p.v:0;s.to=after?q.v:0;
    s.linkIn=before;s.linkOut=after;
  }
  const smooth=x=>x*x*(3-2*x);
  let j=0;
  return i=>{
    const t=i+offset;
    while(j<a.length&&t>=a[j].end)j++;
    const s=a[j];
    if(!s||t<s.start)return 0;
    if(t-s.start<s.inTime){
      const x=(t-s.start)/s.inTime;
      return s.from+(s.v-s.from)*smooth(s.linkIn?(1+x)/2:x);
    }
    if(s.end-t<s.outTime){
      const x=(s.end-t)/s.outTime;
      return s.to+(s.v-s.to)*smooth(s.linkOut?(1+x)/2:x);
    }
    return s.v;
  };
}
