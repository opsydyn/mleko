import {reader} from '../precision/curves.mjs';
import {envelope} from '../adaptive/envelope.mjs';
import {weighting} from '../reference/compare.mjs';

// Constant-Q peaking EQ, linked peak compression and mid/side width.
// Process a private copy of the cue, keeping original PCM available for bypass.
function bell(rate,hz,gain){
  if(!gain)return x=>x;
  if(hz>=rate/2)throw Error('EQ exceeds mix Nyquist frequency. Choose another proposal.');
  const w=2*Math.PI*hz/rate,A=10**(gain/40),alpha=Math.sin(w)/2;
  const a0=1+alpha/A,b0=(1+alpha*A)/a0,b1=-2*Math.cos(w)/a0,b2=(1-alpha*A)/a0,a2=(1-alpha/A)/a0;
  let z1=0,z2=0;
  return x=>{
    const y=b0*x+z1;
    z1=b1*(x-y)+z2;z2=b2*x-a2*y;
    return y;
  };
}
export async function processCue(buffer,p,cancelled=()=>false,offset=0){
  const {sampleRate:rate,length:n}=buffer;
  const curves=p.precision?reader(p.precision,rate,offset):null;
  const wet=p.automation?envelope(p.automation,rate,offset):null;
  const l=bell(rate,p.hz,p.gain),r=bell(rate,p.hz,p.gain);
  const L=buffer.getChannelData(0),R=buffer.getChannelData(1);
  const a=weighting(rate),b=weighting(rate);
  const attack=Math.exp(-1/(.01*rate)),release=Math.exp(-1/(.12*rate));
  const threshold=10**(p.threshold/20),slope=1/p.ratio-1;
  let gain=1,peak=0,energy=0,deadline=performance.now()+12;
  for(let i=0;i<n;i++){
    if((i&8191)===0){
      if(performance.now()>deadline){
        await new Promise(resolve=>setTimeout(resolve,0));
        deadline=performance.now()+12;
      }
      if(cancelled())return null;
    }
    const weights=curves?.(i);
    let x=l(L[i]),y=r(R[i]);
    if(weights){
      x=L[i]+weights[0]*(x-L[i]);y=R[i]+weights[0]*(y-R[i]);
    }
    const amp=Math.max(Math.abs(x),Math.abs(y));
    const target=amp>threshold?(amp/threshold)**slope:1;
    gain=target+(gain-target)*(target<gain?attack:release);
    const width=weights?100+(p.width-100)*weights[2]:p.width;
    const reduction=weights?1+(gain-1)*weights[1]:gain;
    if(weights&&!weights[0]&&!weights[1]&&!weights[2]){
      peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
      energy+=a(L[i])+b(R[i]);continue;
    }
    const mid=(x+y)*.5,side=(x-y)*width/200;
    const amount=wet?wet(i):1;
    const outL=(mid+side)*reduction,outR=(mid-side)*reduction;
    L[i]=amount===1?outL:L[i]+amount*(outL-L[i]);
    R[i]=amount===1?outR:R[i]+amount*(outR-R[i]);
    peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
    energy+=a(L[i])+b(R[i]);
  }
  if(!Number.isFinite(energy))throw Error('Invalid processed signal');
  return {peak,level:Math.max(-120,10*Math.log10(energy/n)-.691)};
}
