import test from 'node:test';
import assert from 'node:assert/strict';
import {tasteStore} from '../synapse/taste/store.mjs';

const day=86400000;
const rules={consent:'explicit',retain:30,minimum:3,confidence:95,agreement:75,influence:10};
const tag=i=>i.toString(16).padStart(64,'0');
const cue=i=>({id:tag(i),trials:12,confidence:95,correct:11,left:10,right:1,tone:1,dynamics:-1,width:0});

// Node does not provide IndexedDB. Model its snapshot and commit boundaries
// here, including an aborted transaction that rolls back all pending writes.
function device(){
  const db={rows:null,time:day,opens:0,abort:false};
  db.open=(name,version)=>{
    db.opens++;
    const req={result:{
      createObjectStore(table,options){
        assert.deepEqual([name,version,table,options],['mleko.synapse.taste',1,'evidence',{keyPath:'id'}]);
        db.rows=new Map();
      },
      transaction(table,mode){
        assert.deepEqual([table,mode],['evidence','readwrite']);
        const draft=structuredClone(db.rows);
        function finish(){
          if(db.abort){db.abort=false;tx.onabort();return}
          db.rows=draft;tx.oncomplete();
        }
        const tx={objectStore:()=>({
          clear(){draft.clear();queueMicrotask(finish)},
          add(record){assert.ok(!draft.has(record.id));draft.set(record.id,structuredClone(record))},
          openCursor(){
            const request={},keys=[...draft.keys()].sort();
            function visit(){
              const id=keys.shift();
              request.result=id===undefined?null:{
                value:structuredClone(draft.get(id)),
                delete:()=>draft.delete(id),
                update:row=>draft.set(id,structuredClone(row)),
                continue:()=>queueMicrotask(visit)
              };
              request.onsuccess();
              if(!request.result)finish();
            }
            queueMicrotask(visit);
            return request;
          }
        })};
        return tx;
      },
      close(){}
    },transaction:{abort(){req.aborted=true}}};
    queueMicrotask(()=>{
      if(!db.rows)req.onupgradeneeded();
      if(req.aborted)req.onerror({preventDefault(){}});else req.onsuccess();
    });
    return req;
  };
  db.openTaste=()=>tasteStore(db,()=>db.time);
  return db;
}

test('Taste stores nothing before consent, snapshots the record and returns newest first across openings',async()=>{
  const db=device(),store=db.openTaste();
  assert.equal(db.opens,0);
  assert.deepEqual(await store.read(rules),[]);
  assert.deepEqual(await store.remove(rules,tag(1)),[]);
  await store.clear();
  assert.equal(db.rows,null);
  const input=cue(1),policy={...rules};
  const result=store.add(policy,input);
  input.audio='no';input.left=0;policy.retain=1;
  const first=await result;
  assert.deepEqual(first,[{...cue(1),saved:day,expires:31*day}]);
  first[0].tone=-1;
  db.time+=1000;
  const next=db.openTaste();
  const rows=await next.add(rules,cue(2));
  assert.deepEqual(rows.map(r=>r.id),[tag(2),tag(1)]);
  assert.equal(rows[1].tone,1);
  assert.deepEqual(await next.remove(rules,tag(2)),[rows[1]]);
  assert.deepEqual(await store.read(rules),[rows[1]]);
});

