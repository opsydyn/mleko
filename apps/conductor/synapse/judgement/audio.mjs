import {createAnalysis} from '../../weave/src/analysis.mjs';
import {createFeatures} from '../../weave/src/features.mjs';
import {measure,measureWithClips,renderStages} from '../mastering/render.mjs';

// A hard cutoff makes large but unequal gaps indistinguishable. Preserve
// their ordering and let smaller discrepancies count more near the target.
const distance=x=>-Math.expm1(-x);
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));

function fixedWindows(pair){
  const matches=pair.alignment?.pairs;
  if(matches?.length)return matches;
  // Compare already built its fixed timing fallback. Do not invent a match
  // between arbitrary rows if a beat alignment failed without that fallback.
  const [mix,ref]=pair.profiles??[];
  if((pair.alignment&&!pair.fallback)||!mix?.length||mix.length!==ref?.length)
    throw Error('No matched reference windows. Compare the tracks again.');
  return mix.map((row,i)=>({mix:row,ref:ref[i]}));
}

// Recompute from samples even for the dry comparison. The proposed audio
// must use exactly the same boundaries, filters and reference pairing.
async function profile(song,windows,analysis,features,check){
  const {rate,left,right}=song;
  const {hop,bass,mid,treble}=await features.scan({...song,frames:left.length},check);
  let deadline=performance.now()+16;
  const rows=[];
  for(const {at,duration} of windows){
    const start=Math.round(at*rate),end=Math.round((at+duration)*rate);
    if(!(start>=0&&start<end&&end<=left.length))throw Error('Comparison window outside track.');
    const bands=[bass,mid,treble].map(energy=>{
      let sum=0;
      for(let i=Math.floor(start/hop);i*hop<end;i++)
        sum+=energy[i]*(Math.min(end,(i+1)*hop)-Math.max(start,i*hop));
      return sum;
    });
    let l=0,r=0,cross=0,side=0,peak=0;
    // Bound synchronous analysis even when one timing window spans minutes.
    for(let i=start;i<end;i+=262144){
      check();
      const n=Math.min(end-i,262144);
      const m=analysis.measure(left,right,i,n);
      l+=m.power[0]*n;r+=m.power[1]*n;side+=m.power[3]*n;cross+=m.cross*n;
      peak=Math.max(peak,m.peaks[0],m.peaks[1]);
      if(performance.now()>=deadline){
        await pause();check();deadline=performance.now()+16;
      }
    }
    const power=(l+r)/2,total=bands[0]+bands[1]+bands[2];
    rows.push(power&&total?{
      duration:(end-start)/rate,level:power/(end-start),
      bands:bands.map(v=>100*v/total),crest:10*Math.log10(peak*peak*(end-start)/power),
      side:100*side/power,corr:l&&r?Math.min(1,Math.max(-1,cross/Math.sqrt(l*r))):null
    }:null);
  }
  return rows;
}

// Look for a new isolated step around each splice or control update. Ignore
// a natural transient already present in the mix, steady high slopes and
// sub-LSB differences introduced by quantization. This is a risk indicator.
function excess(wet,dry,i,scale){
  const step=Math.abs(wet[i]-wet[i-1]),prior=Math.abs(dry[i]-dry[i-1])*scale;
  if(step<=prior+1/8388608)return 0;
  const lo=Math.max(1,i-8),hi=Math.min(wet.length-1,i+8);
  let sum=0;
  for(let j=lo;j<=hi;j++)if(j!==i)sum+=(wet[j]-wet[j-1])**2;
  return step-Math.max(prior,3*Math.sqrt(sum/(hi-lo)));
}
async function inspectJoins(song,mix,trim,seams,session,check){
  let transitions=0,worstFrame=null,deadline=performance.now()+16;
  const scale=10**(trim/20),n=song.left.length;
  for(const points of [seams,session.sections,session.take.events]){
    let last=-1;
    for(let k=0;k<points.length;k++){
      if(k%4096===0){
        if(performance.now()>=deadline){await pause();deadline=performance.now()+16}
        check();
      }
      const p=points[k],frame=typeof p==='number'?p:p.frame??p.at;
      if(!Number.isInteger(frame)||frame<0||frame>n)throw Error('Invalid transition position.');
      if(!frame||frame===n||frame===last)continue;
      last=frame;
      for(let i=Math.max(1,frame-2);i<=Math.min(n-1,frame+2);i++){
        const v=Math.max(excess(song.left,mix.left,i,scale),excess(song.right,mix.right,i,scale));
        if(v>transitions){transitions=v;worstFrame=i}
      }
    }
  }
  return {transitions,worstFrame};
}

