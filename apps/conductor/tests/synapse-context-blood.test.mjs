import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {contextKernel,genres,sections} from '../synapse/context/kernel.mjs';
import {tasteKernel} from '../synapse/taste/kernel.mjs';

const read=file=>readFileSync(new URL('../synapse/'+file,import.meta.url));
const bytes=read('synapse.wasm'),text=String(read('context/Context.mleko'));
const compile=await compiler(bytes,...Array(18).fill(true));
const {eligible}=await contextKernel(bytes);
const rules=compile(text,5).memory.context;
const tag={genre:'techno',section:'drop',genreScore:76,sectionScore:84};
const set=(genre,section)=>text.replace('genre audio','genre '+genre).replace('section audio','section '+section);

test('Context extends Taste without changing consent, Blindfold, or earlier dialects',async()=>{
  const prior=await compiler(bytes,...Array(17).fill(true));
  const taste=String(read('taste/Taste.mleko'));
  const plan=compile(text,5);
  assert.deepEqual(plan.memory.context,{genre:'audio',section:'audio',certainty:65});
  delete plan.memory.context;
  assert.deepEqual(plan,prior(taste,5));
  assert.throws(()=>prior(text,5),/Line /);
  assert.throws(()=>compile(taste,5),/Line /);
  const {taste:off,blindfold}=compile(text.replace('consent explicit','consent off'),5).memory;
  assert.equal(off.consent,'off');
  const {qualify,weight}=await tasteKernel(bytes);
  assert.equal(qualify(off,blindfold,12,0,12).direction,0);
  assert.equal(weight(off,0,25),0);
  for(const invalid of ['consent automatic','storage shared','reveal each','match raw','approval automatic']){
    const source=text.replace(/consent explicit|storage local|reveal complete|match loudness|approval human/g,
      token=>token.split(' ')[0]===invalid.split(' ')[0]?invalid:token);
    assert.throws(()=>compile(source,5),/Line /);
  }
});

test('Blood decodes the full selector domains and enforces whole percentages and exact, tag-free scope',()=>{
  assert.deepEqual(genres,['trance','techno','metal','house','ambient','acoustic','jazz',
    'rock','pop','classical','hiphop','drumandbass','electronic','other']);
  assert.deepEqual(sections,['intro','buildup','drop','breakdown','verse','chorus','bridge','outro','cue']);
  for(const genre of ['manual','audio',...genres])for(const section of ['manual','audio',...sections])
    assert.deepEqual(compile(set(genre,section),5).memory.context,{genre,section,certainty:65});
  for(const n of [50,65,100])
    assert.equal(compile(text.replace('certainty 65','certainty '+n),5).memory.context.certainty,n);
  for(const bad of ['-1','49','101','60.5','100 ms',''])
    assert.throws(()=>compile(text.replace('certainty 65','certainty '+bad),5),/Line /);
  const block=text.match(/context\s*\{[^}]*\}/)[0];
  for(const [field,value] of [['genre audio','genre breakdown'],['section audio','section trance'],
    ['genre audio','genre audio genre manual'],['section audio','section unknown'],
    ['scope exact','scope global'],['scope exact',''],['metadata off','metadata on'],['metadata off',''],
    [block,block+' '+block]])assert.throws(()=>compile(text.replace(field,value),5),/Line /);
  assert.deepEqual(compile(text,5).memory.context,rules);
});

test('Every resolved genre and section pair remains isolated, including other and cue',()=>{
  const all=genres.flatMap(genre=>sections.map(section=>({...tag,genre,section})));
  for(const a of all)for(const b of all)assert.equal(eligible(rules,a,b),a===b);
  for(const key of ['genre','section'])for(const value of ['audio','manual','',undefined,null,0,'unresolved']){
    assert.equal(eligible(rules,{...tag,[key]:value},tag),false);
    assert.equal(eligible(rules,tag,{...tag,[key]:value}),false);
  }
  assert.equal(eligible(rules,null,tag),false);
  assert.equal(eligible(rules,tag,undefined),false);
});

test('The gate checks both original and current certainties, including stricter reclassification',()=>{
  for(const key of ['genreScore','sectionScore']){
    for(let n=0;n<=100;n++){
      const x={...tag,[key]:n};
      assert.equal(eligible(rules,x,tag),n>=65);
      assert.equal(eligible(rules,tag,x),n>=65);
    }
    for(const n of [-1,64.999,71.5,101,2**32+90,NaN,Infinity,'80',null,undefined]){
      assert.equal(eligible(rules,{...tag,[key]:n},tag),false);
      assert.equal(eligible(rules,tag,{...tag,[key]:n}),false);
    }
  }
  const locked={...tag,genreScore:100,sectionScore:100};
  assert.equal(eligible({...rules,certainty:100},locked,locked),true);
  assert.equal(eligible({...rules,certainty:77},tag,locked),false);
  assert.equal(eligible({...rules,certainty:77},locked,tag),false);
  for(const policy of [undefined,null,{}, {...rules,genre:'drop'},{...rules,section:'metal'},
    ...[49,101,52.5,NaN,2**32+50,'65'].map(certainty=>({...rules,certainty}))])
    assert.throws(()=>eligible(policy,tag,tag),/policy/);
});

test('Manual or fixed targets need a confirmed score on that axis only, leaving historical certainty intact',()=>{
  for(const key of ['genre','section']){
    const confirmed={...tag,[key+'Score']:100};
    const other=key==='genre'?'trance':'breakdown';
    for(const mode of ['manual',tag[key]]){
      const policy={...rules,[key]:mode};
      assert.equal(eligible(policy,tag,tag),false);
      assert.equal(eligible(policy,tag,confirmed),true);
      assert.equal(eligible(policy,confirmed,tag),false);
      assert.equal(eligible(policy,{...tag,[key+'Score']:64},confirmed),false);
      assert.equal(eligible(rules,confirmed,tag),true);
    }
    assert.equal(eligible({...rules,[key]:other},confirmed,confirmed),false);
  }
});

test('Native Context rejects short policies and invalid direct ABI requests without host assistance',async()=>{
  const {instance:{exports:w}}=await WebAssembly.instantiate(bytes,{});
  w.__wasm_call_ctors?.();
  const ptr=w.blood_alloc(11*4,16),words=new Uint32Array(w.memory.buffer,ptr,11);
  const valid=[0,0,65,2,2,65,65,2,2,65,65];
  const check=(ruleSize=3,tagSize=4,targetSize=4)=>w.mleko_context_eligible(ptr,ruleSize,ptr+12,tagSize,ptr+28,targetSize);
  words.set(valid);
  assert.equal(check(),1);
  for(const sizes of [[2],[4],[3,3],[3,5],[3,4,3],[3,4,5]])assert.equal(check(...sizes),0);
  for(const [i,x] of [[0,16],[1,11],[2,49],[2,101],[3,1],[4,1],[5,101],[6,64],[7,0],[8,0],[9,64],[10,101]]){
    words.set(valid);words[i]=x;assert.equal(check(),0);
  }
  for(const [i,x] of [[3,0],[3,1],[3,16],[4,0],[4,1],[4,11]]){
    words.set(valid);words[i]=words[i+4]=x;assert.equal(check(),0);
  }
  const policy=w.blood_alloc(81*4,16),message=w.blood_alloc(256,16);
  assert.equal(w.mleko_context_compile(0,0,policy,80,message,256),1);
  assert.equal(w.mleko_context_compile(0,0,policy,81,message,90),1);
});
