// Measure only the two monitor copies. Ratios suppress the common gain and
// the stereo peak uses both channels so a pan alone cannot raise the crest.
const axes=['tone','dynamics','width'];
function aligned(song,rate,frames){
  if(!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isInteger(frames)||frames<=0||
    song?.rate!==rate||song.left?.length!==frames||song.right?.length!==frames)
    throw Error('Taste requires aligned stereo audio on the mix clock.');
}

function profile({left,right,rate},start,frames,taper=false){
  // Complementary first-order low/high filters with a 1 kHz crossover.
  const g=Math.tan(Math.PI*1000/rate),k=g/(1+g);
  const edge=taper?Math.round(.003*rate):0;
  let low=0,high=0,mid=0,side=0,peak=0,total=0;
  let lState=taper?0:left[start],rState=taper?0:right[start];
  for(let i=0;i<frames;i++){
    let l=left[start+i],r=right[start+i];
    // Judgement retains the raw cues. Reproduce the same 3 ms edge tapers
    // heard in Blindfold without modifying the source or copying its PCM.
    if(i<edge||frames-i<=edge){
      const gain=.5-.5*Math.cos(Math.PI*Math.min(i,frames-1-i)/edge);
      l*=gain;r*=gain;
    }
    const vl=(l-lState)*k,vr=(r-rState)*k;
    const ll=lState+vl,lr=rState+vr;
    lState=ll+vl;rState=lr+vr;
    low+=ll*ll+lr*lr;
    high+=(l-ll)*(l-ll)+(r-lr)*(r-lr);
    mid+=(l+r)*(l+r);
    side+=(l-r)*(l-r);
    const energy=l*l+r*r;
    total+=energy;
    peak=Math.max(peak,energy);
  }
  if(!Number.isFinite(total)||total<=frames*2e-8)return null;
  // Keep ratios well-conditioned on clips with negligible high or low end.
  const floor=total*1e-5;
  return {
    tone:10*Math.log10(Math.max(high,floor)/Math.max(low,floor)),
    dynamics:10*Math.log10(peak*frames/total),
    width:Math.atan2(Math.sqrt(side),Math.sqrt(mid))
  };
}

// Dead bands in dB, dB and radians. These are conservative feature cutoffs,
// not audibility claims. A blind identification test is still required.
const direction=(delta,limit)=>Math.abs(delta)<limit?0:Math.sign(delta);
function difference(a,b){
  if(!a||!b)return {tone:0,dynamics:0,width:0};
  return {
    tone:direction(b.tone-a.tone,.25),
    dynamics:direction(b.dynamics-a.dynamics,.2),
    width:direction(b.width-a.width,.012)
  };
}

// Return signed measurements of the final monitor signal for Discern.
// A single processor can change several descriptors at once.
export function deltas(a,b){
  const rate=a?.rate,n=a?.left?.length;
  aligned(a,rate,n);aligned(b,rate,n);
  const x=profile(a,0,n),y=profile(b,0,n);
  return x&&y?axes.map(k=>y[k]-x[k]):null;
}

export function contrast(a,b){
  const rate=a?.rate,n=a?.left?.length;
  aligned(a,rate,n);aligned(b,rate,n);
  return difference(profile(a,0,n),profile(b,0,n));
}

// Advisory order only. The base fit and all source, score and approval
// fields in Judgement stay untouched. No reference data enters the profile.
export function recommend(results,weights,mix,tested){
  if(!results||!weights)return null;
  const active=axes.filter(key=>{
    const w=weights[key];
    if(!Number.isFinite(w)||Math.abs(w)>20)throw Error('Check Taste influence limits.');
    return w!==0;
  });
  if(!active.length)return null;
  const {rate,cues,rows}=results;
  if(!Array.isArray(cues)||!Array.isArray(rows)||rows.length<2||!cues.length)return null;
  const length=mix?.left?.length;
  aligned(mix,rate,length);
  const seen=new Set();
  for(const {index,fit,clips} of rows){
    if(!Number.isInteger(index)||index<0||seen.has(index)||!Number.isFinite(fit)||
       fit<0||fit>100||clips?.length!==cues.length)throw Error('Check the Judgement results.');
    seen.add(index);
  }
  const windows=cues.map(({start,frames},i)=>{
    if(!Number.isInteger(start)||start<0||!Number.isInteger(frames)||frames<=0||
       start+frames>length)throw Error('Invalid Taste passage.');
    return {start,end:start+frames,i};
  }).sort((a,b)=>a.start-b.start||b.end-a.end);

  // Give each audible frame one vote, even if multiple cues overlap it.
  // Skip a window for everyone if any candidate lacks usable signal.
  let through=0,duration=0;
  const totals=rows.map(()=>0);
  for(const {start,end,i} of windows){
    const from=Math.max(start,through),frames=end-from;
    if(frames<=0)continue;
    through=end;
    const dry=profile(mix,from,frames,true);
    if(!dry)continue;
    const candidates=rows.map(({clips})=>{
      aligned(clips[i],rate,end-start);
      return profile(clips[i],from-start,frames,true);
    });
    if(candidates.some(c=>!c))continue;
    duration+=frames;
    for(const [j,clip] of candidates.entries()){
      const change=difference(dry,clip);
      for(const key of active){
        // A dry preference over a boost provides no evidence for a cut.
        if(!tested||tested[key]===change[key])totals[j]+=frames*weights[key]*change[key];
      }
    }
  }
  if(!duration)return null;
  const cap=Math.max(...active.map(key=>Math.abs(weights[key])));
  const ranked=rows.map(({index,fit},i)=>{
    const adjustment=Math.max(-cap,Math.min(cap,totals[i]/(duration*active.length)));
    return {index,fit,adjustment,score:fit+adjustment};
  });
  if(ranked.every(r=>Math.abs(r.adjustment-ranked[0].adjustment)<1e-9))return null;
  ranked.sort((a,b)=>b.score-a.score||b.fit-a.fit||a.index-b.index);
  return {...ranked[0],rows:ranked};
}
