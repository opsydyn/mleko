import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {genres,sections} from '../synapse/context/kernel.mjs';
import {decodeSpectrum,selectSpectrum} from '../synapse/spectrum/policy.mjs';

const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const bytes=read('synapse.wasm'),source=String(read('spectrum/Spectrum.mleko'));
const compile=await compiler(bytes,...Array(20).fill(true));
const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
w.__wasm_call_ctors?.();
const defaults=compile(source,5).memory.spectrum;
const block=source.match(/spectrum\s*\{[^}]*\}/)[0];
const score=(g='house rock',s='verse outro',margin=6)=>source.replace(block,
  'spectrum { genres ['+g+'] sections ['+s+'] margin '+margin+' }');

test('Spectrum preserves all prior policies and keeps manual and fixed labels independent',async()=>{
  const prior=await compiler(bytes,...Array(19).fill(true));
  const discern=String(read('discern/Discern.mleko'));
  const plan=compile(source,5);
  assert.deepEqual(plan.memory.spectrum,{genres:genres.slice(0,-1),sections:sections.slice(0,-1),margin:6});
  delete plan.memory.spectrum;
  assert.deepEqual(plan,prior(discern,5));
  assert.throws(()=>prior(source,5),/Line /);
  assert.throws(()=>compile(discern,5),/Line /);
  for(const [genre,section] of [['manual','manual'],['other','cue'],['metal','drop']]){
    const text=score().replace('genre audio','genre '+genre).replace('section audio','section '+section);
    assert.deepEqual(compile(text,5).memory.context,{genre,section,certainty:65});
  }
  assert.equal(compile(source.replace('consent explicit','consent off'),5).memory.taste.consent,'off');
  for(const bad of ['metadata on','scope global','attribution mixed','storage shared','approval automatic']){
    const text=source.replace(new RegExp(bad.split(' ')[0]+' [a-z]+','g'),bad);
    assert.throws(()=>compile(text,5),/Line /);
  }
});

test('Spectrum lists are nonempty, unique, typed and limited to acoustic labels',()=>{
  for(const genre of defaults.genres)for(const section of defaults.sections){
    const p=compile(score(genre,section,0),5).memory.spectrum;
    assert.deepEqual(p,{genres:[genre],sections:[section],margin:0});
  }
  assert.deepEqual(compile(score('rock house','outro verse',40),5).memory.spectrum,
    {genres:['house','rock'],sections:['verse','outro'],margin:40});
  for(const bad of ['', 'manual','audio','other','cue','unknown','rock, house','verse verse','rock rock']){
    assert.throws(()=>compile(score(bad),5),/Line /);
    assert.throws(()=>compile(score('rock',bad),5),/Line /);
  }
  for(const bad of [score('house drop'),score('rock','chorus metal'),score().replace(']',''),
    score().replace('genres [','genres '),source.replace(block,block+' '+block),
    source.replace('margin 6',''),source.replace('margin 6','margin 5 margin 6')])
    assert.throws(()=>compile(bad,5),/Line /);
  for(const n of [-1,41,'0.5','4 ms','42e-1',''])assert.throws(()=>compile(score('rock','bridge',n),5),/Line /);
});

test('Native selector ranks all acoustic hypotheses before exclusion and never promotes the runner-up',()=>{
  const select=selectSpectrum(w,compile(score(),5).memory.spectrum);
  assert.deepEqual(select('genre',{rock:61,house:65,jazz:74}),
    {label:'jazz',score:74,runner:'house',second:65,reason:'excluded'});
  assert.deepEqual(select('section',{verse:75,outro:81,bridge:80}),
    {label:'outro',score:81,runner:'bridge',second:80,reason:'ambiguous'});
  assert.deepEqual(select('section',{}),{label:null,score:0,runner:null,second:0,reason:'weak'});
  assert.deepEqual(select('genre',{house:72}),{label:'house',score:72,runner:null,second:0,reason:null});
  assert.equal(select('section',{outro:81,bridge:75}).reason,null);
  assert.equal(select('section',{outro:81,bridge:76}).reason,'ambiguous');
  assert.equal(select('genre',{house:51,rock:40}).reason,null); // Context applies its own certainty floor.
});

