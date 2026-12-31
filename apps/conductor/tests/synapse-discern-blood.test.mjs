import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';

const read=file=>readFileSync(new URL('../synapse/'+file,import.meta.url));
const bytes=read('synapse.wasm'),text=String(read('discern/Discern.mleko'));
const compile=await compiler(bytes,...Array(19).fill(true));
const block=text.match(/discern\s*\{[^}]*\}/)[0];
const probe=(eq,ratio,width)=>text.replace(block,
  'discern { eq '+eq+' ratio '+ratio+' width '+width+' attribution isolated }');

test('Discern extends Context and preserves all consent, match, confidence and agent policies',async()=>{
  const prior=await compiler(bytes,...Array(18).fill(true));
  const context=String(read('context/Context.mleko'));
  const plan=compile(text,5);
  assert.deepEqual(plan.memory.discern,{eq:3,ratio:3,width:20});
  assert.ok(plan.memory.laboratory.runs>=plan.memory.taste.minimum*3+1);
  delete plan.memory.discern;
  assert.deepEqual(plan,prior(context.replace('runs 8','runs 16'),5));
  assert.throws(()=>prior(text,5),/Line /);
  assert.throws(()=>compile(context,5),/Line /);
  assert.equal(compile(text.replace('consent explicit','consent off'),5).memory.taste.consent,'off');
  for(const [field,invalid] of [['consent explicit','consent automatic'],['scope exact','scope global'],
    ['match loudness','match raw'],['reveal complete','reveal each'],['metadata off','metadata on'],
    ['approval human','approval automatic']])
    assert.throws(()=>compile(text.replaceAll(field,invalid),5),/Line /);
});

test('Discern requires all three whole settings within correction ceilings and isolated attribution',()=>{
  for(const eq of [1,3,4])for(const ratio of [2,3])for(const width of [1,20,25])
    assert.deepEqual(compile(probe(eq,ratio,width),5).memory.discern,{eq,ratio,width});
  assert.deepEqual(compile(probe(6,4,50).replace('eq 4','eq 6').replace('ratio 3','ratio 4')
    .replace('width 25','width 50'),5).memory.discern,{eq:6,ratio:4,width:50});
  for(const [key,min,max] of [['eq',1,4],['ratio',2,3],['width',1,25]]){
    for(const value of [-1,min-1,min+.5,max+1,'','off','1 ms']){
      const args={eq:2,ratio:2,width:3,[key]:value};
      assert.throws(()=>compile(probe(args.eq,args.ratio,args.width),5),/Line /);
    }
    assert.throws(()=>compile(text.replace(key+' '+max,key+' '+(min-1)),5),/Line .*Discern/);
  }
  for(const invalid of ['',block+' '+block,block.replace('isolated','mixed'),
    block.replace('attribution isolated',''),block.replace('eq 3','eq 2 eq 3')])
    assert.throws(()=>compile(text.replace(block,invalid),5),/Line /);
  assert.deepEqual(compile(text,5).memory.discern,{eq:3,ratio:3,width:20});
});

test('Native direction only counts a measurable change in the selected processor’s expected direction',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const gate=w.mleko_discern_direction;
  const thresholds=[.25,-.2,.012],votes=[1,-1,1];
  for(let axis=0;axis<3;axis++){
    // Other measurements can cross their own thresholds during a test.
    // They cannot compensate for a selected processor with no useful contrast.
    assert.equal(gate(axis,...thresholds),votes[axis]);
    for(const x of [0,thresholds[axis]*.999999,-thresholds[axis]]){
      const deltas=thresholds.slice();
      deltas[axis]=x;
      assert.equal(gate(axis,...deltas),0);
    }
    for(let i=0;i<3;i++){
      const deltas=[0,0,0];
      deltas[i]=thresholds[i]*2;
      assert.equal(gate(axis,...deltas),i===axis?votes[axis]:0);
      for(const invalid of [NaN,Infinity,-Infinity]){
        const bad=thresholds.slice();
        bad[i]=invalid;
        assert.equal(gate(axis,...bad),0);
      }
    }
  }
  for(const axis of [-1,3,4,0xffffffff])assert.equal(gate(axis,...thresholds),0);
});

test('Native Discern compiler requires space for its full policy and diagnostic',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const source=new TextEncoder().encode(text);
  const src=w.blood_alloc(source.length,16),policy=w.blood_alloc(84*4,16),msg=w.blood_alloc(100,16);
  new Uint8Array(w.memory.buffer,src,source.length).set(source);
  const run=(words,size)=>w.mleko_discern_compile(src,source.length,policy,words,msg,size);
  assert.equal(run(83,100),1);
  assert.equal(run(84,99),1);
  assert.equal(run(84,100),0);
  assert.deepEqual(Array.from(new Uint32Array(w.memory.buffer,policy+81*4,3)),[3,3,20]);
});