function evidence(rows,targets,master,reference,raw=master,trim=0,joins={transitions:0,worstFrame:null}){
  if(master.lufs===null)throw Error('Cannot judge a silent or ungated render.');
  let spectrum=0,dynamics=0,stereo=0,coherence=0,time=0,stereoTime=0;
  for(const {index,ref} of targets){
    const row=rows[index];
    if(!row)throw Error('A scored passage became silent.');
    const t=row.duration;
    time+=t;
    spectrum+=t*row.bands.reduce((s,b,k)=>s+Math.abs(b-ref.bands[k]),0)/2;
    dynamics+=t*Math.abs(row.crest-ref.crest);
    stereo+=t*Math.abs(row.side-ref.side);
    if(ref.corr!==null&&row.corr!==null){
      coherence+=t*Math.abs(row.corr-ref.corr);
      stereoTime+=t;
    }
  }
  spectrum/=time;dynamics/=time;stereo/=time;
  coherence=stereoTime?coherence/stereoTime:null;
  const loudness=Math.abs(master.lufs-reference.lufs);
  const width=distance(stereo/20);
  const losses={spectrum:distance(spectrum/20),dynamics:distance(dynamics/6),
    stereo:coherence===null?width:(width+distance(coherence/.5))/2,
    loudness:distance(loudness/6),transitions:Math.min(1,joins.transitions/.1)};
  return {spectrum,dynamics,stereo,coherence,loudness,...joins,losses,
    lufs:master.lufs,peak:master.peak,rawPeak:raw.peak,clips:raw.clips,trim};
}

export async function prepareAudio(pair,wasm,headroom,seams=[],cancelled=()=>false,progress=()=>{}){
  const check=()=>{if(cancelled())throw new DOMException('Judgement cancelled','AbortError')};
  check();
  if(!Number.isInteger(headroom)||headroom<1||headroom>6)throw Error('Check mastering headroom.');
  const [mix,ref]=pair.songs,windows=fixedWindows(pair);
  const positions=windows.map(p=>p.mix);
  if(!wasm.mleko_weave_measure){
    const {instance}=await WebAssembly.instantiate(wasm,{});
    wasm=instance.exports;wasm.__wasm_call_ctors?.();
  }
  const analysis=createAnalysis(wasm),features=createFeatures(wasm);
  const inspect=(song,spans)=>profile(song,spans,analysis,features,check);
  progress('Measuring dry mix and reference');
  const dry=await measureWithClips(mix,cancelled),reference=await measure(ref,cancelled);
  if(dry.lufs===null||reference.lufs===null)
    throw Error('Both tracks need at least 400 ms of measurable audio above the loudness gate.');
  progress('Comparing matched passages');
  const base=await inspect(mix,positions),refs=await inspect(ref,windows.map(p=>p.ref));
  // Freeze eligibility on the unprocessed pair. A candidate cannot improve
  // its score by attenuating a troublesome window below this activity floor.
  const targets=[];
  for(const [index,row] of base.entries())if(row?.level>1e-7&&refs[index]?.level>1e-7)
    targets.push({index,ref:refs[index]});
  if(!targets.length)throw Error('No audible windows in common with the reference.');
  const original=evidence(base,targets,dry,reference);
  let busy=false;
  async function evaluate(stage){
    check();
    if(busy)throw Error('Finish the current render before starting another.');
    const session=stage?.session,take=session?.take;
    if(take?.rate!==mix.rate||take.frames!==mix.left.length)throw Error('Proposal must match the mix clock.');
    busy=true;
    try{
      const {song,master,raw,trim}=await renderStages(mix,[stage],headroom,cancelled,progress);
      progress('Measuring rendered passages and joins');
      const rows=await inspect(song,positions);
      const joins=await inspectJoins(song,mix,trim,seams,session,check);
      check();
      return {song,evidence:evidence(rows,targets,master,reference,raw,trim,joins)};
    }finally{busy=false}
  }
  return {original,reference,evaluate,matched:targets.length,windows:targets.map(t=>windows[t.index]),
    fallback:!pair.alignment?.pairs?.length};
}
