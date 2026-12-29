import {sessionReader} from '../session/timeline.mjs';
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
// Update a shared stereo biquad without resetting the channel histories.
function automatedBell(rate){
  let hz,db,b0,b1,b2,a2;
  function channel(){
    let x1=0,x2=0,y1=0,y2=0;
    return x=>{
      const y=b0*x+b1*(x1-y1)+b2*x2-a2*y2;
      x2=x1;x1=x;y2=y1;y1=y;return y;
    };
  }
  return {left:channel(),right:channel(),set(f,g){
    if(hz===f&&db===g)return;
    if(f>=rate/2&&g!==0)throw Error('EQ frequency exceeds the mix Nyquist frequency.');
    hz=f;db=g;
    const w=2*Math.PI*Math.min(f,rate*.499999)/rate,A=10**(g/40),alpha=Math.sin(w)/2;
    const a0=1+alpha/A;
    b0=(1+alpha*A)/a0;b1=-2*Math.cos(w)/a0;b2=(1-alpha*A)/a0;a2=(1-alpha/A)/a0;
  }};
}
export async function processCue(buffer,p,cancelled=()=>false,offset=0){
  const {sampleRate:rate,length:n}=buffer;
  const curves=p.session?sessionReader(p.session):p.precision?reader(p.precision,rate,offset):null;
  const wet=p.automation?envelope(p.automation,rate,offset):null;
  const process=stereoProcessor(rate,p);
  const L=buffer.getChannelData(0),R=buffer.getChannelData(1);
  const a=weighting(rate),b=weighting(rate);
  let peak=0,energy=0,deadline=performance.now()+12;
  for(let i=0;i<n;i++){
    if((i&8191)===0){
      if(performance.now()>deadline){
        await new Promise(resolve=>setTimeout(resolve,0));
        deadline=performance.now()+12;
      }
      if(cancelled())return null;
    }
    const weights=curves?.(i);
    const [outL,outR]=process(L[i],R[i],weights);
    if(weights&&!weights[0]&&!weights[1]&&!weights[2]){
      peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
      energy+=a(L[i])+b(R[i]);continue;
    }
    const amount=wet?wet(i):1;
    L[i]=amount===1?outL:L[i]+amount*(outL-L[i]);
    R[i]=amount===1?outR:R[i]+amount*(outR-R[i]);
    peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
    energy+=a(L[i])+b(R[i]);
  }
  if(!Number.isFinite(energy))throw Error('Invalid processed signal');
  return {peak,level:Math.max(-120,10*Math.log10(energy/n)-.691)};
}

export function stereoProcessor(rate,p,live=false){
  const eq=live||p.session||p.precision?.clips.some(c=>c.direct?.gain||c.direct?.hz)?automatedBell(rate):null;
  const l=eq?.left??bell(rate,p.hz,p.gain),r=eq?.right??bell(rate,p.hz,p.gain);
  const attack=Math.exp(-1/(.01*rate)),release=Math.exp(-1/(.12*rate));
  const threshold=10**(p.threshold/20),slope=1/p.ratio-1;
  let gain=1;
  const out=[0,0];
  return (L,R,weights)=>{
    const d=weights?.direct;
    eq?.set(d?.hz??p.hz,d?.gain??p.gain);
    let x=l(L),y=r(R);
    if(weights){
      x=L+weights[0]*(x-L);y=R+weights[0]*(y-R);
    }
    const amp=Math.max(Math.abs(x),Math.abs(y));
    const th=d?.threshold===undefined?threshold:10**(d.threshold/20);
    const target=amp>th?(amp/th)**(d?.ratio?1/d.ratio-1:slope):1;
    gain=target+(gain-target)*(target<gain?attack:release);
    const width=weights?100+((d?.spread??p.width)-100)*weights[2]:p.width;
    const reduction=weights?1+(gain-1)*weights[1]:gain;
    const mid=(x+y)*.5,side=(x-y)*width/200;
    const outL=(mid+side)*reduction,outR=(mid-side)*reduction;
    out[0]=outL;out[1]=outR;return out;
  };
}
