import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {tasteKernel} from '../synapse/taste/kernel.mjs';

const read=file=>readFileSync(new URL('../synapse/'+file,import.meta.url));
const bytes=read('synapse.wasm'),text=String(read('taste/Taste.mleko'));
const compile=await compiler(bytes,...Array(17).fill(true));
const {taste:rules,blindfold:blind}=compile(text,5).memory;
const {qualify,weight}=await tasteKernel(bytes);
const before=text.slice(0,text.indexOf('taste {')),block=text.slice(before.length);

test('Taste adds an explicit consent policy to a complete Blindfold score',async()=>{
  const prior=await compiler(bytes,...Array(16).fill(true));
  const source=text.replace(/taste\s*\{[^}]*\}/,'');
  const plan=compile(text,5);
  assert.deepEqual(plan.memory.taste,{consent:'explicit',retain:30,minimum:3,confidence:95,agreement:75,influence:10});
  const denied=compile(text.replace('consent explicit','consent off'),5).memory.taste;
  assert.equal(denied.consent,'off');
  assert.equal(qualify(denied,blind,12,12,0).direction,0);
  assert.equal(weight(denied,0,20),0);
  assert.throws(()=>weight({...rules,consent:undefined},0,20));
  delete plan.memory.taste;
  assert.deepEqual(plan,prior(source,5));
  assert.throws(()=>prior(text,5));
  assert.throws(()=>compile(source,5));
  assert.throws(()=>compile(text.replace('reveal complete','reveal each'),5));
  assert.throws(()=>compile(text.replace('match loudness','match off'),5));
});

test('Blood requires explicit local consent, human approval, units, whole numbers and hard bounds',()=>{
  for(const [key,min,max] of [['retain',1,90],['minimum',2,20],['confidence',90,99],
    ['agreement',60,100],['influence',0,20]]){
    const rewrite=value=>before+block.replace(key+' '+rules[key],key+' '+value);
    for(const n of [min,max])assert.equal(compile(rewrite(n),5).memory.taste[key],n);
    for(const n of [min-1,max+1,min+.5,''])assert.throws(()=>compile(rewrite(n),5),/Line /);
  }
  for(const [field,bad] of [['consent explicit','consent implicit'],['consent explicit',''],
    ['storage local','storage team'],['retain 30 days','retain 30'],['minimum 3 tests','minimum 3 trials'],
    ['influence 10','influence 10 influence 0'],['approval human','approval auto'],['approval human','']]){
    const invalid=before+block.replace(field,bad);
    assert.notEqual(invalid,text);
    assert.throws(()=>compile(invalid,5),/Line /);
  }
  assert.deepEqual(compile(text,5).memory.taste,rules);
});

test('Blood requires identification under both confidence limits and a reliable two-sided preference',()=>{
  const choose=(correct,left,right,c=95,b=95)=>qualify({...rules,confidence:c},{...blind,confidence:b},correct,left,right);
  assert.deepEqual(choose(10,11,1),{direction:-1,identification:79/4096,preference:26/4096});
  assert.equal(choose(10,1,11).direction,1);
  assert.equal(choose(10,1,11,99).direction,0);
  assert.equal(choose(10,1,11,90,99).direction,0);
  assert.equal(choose(12,2,10,99).direction,0);
  assert.equal(choose(9,0,12).direction,0);
  assert.equal(choose(9,0,12,90,90).direction,1);
  assert.equal(choose(12,0,5).direction,0);
  assert.equal(choose(12,0,6).direction,1);
  for(const votes of [0,1,6])assert.deepEqual(choose(12,votes,votes),
    {direction:0,identification:1/4096,preference:1});
});

