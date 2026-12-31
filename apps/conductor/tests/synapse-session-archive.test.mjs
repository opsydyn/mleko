import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {archive} from '../synapse/session/archive.mjs';
import {vault} from '../synapse/session/vault.mjs';

const pair='a'.repeat(64),other='b'.repeat(64);
const header={rate:48000,frames:480000,base:{hz:1500,gain:-1.25,threshold:-22,ratio:1.4,spread:99},name:'First pass'};
const gain=(frame,value)=>({key:'gain',value,frame});
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'synapse-takes-')),file=join(dir,'takes.sqlite');
  let handle=archive(dir);
  t.after(()=>{handle.close();rmSync(dir,{recursive:true,force:true})});
  const restart=()=>{handle.close();handle=archive(dir)};
  async function call(url,options){
    const {method,headers,body}=options;
    const req=Object.assign(Readable.from(body?[Buffer.from(body)]:[]),{url,method,
      headers:{host:'127.0.0.1:8784',origin:'http://127.0.0.1:8784',...headers}});
    let status,data;
    const handled=await handle(req,{writeHead:s=>status=s,end:text=>data=text});
    return handled?new Response(data,{status}):null;
  }
  t.mock.method(globalThis,'fetch',(url,options)=>{
    assert.equal(options.headers.authorization,'Bearer private-token');
    assert.equal(options.redirect,'error');
    assert.ok(!url.includes('private-token'));
    return call(url,options);
  });
  return {store:vault('private-token'),file,restart,call};
}
test('Session preserves every ordered event across paging, interruption and restart',async t=>{
  const {store,file,restart}=fixture(t);
  const id=await store.begin(pair,header);
  const events=Array.from({length:20001},(_,i)=>gain(i*10,(i%601-300)/100));
  for(let i=0;i<events.length;i+=4096)await store.append(id,i/4096,events.slice(i,i+4096));
  restart();
  assert.equal(statSync(file).mode&0o777,0o600);
  assert.deepEqual(await store.list(other),[]);
  const [partial]=await store.list(pair);
  assert.equal(partial.complete,false);
  assert.equal(partial.recordedFrames,200001);
  assert.equal(partial.blocks,5);
  assert.equal(partial.count,events.length);
  assert.deepEqual((await store.load(id)).events,events);
  await store.finish(id,250000);
  restart();
  const sealed=await store.load(id);
  assert.equal(sealed.complete,true);assert.equal(sealed.recordedFrames,250000);
  assert.deepEqual(sealed.events,events);
  const child=await store.begin(pair,{...header,parent:id,name:'Second pass'});
  assert.deepEqual((await store.list(pair)).map(x=>x.id),[child,id]);
  await store.remove(child);
  await assert.rejects(store.load(child),/not found/);
  assert.deepEqual(await store.load(id),sealed);
});
test('Take retries are idempotent and never overwrite a stored block or seal',async t=>{
  const {store}=fixture(t);
  const id=await store.begin(pair,header);
  const block=[gain(0,0),gain(5,-1)];
  await assert.rejects(store.append(id,1,block));
  await store.append(id,0,block);
  await store.append(id,0,block);
  await assert.rejects(store.append(id,0,[gain(4,2)]),/Conflicting/);
  await assert.rejects(store.append(id,1,[gain(4,2)]),/ordered/);
  await store.append(id,1,[gain(5,1)]);
  await assert.rejects(store.finish(id,5));
  await store.finish(id,6);await store.finish(id,6);
  await assert.rejects(store.finish(id,7),/sealed/);
  await assert.rejects(store.append(id,2,[gain(8,2)]),/sealed/);
  assert.deepEqual((await store.load(id)).events,[...block,gain(5,1)]);
});
test('An interrupted transaction leaves no event block ahead of its recovery cursor',async t=>{
  const {store,file,restart}=fixture(t);
  const id=await store.begin(pair,header);
  await store.append(id,0,[gain(20,1)]);
  const db=new DatabaseSync(file);
  try{
    db.exec("CREATE TRIGGER interrupt BEFORE UPDATE ON takes BEGIN SELECT RAISE(ABORT,'interrupted'); END");
    await assert.rejects(store.append(id,1,[gain(30,2)]),/unavailable/);
    db.exec('DROP TRIGGER interrupt');
  }finally{db.close()}
  restart();
  const row=await store.load(id);
  assert.equal(row.blocks,1);
  assert.equal(row.complete,false);
  assert.deepEqual(row.events,[gain(20,1)]);
  await store.append(id,1,[gain(25,3)]);
  assert.equal((await store.load(id)).count,2);
});
test('Archive rejects invalid paths, foreign writes, audio payloads and malformed automation',async t=>{
  const {store,call}=fixture(t);
  assert.equal(await call('/state',{method:'GET'}),null);
  const post={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId:pair,header})};
  assert.equal((await call('/takes/begin',{...post,headers:{...post.headers,origin:'https://invalid.example'}})).status,403);
  assert.equal((await call('/takes/begin',{...post,body:' '.repeat(262145)})).status,413);
  await assert.rejects(store.begin('../outside',header));
  await assert.rejects(store.begin(pair,{...header,audio:[1,2,3]}));
  await assert.rejects(store.begin(pair,{...header,rate:0}));
  await assert.rejects(store.begin(pair,{...header,base:{...header.base,ratio:5}}));
  await assert.rejects(store.remove('../outside'));
  const id=await store.begin(pair,header);
  for(const bad of [[],[gain(1,6.01)],[gain(1,.001)],[gain(-1,1)],[gain(header.frames,1)],[gain(3,2),gain(2,2)],
    [{key:'unsupported',value:1,frame:1}],[{...gain(1,2),audio:[1,2]}],Array(4097).fill(gain(1,1))])
    await assert.rejects(store.append(id,0,bad));
  assert.deepEqual((await store.load(id)).events,[]);
});
test('A saved Comp freezes its recipe, pins source takes and survives reopening',async t=>{
  const {store,restart}=fixture(t);
  const [a,b,master,foreign]=await Promise.all([pair,pair,pair,other].map(key=>store.begin(key,header)));
  await store.append(a,0,[gain(20,1)]);
  await store.append(b,0,[gain(42,2)]);
  await store.finish(a,header.frames);await store.finish(b,header.frames);
  await store.finish(foreign,header.frames);
  const before=await Promise.all([store.load(a),store.load(b)]);
  const recipe={version:1,sources:[a,b],hold:false,segments:[
    {start:0,end:200000,source:a,fade:0},{start:200000,end:header.frames,source:b,fade:31}
  ]};
  const commit=plan=>store.finish(master,header.frames,plan);
  for(const plan of [
    {...recipe,sources:[a,foreign]}, {...recipe,sources:[a,b,master]},
    {...recipe,sources:[a,a]}, {...recipe,segments:[]},
    {...recipe,segments:[recipe.segments[0],{...recipe.segments[1],start:199999}]},
    {...recipe,segments:[recipe.segments[0],{...recipe.segments[1],source:a}]},
    {...recipe,segments:[recipe.segments[0],{...recipe.segments[1],fade:999}]}
  ])await assert.rejects(commit(plan));
  assert.equal((await store.load(master)).complete,false);
  assert.ok((await store.list(pair)).every(row=>!row.pinned));
  await commit(recipe);
  restart();
  await commit(recipe);
  await assert.rejects(commit({...recipe,hold:true}),/sealed/);
  assert.deepEqual((await store.load(master)).recipe,recipe);
  assert.ok((await store.list(pair)).filter(row=>row.id!==master).every(row=>row.pinned));
  for(const id of [a,b])await assert.rejects(store.remove(id),/saved comp/);
  assert.deepEqual(await Promise.all([store.load(a),store.load(b)]),before);
  await store.remove(master);
  assert.ok((await store.list(pair)).every(row=>!row.pinned));
  assert.deepEqual(await Promise.all([store.load(a),store.load(b)]),before);
});

