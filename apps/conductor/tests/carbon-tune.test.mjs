import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCarbonStretch} from '../src/carbon-stretch.mjs';

const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const {instance}=await WebAssembly.instantiate(binary);
const wasm=instance.exports;
wasm.__wasm_call_ctors?.();
const refs=[];
function refresh(){
  for(const r of refs)r.view=new r.Type(wasm.memory.buffer,r.ptr,r.size);
}
function reserve(Type,size){
  const ptr=wasm.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
  assert(ptr);
  const r={Type,size,ptr};
  refs.push(r);
  refresh();
  return r;
}
const attach=createCarbonStretch(wasm,reserve,refresh);
const rate=48000;
const audio=(left,right)=>({
  numberOfChannels:right?2:1,sampleRate:rate,length:left.length,
  getChannelData:i=>i?right:left,
});
const hop=960;
const count=128;
const frames=count*hop;
const ramp=(from,to)=>Array.from({length:count},(_,i)=>
  i*hop*(from+(to-from)*i/(2*count))/rate);
const tone=hz=>Float32Array.from({length:frames*2+4800},(_,i)=>
  0.45*Math.sin(2*Math.PI*i*hz/rate));

// Independent pitch meter. Interpolate rising zero crossings and count
// whole periods between the first and last crossing after the attack.
function cents(data,hz,start,end) {
  let first,last,n=0;
  for(let i=start;i<end;i++){
    if(data[i]<=0 && data[i+1]>0){
      const edge=i-data[i]/(data[i+1]-data[i]);
      first??=edge;
      last=edge;
      n++;
    }
  }
  assert(n>4);
  return 1200*Math.log2((n-1)*rate/(last-first)/hz);
}

const fixed=shift=>new Int8Array(count).fill(shift);
const shifted=(hz,st)=>hz*2**(st/12);
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);

test('Carbon renders the requested semitones under both extreme speeds and changing tempos',t=>{
  let worst=0,local=0,samples=0;
  for(const hz of [20,110,440,997,3000]){
    const x=tone(hz),voice=attach(audio(x,x.map(v=>-v)));
    for(const [from,to] of [[.5,.5],[2,2],[.75,1.4],[1.25,.81]]){
      for(const st of [-6,-3,3,6]){
        const target=shifted(hz,st);
        voice.reset();
        const [l,r]=voice.render(ramp(from,to),false,fixed(st));
        assert.equal(l.length,frames);
        assert(l.every((v,i)=>v===-r[i]));
        const level=rms(l);
        assert(level>.3&&level<.33,JSON.stringify({hz,st,from,to,level}));
        const err=Math.abs(cents(l,target,hop*9,l.length-hop));
        worst=Math.max(err,worst);
        for(let j=hop*9;j+hop*20<l.length;j+=hop*10)
          local=Math.max(local,Math.abs(cents(l,target,j,j+hop*20)));
        samples++;
      }
    }
  }
  t.diagnostic(JSON.stringify({samples,averageCentsMax:worst,window400msCentsMax:local}));
  assert(worst<1.2 && local<3);
});

test('Each shifted impulse stays on the source clock through retuning and drift',t=>{
  const x=new Float32Array(frames*2+4800);
  for(let i=6717;i<x.length;i+=18973)x[i]=.75;
  const changes=Array.from({length:count},(_,i)=>[3,-3,6,-6,0][Math.floor(i/18)%5]);
  let worst=0,n=0;
  for(const [from,to] of [[.5,.5],[1.04,1.04],[2,2],[.75,1.4],[1.25,.81]]){
    for(const steps of [fixed(-6),fixed(6),changes]){
      const [l,r]=attach(audio(x)).render(ramp(from,to),false,steps);
      assert.deepEqual(l,r);
      const actual=[],expected=[];
      let last=-1000;
      // Group the band-limited lobes of each isolated unit impulse.
      for(let j=0;j<frames;j++){
        if(l[j]<.035)continue;
        if(j-last>96)actual.push(j);
        else if(l[j]>l[actual.at(-1)])actual[actual.length-1]=j;
        last=j;
      }
      for(let j=6717;j<x.length;j+=18973){
        let lo=0,hi=frames+1;
        for(let k=0;k<38;k++){
          const m=(lo+hi)/2;
          if(m*(from+(to-from)*m/(2*frames))<j)lo=m;
          else hi=m;
        }
        if(lo>=frames)break;
        expected.push(lo);
      }
      assert.equal(actual.length,expected.length);
      actual.forEach((j,i)=>{
        const error=Math.abs(j-expected[i]);
        assert(error<(from===to?2:24),JSON.stringify({from,to,j,error}));
        assert(l[j]>.16);
        worst=Math.max(worst,error);n++;
      });
    }
  }
  t.diagnostic(JSON.stringify({attacks:n,maxAbsMs:worst*1000/rate}));
});