test('Exact probabilities agree with independent Pascal rows for all preference splits up to 32 trials',()=>{
  const tails=[];
  let row=[1];
  for(let n=0;n<=32;n++){
    tails.push(row.map((_,i)=>row.slice(i).reduce((a,b)=>a+b,0)/2**n));
    row=Array.from({length:n+2},(_,i)=>(row[i-1]??0)+(row[i]??0));
  }
  for(let n=4;n<=32;n++){
    const policy={...blind,trials:n};
    for(let k=0;k<=n;k++){
      assert.equal(qualify(rules,policy,k,0,n).identification,tails[n][k]);
      for(let left=0;left<=k;left++){
        const right=k-left,probability=Math.min(1,2*tails[k][Math.max(left,right)]);
        const result=qualify(rules,policy,n,left,right);
        assert.equal(result.preference,probability);
        assert.equal(result.direction,probability<=.05?Math.sign(right-left):0);
      }
    }
  }
});

test('Blood counts independent observations, applies inclusive agreement and bounds influence',()=>{
  assert.equal(weight(rules,2,0),0);
  assert.equal(weight(rules,3,0),-10);
  assert.equal(weight(rules,1,3),5);
  assert.equal(weight({...rules,agreement:76},1,3),0);
  assert.equal(weight({...rules,minimum:4},3,0),0);
  assert.equal(weight({...rules,influence:0},256,0),0);
  assert.equal(weight({...rules,influence:20},0,256),20);
  for(let n=0;n<=256;n++)for(let a=0;a<=n;a++){
    const b=n-a;
    const expected=n>=rules.minimum&&Math.max(a,b)/n>=rules.agreement/100?
      rules.influence*(b-a)/n:0;
    assert.equal(weight(rules,a,b),expected);
  }
});

test('The host rejects bad or wrapping counts before WASM can coerce them',()=>{
  for(const bad of [null,NaN,Infinity,undefined,'10',2.5,2**32+10,-1]){
    assert.throws(()=>qualify(rules,blind,bad,0,12));
    assert.throws(()=>qualify(rules,blind,12,bad,0));
    assert.throws(()=>qualify(rules,{...blind,trials:bad},10,0,10));
    assert.throws(()=>weight(rules,0,bad));
    assert.throws(()=>weight({...rules,influence:bad},0,12));
  }
  assert.throws(()=>qualify(rules,blind,13,0,12));
  assert.throws(()=>qualify(rules,blind,12,7,6));
  assert.throws(()=>weight(rules,129,128));
});

test('The native ABI checks policies, counts and buffer sizes without publishing malformed evidence',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const ptr=w.blood_alloc(6*4,16),out=w.blood_alloc(3*8,16);
  const policy=new Uint32Array(w.memory.buffer,ptr,6);
  const results=new Float64Array(w.memory.buffer,out,3);
  const base=[30,3,95,75,10,1];
  results.fill(-42);
  for(const [index,bad] of [[0,0],[0,91],[1,1],[1,21],[2,89],[2,100],[3,59],[3,101],[4,21],[5,2]]){
    policy.set(base);policy[index]=bad;
    assert.equal(w.mleko_taste_qualify(ptr,6,12,95,12,12,0,out,3),1);
    assert.equal(w.mleko_taste_weight(ptr,6,0,10,out,1),1);
  }
  policy.set(base);
  for(const args of [[4,12,95,12,0,12],[6,3,95,3,0,3],[6,33,95,12,0,12],[6,12,89,12,0,12],
    [6,12,100,12,0,12],[6,12,95,13,0,12],[6,12,95,12,6,7],[6,12,95,12,0xffffffff,1]])
    assert.equal(w.mleko_taste_qualify(ptr,...args,out,3),1);
  assert.equal(w.mleko_taste_qualify(ptr,6,12,95,12,0,12,out,2),1);
  assert.equal(w.mleko_taste_weight(ptr,6,0,12,out,0),1);
  assert.equal(w.mleko_taste_weight(ptr,4,0,12,out,1),1);
  assert.equal(w.mleko_taste_weight(ptr,6,0xffffffff,1,out,1),1);
  assert.equal(w.mleko_taste_weight(ptr,6,1,256,out,1),1);
  assert.deepEqual([...results],[-42,-42,-42]);
});
