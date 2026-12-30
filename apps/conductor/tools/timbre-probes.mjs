// Stationary DSP probes. No recorded speech, tracks or metadata.
export const rate=48000,hop=960;
export const targets=[640,1580,3100];
const widths=[105,165,240];
export const buffer=(x,y=x)=>({
  sampleRate:rate,numberOfChannels:2,length:x.length,getChannelData:i=>i?y:x
});

export function vowel(f0,seconds=3){
  const x=new Float32Array(seconds*rate);
  // Source/filter test. Known Gaussian envelope peaks, harmonic carriers
  // at a different spacing and phase, and a quiet broadband harmonic floor.
  for(let k=1;k*f0<5200;k++){
    const gain=.032*targets.reduce((s,f,j)=>s+Math.exp(-.5*((k*f0-f)/widths[j])**2),.042);
    const omega=2*Math.PI*k*f0/rate;
    for(let i=0;i<x.length;i++)x[i]+=gain*Math.cos(omega*i+k*k*1.113);
  }
  return x;
}

// Project onto the *requested output* frequency, excluding warmup.
// Sensitivity to phase drift prevents broadband gain from passing as
// recovery of a sustained sinusoid.
export function amplitude(x,hz,start=8*hop){
  const omega=2*Math.PI*hz/rate;
  let a=0,b=0;
  for(let i=start;i<x.length;i++){
    a+=x[i]*Math.cos(omega*i);
    b+=x[i]*Math.sin(omega*i);
  }
  return 2*Math.hypot(a,b)/(x.length-start);
}

// Average power over 80 ms windows so phase slips between WSOLA
// grains do not bias a resonance estimate over the full excerpt.
const hann=Float64Array.from({length:4*hop},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(4*hop)));
function binPower(x,hz){
  const omega=2*Math.PI*hz/rate;
  let power=0;
  for(let i=8*hop;i+hann.length<=x.length;i+=hann.length){
    let a=0,b=0;
    for(let j=0;j<hann.length;j++){
      const v=x[i+j]*hann[j];
      a+=v*Math.cos(omega*j);
      b+=v*Math.sin(omega*j);
    }
    power+=a*a+b*b;
  }
  return power;
}

export function centroids(x,fundamental){
  const bands=[350,1050,2180,4450];
  const mass=[0,0,0],moment=[0,0,0];
  for(let k=1;k*fundamental<bands.at(-1);k++){
    const f=k*fundamental;
    if(f<bands[0])continue;
    const j=bands.findIndex(b=>b>f)-1;
    const power=binPower(x,f);
    moment[j]+=power*f;
    mass[j]+=power;
  }
  return moment.map((v,j)=>v/mass[j]);
}

export const error=centres=>centres.reduce((s,c,j)=>s+Math.abs(c-targets[j]),0)/targets.length;