test('Ties always withhold and every allowed margin uses an inclusive score gap',()=>{
  for(let margin=0;margin<=40;margin++){
    const decide=selectSpectrum(w,{...defaults,margin});
    for(const key of ['genre','section']){
      const names=defaults[key+'s'];
      for(const [i,first] of names.entries()){
        const next=names[(i+1)%names.length];
        for(const delta of [0,Math.max(0,margin-1),margin,margin+1]){
          const result=decide(key,{[first]:92,[next]:92-delta});
          assert.equal(result.reason,delta&&delta>=margin?null:'ambiguous');
          assert.equal(result.score,92);
          assert.equal(result.second,92-delta);
          if(delta){
            assert.equal(result.label,first);
            assert.equal(result.runner,next);
          }
        }
      }
    }
  }
});

test('Spectrum rejects malformed host policy and classifier scores before integer conversion',()=>{
  for(const margin of [-1,41,NaN,null,1.1,2**32+5,'6']){
    assert.throws(()=>selectSpectrum(w,{...defaults,margin}),/margin/);
    assert.throws(()=>decodeSpectrum({84:1,85:1,86:margin}),/margin/);
  }
  for(const patch of [{genres:[]},{sections:'intro'},{genres:['other']},{sections:['cue']},
    {sections:['bridge','bridge']},{genres:['verse']},{sections:['house']}])
    assert.throws(()=>selectSpectrum(w,{...defaults,...patch}),/Spectrum/);
  for(const [g,s] of [[0,1],[1,256],[8192,1],[-1,1],[1,0]])
    assert.throws(()=>decodeSpectrum({84:g,85:s,86:6}),/mask/);
  const choose=selectSpectrum(w,defaults);
  for(const invalid of [null,[],{},undefined,'12',-1,100,55.5,2**32+10,NaN,Infinity])
    assert.throws(()=>choose('genre',{house:invalid}),/score/);
  for(const args of [['genres',{}],['genre',{cue:57}],['section',{house:70}],['genre',[]],['section',null]])
    assert.throws(()=>choose(...args),/Spectrum/);
  assert.equal(choose('genre',{house:99}).score,99);
});

test('Native Spectrum compiler and selector validate capacities, masks, margins and raw scores',()=>{
  const input=new TextEncoder().encode(source);
  const src=w.blood_alloc(input.length,16),plan=w.blood_alloc(87*4,16),msg=w.blood_alloc(100,16);
  const scores=w.blood_alloc(13*4,16),result=w.blood_alloc(5*4,16);
  new Uint8Array(w.memory.buffer,src,input.length).set(input);
  const run=(words,size)=>w.mleko_spectrum_compile(src,input.length,plan,words,msg,size);
  assert.equal(run(86,100),1);
  assert.equal(run(87,99),1);
  assert.equal(run(87,100),0);
  assert.deepEqual(Array.from(new Uint32Array(w.memory.buffer,plan+84*4,3)),[8191,255,6]);
  const sample=new Uint32Array(w.memory.buffer,scores,13);
  sample.fill(0);sample[2]=78;sample[5]=72;
  const call=(domain=0,mask=8191,margin=6,count=13,size=5)=>
    w.mleko_spectrum_select(domain,mask,margin,scores,count,result,size);
  assert.equal(call(),0);
  assert.deepEqual(Array.from(new Uint32Array(w.memory.buffer,result,5)),[3,78,6,72,0]);
  for(const args of [[2],[0,0],[0,8192],[1,256,6,8],[1,255,6,13],[0,1,41],[0,1,6,12],[0,1,6,13,4]])
    assert.equal(call(...args),1);
  sample[12]=100;
  assert.equal(call(),1);
  assert.deepEqual(Array.from(new Uint32Array(w.memory.buffer,result,5)),[3,78,6,72,0]);
});
