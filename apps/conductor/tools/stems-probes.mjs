// Independent, stationary test sources and isolated noise impulses.
// No recording or music is used for the separation quality checks.
export const roles=['vocals','drums','bass','harmony'];
export const rate=48000;
export const audio=(left,right)=>({
  length:left.length,numberOfChannels:right?2:1,sampleRate:rate,
  getChannelData:i=>i?right:left
});
export function probes({f0=137,low=56,mono=false,seconds=2.4,wobble=.009}={}){
  const length=Math.round(seconds*rate);
  const sources=roles.map(()=>({left:new Float32Array(length),right:new Float32Array(length)}));
  const mix={left:new Float32Array(length),right:new Float32Array(length)};
  const omega=2*Math.PI;
  const harmonics=[];
  for(let j=1;j*f0<5100;j++){
    const band=(centre,width)=>Math.exp(-.5*((j*f0-centre)/width)**2);
    harmonics.push(.032*(.12+band(580,120)+.95*band(1480,185)+.65*band(2780,245))+.04/j);
  }
  let seed=1327;
  function noise(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/2147483648-1;
  }
  let angle=0;
  const hits=[.26,.79,1.07,1.88,2.23];
  for(let i=0;i<length;i++){
    const t=i/rate,u=t*omega;
    angle+=omega*f0/rate*(1+wobble*Math.sin(5.4*u));
    let voice=0;
    for(let j=0;j<harmonics.length;j++)voice+=harmonics[j]*Math.cos(angle*(j+1)+j*j*.847);
    const bass=.175*Math.sin(low*u);
    const a=.092*Math.cos(431*u),b=.073*Math.sin(811*u),c=.088*Math.cos(1921*u);
    const burst=hits.reduce((s,time,j)=>{
      const d=t-time;
      if(d<0||d>.12)return s;
      return s+.32*noise()*Math.exp(-d/.014)+(j%2?0:.31*Math.sin(omega*(72*d+.9*(1-Math.exp(-d/.012))))*Math.exp(-d/.031));
    },0);
    for(const lane of ['left','right']){
      sources[0][lane][i]=voice;
      sources[1][lane][i]=burst;
      sources[2][lane][i]=bass;
      sources[3][lane][i]=mono?a+b+c:lane==='left'?a+.18*b+c:.14*a+b-.16*c;
      mix[lane][i]=sources.reduce((v,e)=>v+e[lane][i],0);
    }
  }
  return {sources,buffer:audio(mix.left,mono?undefined:mix.right)};
}
export function quality({buffer,sources},parts){
  const levels=[0,0,0,0],errors=[0,0,0,0],input=[0,0,0,0],energy=[0,0,0,0];
  let peakError=0,total=0;
  for(const [channel,key] of ['left','right'].entries()){
    if(channel>=buffer.numberOfChannels)break;
    const x=buffer.getChannelData(channel);
    for(let i=0;i<x.length;i++){
      let sum=0;
      for(let j=0;j<4;j++){
        const y=parts[j][key][i],s=sources[j][key][i];
        levels[j]+=s*s;
        errors[j]+=(y-s)**2;
        input[j]+=(x[i]-s)**2;
        energy[j]+=y*y;
        sum+=y;
      }
      total+=x[i]*x[i];
      peakError=Math.max(peakError,Math.abs(x[i]-sum));
    }
  }
  const db=x=>10*Math.log10(Math.max(x,1e-16));
  return {peakError,roles:roles.map((name,j)=>({name,
    inputDb:db(levels[j]/input[j]),outputDb:db(levels[j]/errors[j]),
    improvementDb:db(input[j]/errors[j]),relativeEnergy:energy[j]/levels[j]}))};
}
