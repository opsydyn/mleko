import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {blindKernel} from '../synapse/blindfold/kernel.mjs';

const read=file=>readFileSync(new URL('../synapse/'+file,import.meta.url));
const bytes=read('synapse.wasm'),text=String(read('blindfold/Blindfold.mleko'));
const compile=await compiler(bytes,...Array(16).fill(true));
const policy=compile(text,5).memory.blindfold;
const {route,verdict}=await blindKernel(bytes);

test('Blindfold is a separate Blood dialect and carries forward the complete Judgement policy',async()=>{
  const prior=await compiler(bytes,...Array(15).fill(true));
  const source=text.replace(/blindfold\s*\{[^}]*\}/,'');
  const plan=compile(text,5);
  assert.deepEqual(plan.memory.blindfold,{trials:12,listen:500,fade:12,confidence:95});
  delete plan.memory.blindfold;
  assert.deepEqual(plan,prior(source,5));
  assert.throws(()=>prior(text,5));
  assert.throws(()=>compile(source,5));
  assert.throws(()=>compile(text.replace('transitions 15','transitions 14'),5),/weights must total/);
});

test('Blood enforces integer bounds, units, matched playback and delayed human reveal',()=>{
  for(const [key,min,max] of [['trials',4,32],['listen',250,5000],['fade',5,50],['confidence',90,99]]){
    const rewrite=value=>text.replace(key+' '+policy[key],key+' '+value);
    for(const n of [min,max])assert.equal(compile(rewrite(n),5).memory.blindfold[key],n);
    for(const n of [min-1,max+1,min+.5,-1,''])assert.throws(()=>compile(rewrite(n),5),/Line /);
  }
  for(const [field,bad] of [['listen 500 ms','listen 500'],['fade 12 ms','fade 12 s'],
    ['match loudness','match off'],['match loudness','match loudness match loudness'],
    ['reveal complete','reveal each'],['reveal complete',''],['reveal complete\n    approval human','reveal complete approval auto']]){
    const invalid=text.replace(field,bad);
    assert.notEqual(invalid,text);
    assert.throws(()=>compile(invalid,5),/Line /);
  }
  assert.deepEqual(compile(text,5).memory.blindfold,policy);
});

test('Native Blindfold routing makes A and B complementary and X an independent fair bit',()=>{
  const counts=[0,0,0,0];
  for(let i=0;i<256;i++){
    const {a,b,x}=route(i);
    assert.equal(a,i%2);
    assert.equal(b,1-a);
    assert.equal(x,Math.floor(i/2)%2);
    counts[2*a+x]++;
  }
  assert.deepEqual(counts,[64,64,64,64]);
  assert.deepEqual(route(0xffffffff),{a:1,b:0,x:1});
  for(const word of [NaN,Infinity,-1,2**32,2.5,'0',null,undefined])assert.throws(()=>route(word));
});

test('Blood returns exact one-sided binomial tails at all legal scores and confidence thresholds',()=>{
  // Independent oracle by adding adjacent Pascal entries. All counts
  // through n=32 and their multiples by 100 are exactly representable.
  let row=[1];
  for(let n=1;n<=32;n++){
    row=Array.from({length:n+1},(_,i)=>(row[i-1]??0)+(row[i]??0));
    if(n<4)continue;
    for(let k=0;k<=n;k++){
      const tail=row.slice(k).reduce((a,b)=>a+b,0);
      for(let c=90;c<=99;c++){
        const p={...policy,trials:n,confidence:c};
        assert.deepEqual(verdict(p,k,n),{probability:tail/2**n,significant:100*tail<=(100-c)*2**n});
      }
    }
  }
  assert.deepEqual(verdict(policy,9,12),{probability:299/4096,significant:false});
  assert.deepEqual(verdict(policy,10,12),{probability:79/4096,significant:true});
});

test('Neither the host nor the native ABI releases a verdict before the fixed trial count',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const ptr=w.blood_alloc(8,16),out=new Float64Array(w.memory.buffer,ptr,1);
  out[0]=-1;
  for(const [trials,correct,completed,confidence] of [[12,11,11,95],[12,12,13,95],[12,13,12,95],
    [3,3,3,95],[33,33,33,95],[12,12,12,89],[12,12,12,100]]){
    assert.throws(()=>verdict({trials,confidence},correct,completed));
    assert.equal(w.mleko_blindfold_verdict(trials,correct,completed,confidence,ptr,1),2);
  }
  assert.equal(w.mleko_blindfold_verdict(12,12,12,95,ptr,0),2);
  assert.equal(out[0],-1);
  for(const bad of [null,NaN,Infinity,12.5,'12',2**32+12,-1]){
    assert.throws(()=>verdict(policy,bad,12));
    assert.throws(()=>verdict(policy,0,bad));
    assert.throws(()=>verdict({...policy,trials:bad},0,12));
    assert.throws(()=>verdict({...policy,confidence:bad},0,12));
  }
});