test('Taste rejects extra fields, invalid counts and unsafe policies before accessing storage',async()=>{
  const db=device(),store=db.openTaste();
  for(const change of [{audio:new Float32Array(1)},{file:'song.wav'},{saved:1},{expires:123},{id:'a'},{id:'F'.repeat(64)},
    {trials:33},{trials:3},{correct:13},{confidence:89},{confidence:100},{left:-1},{right:3},{right:.5},
    {tone:2},{dynamics:false},{width:'1'},{tone:NaN}]){
    await assert.rejects(store.add(rules,{...cue(1),...change}),/evidence/);
  }
  const hidden=Object.defineProperty(cue(1),'ballots',{value:[1]});
  await assert.rejects(store.add(rules,hidden),/evidence/);
  const getter=Object.defineProperty(cue(1),'tone',{get(){throw Error('must not run')}});
  await assert.rejects(store.add(rules,getter),/evidence/);
  for(const change of [{retain:0},{retain:1.5},{retain:91},{minimum:1},{agreement:59},{confidence:100},{influence:21}]){
    await assert.rejects(store.read({...rules,...change}),/policy/);
  }
  await assert.rejects(store.remove(rules,null),/passage/);
  assert.equal(db.opens,0);
});

test('A duplicate never adds evidence or extends retention, even when the other proposal changes',async()=>{
  const db=device(),store=db.openTaste();
  await store.add(rules,cue(1));
  db.time+=day;
  await assert.rejects(store.add({...rules,retain:2},{...cue(1),tone:-1}),/already saved/);
  const [old]=await store.read({...rules,retain:90});
  assert.equal(old.tone,1);
  assert.equal(old.expires,3*day);
  db.time=old.expires;
  const [fresh]=await store.add(rules,{...cue(1),tone:-1});
  assert.equal(fresh.tone,-1);
  assert.equal(fresh.saved,db.time);
  db.time+=day;
  assert.deepEqual(await store.read({...rules,retain:1}),[]);
  assert.equal(db.rows.size,0);
});

test('Taste drops malformed or expired evidence without blocking removal or erasure',async()=>{
  const db=device(),store=db.openTaste();
  const [row]=await store.add(rules,cue(1));
  for(const [i,change] of [{filename:'secret'},{expires:0},{saved:day+1},{right:12},{expires:92*day}].entries()){
    db.rows.set(tag(i+2),{...row,id:tag(i+2),...change});
  }
  assert.deepEqual(await store.read(rules),[row]);
  assert.equal(db.rows.size,1);
  db.rows.set(tag(2),{id:tag(2)});
  assert.deepEqual(await store.remove(rules,tag(2)),[row]);
  db.rows.set(tag(3),null);
  assert.equal(await store.clear(),undefined);
  assert.equal(db.rows.size,0);
});

test('Taste refuses a 257th distinct passage and never evicts unexpired choices to make room',async()=>{
  const db=device(),store=db.openTaste();
  const [row]=await store.add(rules,cue(1));
  for(let i=2;i<=256;i++)db.rows.set(tag(i),{...row,id:tag(i)});
  await assert.rejects(store.add(rules,cue(257)),/full/);
  assert.equal(db.rows.size,256);
  assert.ok(db.rows.has(tag(1)));
  assert.equal((await store.remove(rules,tag(2))).length,255);
  assert.equal((await store.add(rules,cue(257))).length,256);
});

test('A blocked or aborted store fails closed, and a pending save cannot undo a later Clear',async()=>{
  for(const db of [null,{open(){throw Error('denied')}},{open(){const req={};queueMicrotask(()=>req.onblocked());return req}}]){
    await assert.rejects(tasteStore(db).read(rules),/unavailable/);
  }
  const db=device(),store=db.openTaste();
  db.abort=true;
  await assert.rejects(store.add(rules,cue(1)),/unavailable/);
  assert.deepEqual(await store.read(rules),[]);
  const save=store.add(rules,cue(2));
  const clear=store.clear();
  assert.equal((await save).length,1);
  await clear;
  assert.deepEqual(await store.read(rules),[]);
});

test('Off prevents reading or adding local evidence, while erasure remains available',async()=>{
  const db=device(),store=tasteStore(db,()=>db.time);
  const off={...rules,consent:'off'};
  await assert.rejects(store.read(off));
  await assert.rejects(store.add(off,cue(1)));
  assert.equal(db.opens,0);
  await store.add(rules,cue(1));
  await store.clear();
  assert.deepEqual(await store.read(rules),[]);
});
