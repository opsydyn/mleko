import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contextKernel} from '../synapse/context/kernel.mjs';
import {passageMap,schema} from '../synapse/context/map.mjs';
import {tasteKernel} from '../synapse/taste/kernel.mjs';
import {profile} from '../synapse/taste/profile.mjs';
import {tasteStore} from '../synapse/taste/store.mjs';

const bytes=readFileSync(new URL('../synapse/synapse.wasm',import.meta.url));
const native=await contextKernel(bytes),taste=await tasteKernel(bytes);
const rules={genre:'audio',section:'audio',certainty:65};
const privacy={consent:'explicit',retain:30,minimum:2,confidence:95,agreement:75,influence:10};
const blind={confidence:95,trials:12};
const song={left:new Float32Array(60000),rate:8000};
const trance={genre:'trance',genreScore:75,section:'breakdown',sectionScore:78};
const techno={...trance,genre:'techno'};
const drop={...trance,section:'drop'};
const pair={songs:[song],contexts:[trance,{...trance,sectionScore:65},techno,drop,{...drop,genreScore:64}],
  profiles:[Array.from({length:5},(_,at)=>({at,duration:1}))]};
const make=(p=rules)=>passageMap(pair,p,native);
const row=(id,tag,sign=1)=>({...tag,id,saved:10,expires:200,trials:12,confidence:95,
  correct:12,left:0,right:12,width:sign,dynamics:0,tone:0});

test('Context votes stay within one exact pair, each with its own minimum and agreement',()=>{
  const map=make(),rows=[row('a',trance),row('b',trance),row('c',techno,-1),
    row('d',drop,-1),row('e',{...drop,sectionScore:64},-1)];
  const level=(target,options=privacy)=>profile(taste,options,blind,rows,100,
    item=>map.matches(item,target)).weights.width;
  assert.equal(level(trance),10);
  assert.equal(level(techno),0);
  assert.equal(level(drop),0);
  rows.push(row('f',techno,-1));
  assert.equal(level(techno),-10);
  rows.push(row('g',trance,-1));
  assert.equal(level(trance),0);
  assert.equal(level(techno),-10);
  assert.equal(level(techno,{...privacy,consent:'off'}),0);
  assert.equal(level({...techno,genreScore:60}),0);
  assert.equal(level(null),0);
});

test('A shared excerpt must resolve fully and inherits the lower score at a seam',()=>{
  const map=make();
  assert.deepEqual(map.resolve({start:0,frames:8000}),trance);
  assert.deepEqual(map.resolve({start:4000,frames:8000}),{...trance,sectionScore:65});
  for(const [start,frames] of [[15999,2],[24000,8001],[40000,1],[39999,2],[-1,1],[1,0],[.1,1]]){
    assert.equal(map.resolve({start,frames}),null);
  }
  assert.equal(map.resolve({start:0,frames:8000,rate:44100}),null);
  assert.deepEqual(map.windows(trance),[{start:0,end:8000},{start:8000,end:16000}]);
  const fixed=make({genre:'rock',section:'bridge',certainty:100});
  assert.equal(fixed.resolve({start:39999,frames:2}),null);
  assert.equal(fixed.windows(fixed.tag(0)).at(-1).end,40000);
  const gap=passageMap({...pair,profiles:[[{at:0,duration:.9},{at:1,duration:1}]]},rules,native);
  assert.equal(gap.resolve({start:4,frames:9000}),null);
  assert.throws(()=>passageMap({...pair,profiles:[[{at:0,duration:2},{at:1,duration:1}]]},rules,native));
});

test('Manual labels and score locks override uncertainty without mutating audio evidence',()=>{
  const manual=make({...rules,genre:'manual',section:'manual'});
  assert.equal(manual.resolve({start:0,frames:8000}),null);
  manual.set(1,'genre','jazz',true);
  manual.set(1,'section','chorus');
  const chosen={genre:'jazz',section:'chorus',genreScore:100,sectionScore:100};
  assert.deepEqual(manual.tag(1),chosen);
  assert.deepEqual(manual.windows(chosen),[{start:8000,end:16000}]);
  assert.equal(manual.tag(2).genre,'jazz');
  assert.equal(manual.tag(2).section,null);
  assert.throws(()=>manual.set(1,'section','drop',true));
  assert.throws(()=>manual.set(2,'genre','trance by artist'));
  const fixed=make({...rules,genre:'jazz'});
  assert.equal(fixed.tag(0).genre,'jazz');
  assert.throws(()=>fixed.set(0,'genre','rock'));
  const audio=make();
  assert.equal(audio.ready(audio.tag(4)),false);
  audio.set(4,'genre','trance');
  assert.equal(audio.ready(audio.tag(4)),true);
  audio.set(4,'genre','');
  assert.equal(audio.tag(4).genreScore,64);
  assert.deepEqual(audio.tag(1),{...trance,sectionScore:65});
});

test('Context storage accepts only bounded labels and scores and cannot open the general Taste store',async()=>{
  const opens=[];
  const db={open(name){opens.push(name);throw Error('Blocked')}};
  const store=tasteStore(db,()=>10,schema);
  const {saved,expires,...entry}=row('a'.repeat(64),trance);
  for(const extra of [{genre:'manual'},{section:'audio'},{sectionScore:NaN},{genreScore:101},
    {name:'file.wav'},{artist:'unknown'},{genre:null}]){
    await assert.rejects(store.add(privacy,{...entry,...extra}),/Invalid/);
  }
  await assert.rejects(store.add({...privacy,consent:'off'},entry));
  await assert.rejects(tasteStore(db).add(privacy,entry));
  assert.deepEqual(opens,[]);
  await assert.rejects(store.add(privacy,entry),/unavailable/);
  assert.deepEqual(opens,['mleko.synapse.context']);
});
