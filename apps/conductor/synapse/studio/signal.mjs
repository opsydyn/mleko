// Peak envelopes preserve isolated transients, including the last partial bin.
export function peaks(song,bins){
  const {left,right}=song,values=new Float32Array(bins);
  for(let i=0;i<bins;i++){
    const start=Math.floor(i*left.length/bins),end=Math.floor((i+1)*left.length/bins);
    let peak=0;
    for(let j=start;j<end;j++)peak=Math.max(peak,Math.abs(left[j]),Math.abs(right[j]));
    values[i]=peak;
  }
  return values;
}

// Stereo power average over Hann windows. Keep channels separate so
// anti-phase content survives the spectral comparison.
export function spectrum(buffer){
  const n=4096,power=new Float64Array(n/2),x=new Float64Array(n),y=new Float64Array(n);
  const windows=Math.min(12,Math.max(1,Math.floor(buffer.length/n)));
  for(let c=0;c<2;c++)for(let w=0;w<windows;w++){
    const pcm=buffer.getChannelData(c),at=Math.max(0,Math.floor((pcm.length-n)*w/Math.max(1,windows-1)));
    y.fill(0);
    for(let i=0;i<n;i++)x[i]=(pcm[at+i]??0)*(.5-.5*Math.cos(2*Math.PI*i/n));
    for(let i=1,j=0;i<n;i++){
      let bit=n>>1;
      while(j&bit){j^=bit;bit>>=1}
      j^=bit;
      if(i<j){const v=x[i];x[i]=x[j];x[j]=v}
    }
    for(let size=2;size<=n;size*=2){
      const half=size/2;
      for(let i=0;i<half;i++){
        const a=-2*Math.PI*i/size,cos=Math.cos(a),sin=Math.sin(a);
        for(let j=i;j<n;j+=size){
          const k=j+half,u=x[k]*cos-y[k]*sin,v=x[k]*sin+y[k]*cos;
          x[k]=x[j]-u;y[k]=y[j]-v;x[j]+=u;y[j]+=v;
        }
      }
    }
    for(let i=0;i<power.length;i++)power[i]+=x[i]*x[i]+y[i]*y[i];
  }
  return {step:buffer.sampleRate/n,db:power.map(p=>10*Math.log10(Math.max(1e-12,p*8/(windows*n*n))))};
}
