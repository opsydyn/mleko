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

test('Carbon unity is bit-exact for both channels, including the first transient and padded final hop',()=>{
  const x=Float32Array.from({length:5*hop+32},(_,j)=>Math.cos(j*j*.234));
  const y=x.map((v,j)=>v*(j%3)/2);
  const t=attach(audio(x,y));
  assert.equal(t.hop,hop);
  const pair=t.render([0,.02,.04,.06,.08,.10,.12]);
  for(const [i,src] of [x,y].entries()){
    assert.deepEqual(pair[i].subarray(0,x.length),src);
    assert(pair[i].subarray(x.length).every(v=>v===0));
  }
  t.reset();
  const shifted=t.render([111/rate,(111+hop)/rate]);
  assert.deepEqual(shifted[1],y.slice(111,111+2*hop));
  const silent=attach(audio(new Float32Array(10000))).render([0,.025,.042,.06]);
  assert(silent.every(row=>row.every(v=>v===0)));
});

test('Carbon keeps pitch and stereo polarity over 0.5–2× and continuous changes in speed',()=>{
  const metrics=[];
  for(const hz of [20,25,30,35,40,55,110,440,997,4000]){
    const x=tone(hz);
    const t=attach(audio(x,x.map(v=>-v)));
    let worst=0,local=0;
    for(const [a,b] of [[.5,.5],[.9,.9],[133.9/127.9,133.9/127.9],
                        [1.25,1.25],[1.5,1.5],[2,2],[.75,1.4],[1.25,.81]]){
      t.reset();
      const [l,r]=t.render(ramp(a,b));
      const err=Math.abs(cents(l,hz,hop*9,l.length-hop));
      worst=Math.max(worst,err);
      for(let j=hop*9;j+hop*20<l.length;j+=hop*10)
        local=Math.max(local,Math.abs(cents(l,hz,j,j+hop*20)));
      assert(l.every((v,i)=>v===-r[i]));
      const rms=Math.sqrt(l.reduce((s,v)=>s+v*v,0)/l.length);
      assert(rms>.30 && rms<.33, JSON.stringify({hz,a,b,rms}));
    }
    assert(worst<1,JSON.stringify({hz,worst}));
    assert(local<3,JSON.stringify({hz,local}));
    metrics.push({hz,averageCentsMax:worst,window400msCentsMax:local});
  }
  console.log('Carbon stretch pitch',JSON.stringify(metrics));
});

test('Carbon maps isolated impulses through a tempo ramp without repeating or losing attacks',()=>{
  const x=new Float32Array(frames*2+4800);
  for(let i=6717;i<x.length;i+=18973)x[i]=.75;
  const t=attach(audio(x));
  let worst=0;
  for(const [from,to] of [[.5,.5],[1.047,1.047],[1.5,1.5],[2,2],[.75,1.4],[1.25,.81]]){
    t.reset();
    const [l,r]=t.render(ramp(from,to));
    assert.deepEqual(l,r);
    const actual=[],expected=[];
    for(let i=0;i<l.length;i++)if(l[i]>.01)actual.push(i);
    for(let i=6717;i<x.length;i+=18973){
      // Invert the known, continuously varying test clock independently.
      let lo=0,hi=frames+1;
      for(let k=0;k<38;k++){
        const m=(lo+hi)/2;
        if(m*(from+(to-from)*m/(2*frames))<i)lo=m;
        else hi=m;
      }
      if(lo>=frames)break;
      expected.push(lo);
    }
    assert.equal(actual.length,expected.length);
    for(const [i,j] of actual.entries()){
      const err=Math.abs(j-expected[i]);
      assert(err<(from===to?1.1:24),JSON.stringify({from,to,err,j}));
      assert(l[j]>.70);
      worst=Math.max(worst,err);
    }
  }
  console.log('Carbon stretch impulse worst error, ms',worst*1000/rate);
});

test('Carbon render batches, seeks and shared memory growth keep deck overlap states isolated',()=>{
  const x=tone(703), track=audio(x), t=attach(track), u=attach(track);
  const map=ramp(.88,1.12);
  const [expected]=t.render(map);
  t.reset();
  const first=t.render(map.slice(0,37))[0];
  assert.throws(()=>t.render([.4,NaN,.79]),RangeError);
  u.render([.39,.41,.43]);
  wasm.memory.grow(1);
  const second=t.render(map.slice(37))[0];
  assert.deepEqual(first,expected.slice(0,37*hop));
  assert.deepEqual(second,expected.slice(37*hop));
  const n=refs.length;
  for(let i=0;i<25;i++)attach(track).render([0]);
  assert.equal(refs.length,n);
  assert.throws(()=>attach({...track,sampleRate:44100}),RangeError);
  for(const bad of [[],[NaN],[Infinity],Array(129).fill(0)])
    assert.throws(()=>t.render(bad),RangeError);
  const seam=attach(audio(new Float32Array(5000).fill(1)));
  const [block]=seam.render([.04,.06,0]);
  assert(block.every(v=>v===1));
});

test('Cue clamps both ends of every resampling window to the loop, including timbre and individual stems',()=>{
  // A short cut is smaller than the read-ahead for a tuned grain.
  const region={start:8701,end:14751};
  const positions=Array.from({length:18},(_,i)=>(region.start+((960*i+17)%6050))/rate);
  const policy={enabled:true,bass:.7,formants:.7,transients:.8};
  function take(outside,shift){
    const l=Float32Array.from({length:27500},(_,j)=>j<region.start || j>=region.end?
      outside*Math.cos(j*.174):.3*Math.sin(j*.04));
    const d=attach(audio(l));
    const parts=[.2,.3,.1,.4].map(g=>{
      const left=l.map(x=>x*g);
      return {left,right:left};
    });
    return d.render(positions,true,positions.map(()=>shift),false,policy,true,parts,true,region);
  }
  for(const pitch of [-4,0,5]){
    const a=take(0,pitch),b=take(1,pitch);
    assert.ok(a[0].some(x=>Math.abs(x)>.1));
    for(const [j,part] of [a,...a.parts].entries()){
      for(let k=0;k<4;k++)assert.deepEqual(part[k],[b,...b.parts][j][k]);
    }
  }
});
