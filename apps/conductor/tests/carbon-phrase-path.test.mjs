import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCarbonPhrase} from '../src/carbon-phrase.mjs';

const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const {instance}=await WebAssembly.instantiate(binary);
const wasm=instance.exports;
wasm.__wasm_call_ctors?.();
const refs=[];
function refresh(){
  for(const r of refs)if(r.view?.buffer!==wasm.memory.buffer)
    r.view=new r.Type(wasm.memory.buffer,r.ptr,r.size);
}
function reserve(Type,size){
  const ptr=wasm.blood_alloc(size*Type.BYTES_PER_ELEMENT,16)>>>0;
  assert(ptr);
  const r={Type,size,ptr};
  refs.push(r);
  refresh();
  return r;
}
const match=createCarbonPhrase(wasm,reserve,refresh);
const weights={buildup:.8,drop:1,breakdown:.75};
const plan={lock:{enabled:true},phrase:{length:16,search:32,enabled:true,confidence:.65,weights}};
const withRules=options=>({...plan,phrase:{...plan.phrase,...options}});
const event=(kind,beat,confidence=1)=>({kind,beat,confidence});
const drop=(beat,confidence=1)=>event('drop',beat,confidence);
const build=(beat,confidence=1)=>event('buildup',beat,confidence);
const dip=(beat,confidence=1)=>event('breakdown',beat,confidence);
const pairs=rows=>rows.map(({leader,follower})=>[leader,follower]);

test('Carbon phrase path pairs the stronger demo drop in either direction',()=>{
  const a=[build(10),drop(31)];
  const b=[drop(16,.713),dip(35),drop(44,.921),drop(48,.643)];
  assert.deepEqual(match(plan,a,b,-.51,0),[{kind:'drop',leader:31,follower:44,confidence:.921}]);
  assert.deepEqual(match(plan,b,a,0,-.51),[{kind:'drop',leader:44,follower:31,confidence:.921}]);
  assert.deepEqual(match(withRules({confidence:.93}),a,b),[]);
  assert.deepEqual(match(plan,a,b,32,0),[]);
  assert.deepEqual(match(plan,a,b,0,45),[]);
});

test('Carbon selects coherent intervals and whole phrases over competing local events',()=>{
  const a=[build(4),drop(20),dip(36),build(44),drop(60)];
  const b=[build(10),drop(20),drop(26,.98),dip(33),dip(42),build(50),drop(66)];
  const path=match(plan,a,b);
  assert.deepEqual(pairs(path),[[4,10],[20,26],[36,42],[44,50],[60,66]]);
  // At equal confidence and with no neighbours, prefer an edit of a
  // complete phrase to a slightly smaller edit that splits one in half.
  assert.deepEqual(pairs(match(plan,[drop(20)],[drop(28),drop(36)])),[[20,36]]);
  assert.deepEqual(pairs(match(withRules({length:8}),[drop(20)],[drop(28),drop(36)])),[[20,28]]);
});

test('Carbon excludes conflicting and duplicate section anchors using typed weights',()=>{
  const a=[build(8),drop(10)],b=[drop(8),build(10)];
  assert.deepEqual(pairs(match(plan,a,b)),[[10,8]]);
  assert.deepEqual(pairs(match(withRules({weights:{...weights,drop:.1}}),a,b)),[[8,10]]);
  assert.deepEqual(match(withRules({weights:{...weights,drop:0}}),[drop(8)],[drop(8)]),[]);
  const c=[drop(12,.8),drop(12),dip(12),dip(13)];
  assert.deepEqual(pairs(match(plan,c,c)),[[12,12],[13,13]]);
  assert.deepEqual(match(plan,[drop(8)],[dip(8)]),[]);
  assert.deepEqual(match(plan,[drop(8,.649)],[drop(8)]),[]);
  assert.equal(match(plan,[drop(8,.65)],[drop(8)]).length,1);
  assert.deepEqual(match(withRules({enabled:false}),a,b),[]);
  assert.deepEqual(match({...plan,lock:{enabled:false}},a,b),[]);
  assert.deepEqual(match({},a,b),[]);
  assert.deepEqual(match(plan,[],b),[]);
});

test('Carbon bounds both the acquisition and every edit around a seek',()=>{
  const p=withRules({search:8});
  assert.deepEqual(match(p,[drop(12)],[drop(52)]),[]);
  assert.deepEqual(pairs(match(p,[drop(12)],[drop(52)],4,44)),[[12,52]]);
  assert.deepEqual(pairs(match(p,[drop(12)],[drop(60)],4,44)),[[12,60]]);
  assert.deepEqual(match(p,[drop(12)],[drop(61)],4,44),[]);
  const path=match(p,[drop(12),dip(50)],[drop(4),dip(58)]);
  assert.deepEqual(pairs(path),[[12,4]]);
  assert.deepEqual(pairs(match(p,[build(-1),drop(7)],[build(0),drop(8)],-1,0)),[[-1,0],[7,8]]);
});

