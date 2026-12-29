import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {probeKernel} from '../synapse/discern/probes.mjs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';
import {matchClips} from '../synapse/blindfold/audio.mjs';
import {contrast} from '../synapse/taste/analysis.mjs';

const bytes=readFileSync(new URL('../synapse/synapse.wasm',import.meta.url));
const {render}=await probeKernel(bytes),blind=await blindKernel(bytes);
const rules={eq:3,ratio:3,width:20};
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<=tolerance,a+' vs '+b);

function impulseTrain(hz,rich=true){
  const rate=24000,left=Float32Array.from({length:rate},(_,i)=>{
    const t=(i%(rate/2))/rate,angle=2*Math.PI*t;
    const bands=rich ? .35*Math.sin(3600*angle)+.40*Math.sin(135*angle) : 0;
    return .5*Math.exp(-12*t)*(Math.sin(hz*angle)+bands);
  });
  return {left,right:left.map(x=>x*.25),rate};
}

test('Discern EQ has the requested first-order shelf response with independent channel state',()=>{
  for(const rate of [8000,48000,192000]){
    const tone=f=>Float32Array.from({length:rate},(_,i)=>.1*Math.sin(2*Math.PI*f*i/rate));
    const dry={rate,left:tone(40),right:tone(rate/2-20)};
    const wet=render(dry,'tone',{...rules,eq:6});
    for(const [channel,f] of [['left',40],['right',rate/2-20]]){
      let input=0,output=0;
      for(let i=rate/2;i<rate;i++){
        input+=dry[channel][i]**2;
        output+=wet[channel][i]**2;
      }
      const x=Math.tan(Math.PI*f/rate)/Math.tan(Math.PI*1000/rate);
      near(output/input,(1+10**.6*x*x)/(1+x*x));
    }
    dry.left.fill(.3);
    assert.deepEqual(render(dry,'tone',rules).left,dry.left);
  }
});

test('Discern dynamics links channels, preserves frame alignment and limits attack and release slopes',()=>{
  const rate=48000,left=new Float32Array(rate).fill(.01);
  left[12000]=.8;
  const dry={rate,left,right:left.map(x=>-x/2)};
  const wet=render(dry,'dynamics',rules);
  // An isolated peak invokes the threshold floor 1/4 of the peak amplitude.
  const gain=.25**(1-1/rules.ratio);
  near(wet.left[12000],.8*gain);
  near(wet.right[12000],-.4*gain);
  near(wet.left[11999]/left[11999],gain*10**(12/(20*.005*rate)));
  near(wet.left[12001]/left[12001],gain*10**(12/(20*.080*rate)));
  for(let i=0;i<rate;i++){
    assert.ok(wet.left[i]<=left[i]);
    assert.equal(wet.right[i],-.5*wet.left[i]);
  }
  left.fill(.3);dry.right.fill(-.2);
  assert.deepEqual(render(dry,'dynamics',rules),dry);
});

test('Discern width changes only the side level, preserves mono and never aliases the source or the next render',()=>{
  const dry=impulseTrain(800);
  dry.right.reverse();
  const original=structuredClone(dry);
  const wet=render(dry,'width',rules);
  const mono={...dry,right:dry.left};
  assert.deepEqual(render(mono,'width',rules),mono);
  assert.deepEqual(dry,original);
  for(let i=0;i<dry.left.length;i++){
    near(wet.left[i]+wet.right[i],dry.left[i]+dry.right[i]);
    near(wet.left[i]-wet.right[i],1.2*(dry.left[i]-dry.right[i]));
  }
  wet.left[0]=1;
  assert.deepEqual(dry,original);
});

test('Discern probe directions survive real Blindfold matching on mixed-band diagnostic pulses',async()=>{
  const dry=impulseTrain(800),before=structuredClone(dry);
  for(const [axis,expected] of [['tone',1],['dynamics',-1],['width',1]]){
    const {clips,levels}=await matchClips(blind,[dry,render(dry,axis,rules)]);
    near(levels[0].matched,levels[1].matched,.1);
    assert.equal(contrast(...clips)[axis],expected);
    assert.deepEqual(dry,before);
  }
  const narrow=impulseTrain(800,false);
  const {clips}=await matchClips(blind,[narrow,render(narrow,'tone',rules)]);
  assert.equal(contrast(...clips).tone,0);
});

test('Discern checks lengths, precision, processor bounds and non-finite samples before processing',()=>{
  const dry=impulseTrain(800);
  for(const change of [{rate:24000.1},{rate:192001},{rate:7999},{left:dry.left.subarray(1)},
    {right:new Float64Array(24000)},{rate:96000}]){
    assert.throws(()=>render({...dry,...change},'tone',rules),/aligned/);
  }
  assert.throws(()=>render(dry,'unknown',rules),/processor/);
  for(const change of [{eq:0},{eq:7},{eq:1.1},{ratio:1},{ratio:5},{width:0},{width:51},{width:2**32+1}]){
    assert.throws(()=>render(dry,'tone',{...rules,...change}),/amounts/);
  }
  for(const v of [NaN,Infinity,-Infinity,17]){
    dry.right[dry.right.length-1]=v;
    assert.throws(()=>render(dry,'dynamics',rules),/samples/);
  }
  const right=new Float32Array(192000*8);
  assert.equal(render({rate:192000,left:right,right},'width',rules).right.length,right.length);
  assert.throws(()=>render({rate:191999,left:right,right},'width',rules),/aligned/);
});

test('Discern Blood ABI rejects invalid amounts or buffers without partial rendering',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const n=3200,p=w.blood_alloc(3*n*4,16)>>>0,q=p+4*n,s=q+4*n;
  const data=new Float32Array(w.memory.buffer,p,3*n);
  data.fill(.25);
  const call=(axis,amount,right=n,gains=n)=>w.mleko_discern_probe(p,n,q,right,s,gains,8000,axis,amount);
  for(const pair of [[3,1],[0,0],[0,7],[1,1],[1,5],[2,51]])assert.equal(call(...pair),2);
  assert.equal(call(1,2,n-1),1);
  assert.equal(call(1,2,n,n-1),1);
  data[2*n-1]=NaN;
  assert.equal(call(1,2),3);
  data[2*n-1]=.25;
  assert.ok(data.every(sample=>sample===.25));
  assert.equal(call(1,2),0);
});
