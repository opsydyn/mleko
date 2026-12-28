import {createCarbonMeter} from '../../src/carbon-meter.mjs';
import {createCarbonRecorder} from '../../src/carbon-recorder.mjs';
import {processCue} from '../correction/dsp.mjs';

function check(cancelled){
  if(cancelled())throw new DOMException('Render cancelled','AbortError');
}
async function chunks(n,work,cancelled){
  let deadline=performance.now()+12;
  for(let i=0;i<n;i+=32768){
    check(cancelled);
    work(i,Math.min(32768,n-i));
    if(performance.now()>=deadline){
      await new Promise(resolve=>setTimeout(resolve,0));
      deadline=performance.now()+12;
    }
  }
  check(cancelled);
}

// Carbon reports every 50 ms. Take complete 400 ms windows every 100 ms,
// gate at -70 LUFS and again 10 LU below the absolute-gated mean.
export async function measure({left,right,rate},cancelled=()=>false){
  if(!left.length||left.length!==right.length||!Number.isInteger(rate)||rate<8000)throw Error('Invalid stereo programme');
  const blocks=[];
  let tick=0,peak=-120;
  const kernel=createCarbonMeter({sampleRate:rate},null,r=>{
    tick++;
    peak=Math.max(peak,...r.hold);
    if(tick>=8&&tick%2===0&&Math.round(tick*rate/20)<=left.length&&r.momentary>=-70)
      blocks.push(10**(r.momentary/10));
  });
  await chunks(left.length,(i,n)=>{
    for(let j=i;j<i+n;j++)if(!Number.isFinite(left[j])||!Number.isFinite(right[j]))throw Error('Invalid audio sample');
    kernel.process(left,right,i,n);
  },cancelled);
  // Flush the interpolator and publish the final partial bin without
  // including padded windows in integrated loudness.
  const pad=new Float32Array(Math.ceil(rate/20)+13);
  kernel.process(pad,pad,0,pad.length);
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const gate=mean(blocks)/10;
  return {lufs:blocks.length?10*Math.log10(mean(blocks.filter(v=>v>=gate))):null,peak};
}

export async function renderMaster(songs,chain,policy,cancelled=()=>false,progress=()=>{}){
  if(!chain.length||chain.length>policy.stages||!(policy.headroom>=1&&policy.headroom<=6))throw Error('Check mastering limits');
  const [mix,ref]=songs;
  progress('Measuring mix');
  const original=await measure(mix,cancelled);
  progress('Measuring reference');
  const reference=await measure(ref,cancelled);
  const {rate}=mix,left=mix.left.slice(),right=mix.right.slice(),length=left.length;
  const buffer={length,sampleRate:rate,getChannelData:c=>c?right:left};
  for(const [i,p] of chain.entries()){
    progress('Processing stage '+(i+1)+' / '+chain.length);
    await processCue(buffer,p,cancelled);
    check(cancelled);
  }
  const song={rate,left,right};
  progress('Checking intersample peaks');
  const raw=await measure(song,cancelled);
  // Small margin for 24-bit rounding. No upward normalization or clipping.
  const trim=Math.min(0,-policy.headroom-raw.peak-.001);
  const factor=10**(trim/20)*8388608;
  await chunks(length,(i,n)=>{
    for(let j=i;j<i+n;j++){
      left[j]=Math.round(left[j]*factor)/8388608;
      right[j]=Math.round(right[j]*factor)/8388608;
    }
  },cancelled);
  progress('Verifying 24-bit master');
  const master=await measure(song,cancelled);
  if(master.peak> -policy.headroom)throw Error('True peak exceeds the score ceiling');
  return {song,master,original,reference,trim};
}

export async function encodeWav({rate,left,right},cancelled=()=>false){
  const {wavHeader,writePCM}=createCarbonRecorder({sampleRate:rate},null,undefined,{codecOnly:true});
  const parts=[wavHeader(left.length)];
  await chunks(left.length,(i,n)=>{
    const bytes=new Uint8Array(6*n);
    writePCM(bytes,0,left,right,i,n);
    parts.push(new Blob([bytes]));
  },cancelled);
  return new Blob(parts,{type:'audio/wav'});
}
