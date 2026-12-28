export const recipe='taffeta audio';
export const validSource=({rate,frames,channels},limits)=>
  Number.isInteger(rate)&&rate>=3000&&rate<=384000&&Number.isInteger(channels)&&channels>=1&&channels<=32&&
  Number.isInteger(frames)&&frames>0&&frames<=Math.min(rate*limits.seconds,86400000);
const range=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const vector=(x,n,test)=>Array.isArray(x)&&x.length===n&&x.every(test);
export function validate(s,limits){
  if(!s||!validSource(s,limits)||typeof s.hash!=='string'||!/^[a-f0-9]{64}$/.test(s.hash)||
    !range(s.peak,0,1e6)||!range(s.rms,0,s.peak+1e-8)||
    !(s.corr===null||range(s.corr,-1,1))||!(s.side===null||range(s.side,0,1))||
    !vector(s.bands,3,x=>range(x,0,1))||!vector(s.envelope,96,x=>range(x,0,s.peak+1e-8))||
    !Number.isInteger(s.count)||!range(s.count,0,s.frames)||
    !vector(s.hits,Math.min(9,s.count),x=>Number.isInteger(x)&&range(x,0,s.frames-1)))
    throw Error('Invalid Taffeta measurements');
  const {hash,rate,frames,channels,peak,rms,corr,side,bands,envelope,count,hits}=s;
  return {hash,rate,frames,channels,peak,rms,corr,side,bands,envelope,count,hits};
}
const db=x=>x===0?'−∞':(20*Math.log10(x)).toFixed(2);
export function metrics(s){
  return [
    ['Correlation',s.corr===null?'N/A':s.corr.toFixed(3)],
    ['Mono change',s.side===null?'N/A':db(Math.sqrt(1-s.side))+' dB'],
    ['Sample peak',db(s.peak)+' dBFS'],['RMS',db(s.rms)+' dBFS'],
    ['Crest',s.rms?db(s.peak/s.rms)+' dB':'N/A'],
    ['Side power',s.side===null?'N/A':(s.side*100).toFixed(1)+'%']
  ];
}
export const positions=s=>s.hits.map(x=>(x/s.rate).toFixed(3)+'s').join(' · ');
export function report(s){
  return ['Taffeta v1 · '+s.frames+' frames · '+s.rate+' Hz · '+s.channels+' ch',
    ...metrics(s).map(row=>row.join('  ')),
    'Low / mid / high  '+s.bands.map(v=>(v*100).toFixed(1)+'%').join(' / '),
    s.count+' transient candidates · '+positions(s),'File SHA-256 '+s.hash].join('\n');
}