function counter(a,b,frames=header.frames){
  const lane=(source,fade)=>({source,fade});
  return {version:2,sources:[a,b],hold:false,segments:[{start:0,end:frames,lanes:{
    hz:lane(a,0),gain:lane(a,10),threshold:lane(b,20),ratio:lane(b,30),spread:lane(a,250)
  }}]};
}
test('Countertake restores independent lanes and protects a mixed-version chain transitively',async t=>{
  const {store,restart}=fixture(t);
  const [a,b,comp,master]=await Promise.all(Array.from({length:4},()=>store.begin(pair,header)));
  await store.append(a,0,[gain(0,1)]);
  await store.append(b,0,[gain(0,-1)]);
  await store.finish(a,header.frames);
  await store.finish(b,header.frames);
  const originals=await Promise.all([store.load(a),store.load(b)]);
  const plan={version:1,sources:[a,b],hold:false,segments:[
    {start:0,end:20000,source:a,fade:0},{start:20000,end:header.frames,source:b,fade:80}
  ]};
  await store.finish(comp,header.frames,plan);
  const recipe=counter(comp,b);
  await store.append(master,0,[gain(0,1),gain(20000,-1)]);
  await store.finish(master,header.frames,recipe);
  restart();
  const list=await store.list(pair);
  assert.deepEqual(list.map(row=>[row.recipeVersion,row.comp,row.pinned]),[[2,1,0],[1,1,1],[null,0,1],[null,0,1]]);
  assert.deepEqual((await store.load(comp)).recipe,plan);
  assert.deepEqual((await store.load(master)).recipe,recipe);
  await store.finish(master,header.frames,recipe);
  const changed=structuredClone(recipe);
  changed.segments[0].lanes.hz.source=b;
  await assert.rejects(store.finish(master,header.frames,changed),/sealed/);
  for(const id of [a,b,comp])await assert.rejects(store.remove(id),/saved comp/);
  await store.remove(master);
  await assert.rejects(store.remove(b),/saved comp/);
  await store.remove(comp);
  assert.deepEqual(await Promise.all([store.load(a),store.load(b)]),originals);
});
test('Countertake validates every lane, passage, clock, source and coverage before sealing',async t=>{
  const {store}=fixture(t);
  const [a,b,short,foreign,wrongRate,wrongFrames,master]=await Promise.all([
    store.begin(pair,header),store.begin(pair,header),store.begin(pair,header),store.begin(other,header),
    store.begin(pair,{...header,rate:44100}),store.begin(pair,{...header,frames:header.frames+1}),store.begin(pair,header)
  ]);
  for(const id of [a,b,foreign,wrongRate,wrongFrames])await store.finish(id,header.frames);
  await store.finish(short,header.frames-1);
  const commit=recipe=>store.finish(master,header.frames,recipe);
  for(const id of [foreign,wrongRate,wrongFrames,short,master])await assert.rejects(commit(counter(a,id)));
  for(const edit of [
    r=>r.version=3,r=>r.hold=1,r=>r.segments=[],r=>r.sources=[a,a],r=>r.segments[0].start++,
    r=>r.segments[0].end--,r=>r.segments[0].end++,r=>r.segments[0].source=b,
    r=>r.segments[0].lanes.width={source:b,fade:1},r=>r.segments[0].lanes=null,
    r=>r.segments[0].lanes.gain.source=short,r=>r.segments[0].lanes.spread.fade=251,
    r=>r.segments[0].lanes.hz.fade=-1,r=>r.segments[0].lanes.ratio.fade=.25,
    r=>r.segments[0].lanes.threshold.fade='250',r=>r.segments[0].lanes.hz.data=[],
    r=>Object.values(r.segments[0].lanes).forEach(lane=>lane.source=a)
  ]){
    const malformed=counter(a,b);
    edit(malformed);
    await assert.rejects(commit(malformed));
  }
  for(const key of Object.keys(header.base)){
    const missing=counter(a,b);
    delete missing.segments[0].lanes[key];
    await assert.rejects(commit(missing));
  }
  assert.equal((await store.load(master)).complete,false);
  assert.ok((await store.list(pair)).every(row=>!row.pinned));
  const held=counter(a,short);held.hold=true;
  await commit(held);
  assert.deepEqual((await store.load(master)).recipe,held);
});
test('Only finish accepts a 2,048-passage five-lane map, and failures roll back all references',async t=>{
  const {store,file,restart,call}=fixture(t);
  const frames=691200000;
  const [a,b,master]=await Promise.all(Array.from({length:3},()=>store.begin(pair,{...header,frames,rate:192000})));
  for(const id of [a,b])await store.finish(id,frames);
  const long=n=>{
    const recipe=counter(a,b,frames);
    recipe.segments=Array.from({length:n},(_,i)=>({
      start:Math.floor(i*frames/n),end:Math.floor((i+1)*frames/n),
      lanes:counter(i%2?a:b,i%2?b:a).segments[0].lanes
    }));
    return recipe;
  };
  const recipe=long(2048);
  const bytes=JSON.stringify({frames,recipe});
  assert.ok(bytes.length>262144);
  const post={method:'POST',headers:{'content-type':'application/json'},body:bytes};
  for(const path of ['begin',master+'/append',master+'/remove'])
    assert.equal((await call('/takes/'+path,post)).status,413);
  assert.equal((await call('/takes/'+master+'/finish',{...post,body:' '.repeat(1048577)})).status,413);
  await assert.rejects(store.finish(master,frames,long(2049)),/Invalid/);
  const trigger=new DatabaseSync(file);
  try{
    trigger.exec("CREATE TRIGGER interrupt BEFORE UPDATE ON takes BEGIN SELECT RAISE(ABORT,'interrupted'); END");
    await assert.rejects(store.finish(master,frames,recipe),/unavailable/);
    trigger.exec('DROP TRIGGER interrupt');
  }finally{trigger.close()}
  restart();
  assert.ok((await store.list(pair)).every(row=>!row.pinned&&!row.comp));
  assert.equal((await store.load(master)).complete,false);
  await store.finish(master,frames,recipe);
  assert.deepEqual((await store.load(master)).recipe,recipe);
});
