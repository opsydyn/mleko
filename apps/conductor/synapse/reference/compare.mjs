import {inferContexts} from '../context/infer.mjs';
import {analyseGrid,align} from '../alignment/phrases.mjs';
import {decodeAudio} from '../../weave/src/decode.mjs';
import {createAnalysis} from '../../weave/src/analysis.mjs';
import {createFeatures} from '../../weave/src/features.mjs';
import {createDiscovery} from '../../weave/src/discovery.mjs';
import {validSource} from '../instruments/summary.mjs';

// Carbon's two K-weighting stages, continuous across the comparison windows.
// Values here are ungated window averages, not integrated programme LUFS.
export function weighting(rate){
    const shelf=Math.tan(Math.PI*1681.974450955533/rate),q=.7071752369554196;
    const a=1+shelf/q+shelf*shelf,vh=10**(3.999843853973347/20),vb=vh**.4996667741545416;
    const b0=(vh+vb*shelf/q+shelf*shelf)/a,b1=2*(shelf*shelf-vh)/a,b2=(vh-vb*shelf/q+shelf*shelf)/a;
    const a1=2*(shelf*shelf-1)/a,a2=(1-shelf/q+shelf*shelf)/a;
    const hp=Math.tan(Math.PI*38.13547087602444/rate),d=hp/.5003270373238773,den=1+d+hp*hp;
    const h1=2*(hp*hp-1)/den,h2=(1-d+hp*hp)/den;
  let s0=0,s1=0,t0=0,t1=0;
  return x=>{
    const y=b0*x+s0;
    s0=b1*x-a1*y+s1;s1=b2*x-a2*y;
    const k=y+t0;
    t0=-2*y-h1*k+t1;t1=y-h2*k;
    return k*k;
  };
}
const db=p=>10*Math.log10(Math.max(1e-12,p));
export const clock=t=>{
  const ms=Math.round(t*1000);
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+((ms%60000)/1000).toFixed(3).padStart(6,'0');
};
async function prepare(song,w,progress,infer){
  const {rate,frames,left,right}=song;
  const analysis=createAnalysis(w);
  const features=await createFeatures(w).scan(song,x=>progress(x*.45));
  // Leave the optional Prism classifier unavailable for reference audio,
  // manual genres and private listening. Discovery still finds all beats.
  const discovery=infer?w:{memory:w.memory,blood_alloc:w.blood_alloc,mleko_moments:w.mleko_moments};
  const {events,styles}=await createDiscovery(discovery,{scan:async()=>features}).scan(song,x=>progress(.45+x*.35));
  const hits=events.filter(e=>e.kind==='transient').sort((a,b)=>a.event-b.event);
  return {features,events,hits,analysis,styles};
}
async function profile(song,prepared,windows,progress){
  const {rate,frames,left,right}=song;
  const {features,hits,analysis}=prepared;
  const l=weighting(rate),r=weighting(rate);
  let at=0,cursor=0,deadline=performance.now()+30;
  const rows=[];
  for(let k=0;k<windows.length;k++){
    const end=Math.min(frames,Math.round(windows[k]*rate));
    const n=end-at;
    const m=analysis.measure(left,right,at,n);
    let energy=0;
    for(let i=at;i<end;i++)energy+=l(left[i])+r(right[i]);
    const power=m.power[2]+m.power[3],peak=Math.max(m.peaks[0],m.peaks[1]);
    const band=['bass','mid','treble'].map(key=>{
      let sum=0;
      for(let i=Math.floor(at/features.hop);i*features.hop<end;i++)
        sum+=features[key][i]*(Math.min(end,(i+1)*features.hop)-Math.max(at,i*features.hop));
      return sum;
    });
    const shape=Array.from({length:16},(_,j)=>{
      const first=Math.floor((at+n*j/16)/features.hop);
      const limit=Math.min(features.count,Math.ceil((at+n*(j+1)/16)/features.hop));
      let sum=0;
      for(let h=first;h<limit;h++)sum+=features.level[h];
      return Math.min(1,Math.sqrt(sum/Math.max(1,limit-first))/(peak||1));
    });
    const slope=db(shape.slice(-4).reduce((v,x)=>v+x*x,0))-db(shape.slice(0,4).reduce((v,x)=>v+x*x,0));
    const total=band.reduce((a,b)=>a+b);
    const start=cursor;
    while(cursor<hits.length&&hits[cursor].event<end)cursor++;
    rows.push({shape,slope,at:at/rate,duration:n/rate,peak,level:Math.max(-120,db(energy/n)-.691),
      crest:power?db(peak*peak/power):null,side:power?100*m.ratio:null,
      fold:power?Math.max(-120,m.fold):null,bands:band.map(x=>total?100*x/total:null),
      attacks:(cursor-start)*rate/n});
    at=end;
    if(performance.now()>deadline){
      progress(.8+.2*k/windows.length);
      await new Promise(resolve=>setTimeout(resolve,0));deadline=performance.now()+30;
    }
  }
  return rows;
}
const categories=[
  ['Loudness','LU',s=>s.level],
  ['Crest','dB',s=>s.crest],
  ['Stereo','% side',s=>s.side],
  ['Spectrum','%',s=>s.bands],
  ['Activity','attacks/s',s=>s.attacks]
];
export function findings(a,b){
  const rows=[];
  for(const [index,[name,unit,read]] of categories.entries()){
    let best;
    for(let i=0;i<a.length;i++){
      const mix=a[i],ref=b[i];
      const x=[read(mix)].flat(),y=[read(ref)].flat();
      for(let j=0;j<x.length;j++){
        if(x[j]===null||y[j]===null)continue;
        const delta=x[j]-y[j];
        if(!best||Math.abs(delta)>Math.abs(best.delta))
          best={name:name==='Spectrum'?['Low band','Mid band','High band'][j]:name,
            unit,mix,ref,x:x[j],y:y[j],delta,slot:index+1};
      }
    }
    if(best)rows.push(best);
  }
  // Locate a change of energy between adjacent windows. Include both
  // windows in the cue so the listener hears the lead-in and the change.
  let transition;
  for(let i=1;i<a.length;i++){
    // A reordered or omitted phrase is not a transition in the original audio.
    if([a,b].some(track=>Math.abs(track[i-1].at+track[i-1].duration-track[i].at)>1e-5))continue;
    const x=a[i].level-a[i-1].level,y=b[i].level-b[i-1].level;
    if(transition&&Math.abs(transition.delta)>=Math.abs(x-y))continue;
    const span=track=>{
      const prev=track[i-1],next=track[i];
      const duration=prev.duration+next.duration;
      const power=(10**(prev.level/10)*prev.duration+10**(next.level/10)*next.duration)/duration;
      const ticks=prev.ticks&&next.ticks?[...prev.ticks,...next.ticks.slice(1).map(t=>prev.duration+t)]:null;
      return {at:prev.at,duration,ticks,level:db(power),peak:Math.max(prev.peak,next.peak),boundary:next.at};
    };
    transition={slot:6,name:'Energy shift',unit:'LU',mix:span(a),ref:span(b),x,y,delta:x-y};
  }
  if(transition)rows.push(transition);
  return rows;
}
export async function compare(files,binary,policy,progress=()=>{}){
  const solo=!!policy.spectrum&&files.length===1;
  if((files.length!==2&&!solo)||!policy.reference.permit||!policy.instruments.taffeta||
    (policy.spectrum&&!policy.reasoning.experiments))throw Error('Check the score and input files.');
  const songs=[];
  for(const file of files){
    if(file.size>policy.instruments.megabytes*1e6)throw Error('File exceeds the score limit.');
    const song=await decodeAudio(await file.arrayBuffer());
    if(!validSource(song,policy.instruments)||song.rate<8000)throw Error('Check duration and sample rate (8 kHz minimum).');
    songs.push(song);
  }
  const lengths=songs.map(s=>s.frames/s.rate);
  const {relative,window}=policy.reference;
  const span=Math.min(...lengths);
  if(span<.25)throw Error('Audio must be at least 250 ms long.');
  // Avoid a tiny final segment whose attack rate would dominate the comparison.
  const count=Math.max(1,Math.round(span/window));
  const modes=policy.taste?.consent==='explicit'?policy.context:null;
  const prepared=[],grids=[];
  let matcher,spectrum,contexts;
  for(let i=0;i<songs.length;i++){
    const {instance:{exports:w}}=await WebAssembly.instantiate(binary,{});
    w.__wasm_call_ctors?.();
    matcher=w;
    const scan=await prepare(songs[i],w,p=>progress((i+p)/(songs.length+.5)),!policy.spectrum&&i===0&&modes?.genre==='audio');
    prepared.push(scan);
    if(policy.phrases)grids.push(analyseGrid(songs[i],w,scan.features,scan.events,policy.phrases));
    if(i===0&&policy.spectrum){
      // Resolve the complete dry timeline before alignment can substitute
      // reference-relative windows, truncate an outro or skip a bridge.
      const n=Math.max(1,Math.round(lengths[0]/window));
      const windows=grids[0]?.windows??Array.from({length:n},(_,j)=>lengths[0]*(j+1)/n);
      const track=await profile(songs[0],scan,windows,()=>{});
      const {scanSpectrum,resolveSpectrum}=await import('../spectrum/analysis.mjs');
      spectrum=await scanSpectrum(w,songs[0],scan,track,grids[0],modes);
      if(modes)contexts=resolveSpectrum(w,spectrum,policy);
      if(solo){
        progress(1);
        return {solo:true,songs,profiles:[track],rows:[],lengths,spectrum,contexts};
      }
    }
  }
  const profiles=[];
  let alignment=null;
  if(grids.length===2&&grids.every(Boolean)){
    for(let i=0;i<2;i++)profiles.push(i===0&&spectrum?spectrum.track:await profile(songs[i],prepared[i],grids[i].windows,()=>{}));
    if(policy.translation)profiles.forEach((rows,i)=>rows.forEach((row,j)=>row.ticks=grids[i].ticks[j]));
    alignment=align(profiles,grids,matcher,policy.phrases);
  }
  const paired=!!alignment?.pairs.length;
  if(!paired){
    for(let i=0;i<2;i++){
      const end=relative?lengths[i]:span;
      const windows=Array.from({length:count},(_,j)=>end*(j+1)/count);
      profiles[i]=await profile(songs[i],prepared[i],windows,()=>{});
    }
  }
  // Timing fallback profiles do not carry a verified beat map.
  const rows=paired?findings(alignment.pairs.map(p=>p.mix),alignment.pairs.map(p=>p.ref)):findings(...profiles);
  const fallback=policy.phrases&&!paired?(alignment?'No match above threshold':'Weak or short beat grid'):'';
  const mode=paired?alignment.pairs.length+' phrase pairs · '+alignment.bpm.map(v=>v.toFixed(1)).join(' / ')+' BPM · '+alignment.missing.join(' / ')+' unmatched':
    (fallback?fallback+' · fallback ':'')+(relative?'relative':'elapsed')+' · '+count+' windows';
  if(paired)for(const row of rows){
    const p=alignment.pairs.find(p=>p.mix.at===row.mix.at);
    if(p)row.match=p.a+' / '+p.b+' · '+p.score+'%';
  }
  progress(1);
  const key=crypto.randomUUID().slice(0,8);
  rows.forEach(row=>row.id=key+'-F'+row.slot);
  if(policy.automation)for(const row of rows){
    if(policy.precision)row.phrase=profiles[0].findIndex(m=>m.at===row.mix.at)+1;
    const kind=row.match?.split(' ')[0];
    row.role=kind&&Object.hasOwn(policy.automation,kind)&&kind!=='fade'?kind:'cue';
  }
  const report=['Reference v1 · '+mode+' · A mix / B reference · ungated K-weighted loudness, −120 floor',
    'Durations A '+clock(lengths[0])+' / B '+clock(lengths[1])+' · loudness in LUFS · pp = percentage points · energy shift compares adjacent windows',
    ...rows.map(f=>'['+f.id+'] '+f.name+' A '+clock(f.mix.at)+' '+f.x.toFixed(2)+' / B '+clock(f.ref.at)+' '+f.y.toFixed(2)+' '+(f.slot===1?'LUFS':f.unit)+
      ' · A−B '+f.delta.toFixed(2)+(f.phrase?' · phrase '+f.phrase:'')+(f.role?' · section '+f.role:'')+(f.match?' · estimated '+f.match:'')+(f.slot===6?' · change at '+clock(f.mix.boundary)+' / '+clock(f.ref.boundary):'')+(f.slot===3?' · mono change '+f.mix.fold.toFixed(2)+' / '+f.ref.fold.toFixed(2)+' dB':''))].join('\n');
  const pair={songs,profiles,rows,report,lengths,relative,alignment,mode,fallback};
  if(spectrum){
    pair.spectrum=spectrum;
    pair.contexts=contexts;
  }else if(modes?.genre==='audio'||modes?.section==='audio')
    pair.contexts=inferContexts(modes,profiles[0],prepared[0].styles,grids[0],alignment);
  return pair;
}