test('Carbon rejects bad native rows and leaves earlier matches independent of scratch memory',()=>{
  const before=match(plan,[drop(8)],[drop(9)]);
  for(const broken of [[drop(1.1)],[drop(1,NaN)],[drop(24),drop(8)],[event('other',8)]]){
    assert.throws(()=>match(plan,broken,[drop(8)]),RangeError);
  }
  assert.throws(()=>match(withRules({search:0}),[drop(8)],[drop(8)]),RangeError);
  wasm.memory.grow(1);
  assert.deepEqual(pairs(match(plan,[build(17)],[build(18)])),[[17,18]]);
  assert.deepEqual(before,[{kind:'drop',leader:8,follower:9,confidence:1}]);
});

test('Dense and long maps use bounded memory and can be replanned after a distant seek',t=>{
  const events=Array.from({length:50000},(_,i)=>drop(i));
  const path=match(withRules({search:128}),events,events);
  assert(path.length>1 && path.length<=512);
  assert(path.every((r,i)=>r.leader===r.follower && (!i || r.leader>path[i-1].leader)));
  const allocated=refs.reduce((n,r)=>n+r.size*r.Type.BYTES_PER_ELEMENT,0);
  assert(allocated<160000);
  for(let beat=49990;beat<50000;beat++){
    const nearEnd=match(plan,events,events,beat,beat);
    assert.equal(nearEnd.length,50000-beat);
    assert.equal(nearEnd[0].leader,beat);
  }
  assert.equal(allocated,refs.reduce((n,r)=>n+r.size*r.Type.BYTES_PER_ELEMENT,0));
  t.diagnostic('WASM phrase workspace '+allocated+' bytes for 50,000 markers per deck');
});


test('Varied Carbon arrangements and seeks never reuse, reverse or invent anchors',t=>{
  const scratch=reserve(Float64Array,32);
  let seed=240381,pairs=0;
  const rnd=n=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)%n);
  function markers(){
    let beat=-4;
    return Array.from({length:16+rnd(32)},()=>{
      beat+=rnd(11);
      return [build,dip,drop][rnd(3)](beat,.6+rnd(41)/100);
    });
  }
  for(let pass=0;pass<400;pass++){
    const a=markers(),b=markers();
    const l=rnd(75)-5.25,r=rnd(75)-5.25;
    const search=1+rnd(40),length=1+rnd(64),confidence=.6+rnd(20)/100;
    const rules=withRules({search,length,confidence});
    const result=match(rules,a,b,l,r);
    let shift=Math.round(r-l),leader=l,follower=r;
    for(const v of result){
      assert(v.leader>leader && v.follower>follower);
      assert(v.confidence>=confidence);
      assert(a.some(m=>m.kind===v.kind && m.beat===v.leader && m.confidence>=v.confidence));
      assert(b.some(m=>m.kind===v.kind && m.beat===v.follower && m.confidence>=v.confidence));
      const change=v.follower-v.leader;
      assert(Math.abs(change-shift)<=search && Math.abs(change-(r-l))<=search);
      // Check each transition with the production scheduler, including
      // a fractional phase offset that must survive the whole-beat edit.
      assert(wasm.mleko_carbon_splice(length,search,leader,shift+.25,
        v.leader,v.follower+.25,scratch.ptr,scratch.size)>0);
      shift=change;leader=v.leader;follower=v.follower;
      pairs++;
    }
  }
  assert(pairs>1000);
  t.diagnostic(pairs+' valid pairs across 400 seeded arrangements');
});


test('A high-confidence but impossible repeat cannot displace a reachable section',()=>{
  // The stronger drop would need to repeat 15 beats with only one beat
  // available. The later drop is weaker but reachable at either launch.
  const a=[build(8),drop(24)],b=[build(8),drop(9),drop(24,.66)];
  assert.deepEqual(pairs(match(plan,a,b,-1e-7,-1e-7)),[[8,8],[24,24]]);
  assert.deepEqual(pairs(match(plan,a.slice(1),b.slice(1),8,8)),[[24,24]]);
  assert.deepEqual(match(plan,a.slice(1),[drop(9)],8,8),[]);
  // A shift forward needs no repeat material.
  assert.deepEqual(pairs(match(plan,[drop(9)],[drop(24)],8,8)),[[9,24]]);
  // At the exact limit of 16 one-beat repeats, only the 17th is rejected.
  assert.deepEqual(pairs(match(plan,[drop(18)],[drop(2)])),[[18,2]]);
  assert.deepEqual(match(plan,[drop(19)],[drop(2)]),[]);
});