test('A key change crossfades into the new frequency, returns to dry and supports a simultaneous phrase cut',()=>{
  const x=tone(440),voice=attach(audio(x));
  const path=ramp(1,1),changes=Array.from({length:count},(_,i)=>[0,4,-2,0][i>>5]);
  // Skip a half second of source on the second retune.
  for(let j=64;j<count;j++)path[j]+=.5;
  const [l]=voice.render(path,true,changes);
  for(let i=0;i<count;i+=32){
    const target=shifted(440,changes[i]);
    assert(Math.abs(cents(l,target,(i+3)*hop,(i+31)*hop))<2);
  }
  for(const i of [32,64,96]){
    let maxStep=0;
    for(let j=i*hop-1;j<(i+1)*hop;j++)maxStep=Math.max(maxStep,Math.abs(l[j]-l[j-1]));
    assert(maxStep<.05,'Discontinuous change at hop '+i);
  }
  // A memory growth or an interleaved deck cannot replace the previous
  // overlap. Invalid input must also leave that overlap intact.
  voice.reset();
  const head=voice.render(path.slice(0,53),true,changes.slice(0,53))[0];
  for(const bad of [[1,-7],[1,7],[1,.25],[1,null],[1,NaN],[1],null])
    assert.throws(()=>voice.render([0,.02],false,bad),RangeError);
  wasm.memory.grow(1);
  attach(audio(tone(117))).render(path,false,fixed(-5));
  const tail=voice.render(path.slice(53),true,changes.slice(53))[0];
  assert.deepEqual(head,l.slice(0,head.length));
  assert.deepEqual(tail,l.slice(head.length));
  voice.reset();
  assert.deepEqual(voice.render(ramp(1,1),false,fixed(0))[0],x.slice(0,frames));
  voice.reset();
  assert.deepEqual(voice.render(path),attach(audio(x)).render(path,false,fixed(0)));
});

test('The native interpolation filter attenuates an upper-band tone that would alias',()=>{
  const level=hz=>rms(attach(audio(tone(hz))).render(ramp(1,1),false,fixed(6))[0].subarray(6*hop));
  const pass=level(11025),fold=level(22050);
  assert(pass>.3&&pass<.33);
  assert(fold/pass<.001);
});

test('All partials of an isolated static triad move together',t=>{
  // A zero-crossing meter cannot separate simultaneous tones. Search the
  // spectrum around each expected component at one-cent resolution.
  let worst=0,peaks=0;
  for(const root of [55,261.625]){
    const frequencies=[0,4,7].map(s=>shifted(root,s));
    const x=Float32Array.from({length:frames+12000},(_,i)=>
      frequencies.reduce((sum,f)=>sum+.25*Math.sin(2*Math.PI*f*i/rate),0));
    for(const st of [-6,-3,3,6]){
      const [signal]=attach(audio(x)).render(ramp(1,1),false,fixed(st));
      for(const f of frequencies){
        let best=0,error=Infinity;
        for(let c=-80;c<=80;c++){
          const omega=2*Math.PI*shifted(f,st+c/100)/rate;
          let re=0,im=0;
          for(let i=12*hop;i<frames-hop;i+=12){
            re+=signal[i]*Math.cos(i*omega);
            im+=signal[i]*Math.sin(i*omega);
          }
          const strength=Math.hypot(re,im)*24/(frames-13*hop);
          if(strength>best){best=strength;error=Math.abs(c);}
        }
        assert(best>.14&&error<=10,JSON.stringify({root,st,f,best,error}));
        worst=Math.max(worst,error);peaks++;
      }
    }
  }
  t.diagnostic(JSON.stringify({peaks,largestErrorCents:worst}));
});
