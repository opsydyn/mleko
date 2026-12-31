import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {createCarbonSession} from '../src/carbon-session.mjs';
import {makeEngine} from '../src/engine.mjs';

const MiB=1024*1024;
const {carbon}=await makeEngine(readFileSync(new URL('../dist/mleko.wasm',import.meta.url)),{events:[],kicks:[]});
const trace=readFileSync(new URL('../Trace.mleko',import.meta.url),'utf8');
const session=createCarbonSession(carbon.check,null);
function performance(){
  const rows=Array.from({length:40000},(_,i)=>
    '    gesture(mix.position, '+i/64+'beat, '+((i%997)+1)/998+', linear)').join('\n');
  const raw='\ufeff'+trace.replace(/(?:    gesture\(mix\.position, [^\n]+\n)+/,
    rows+'\n    gesture(mix.position, 625beat, 0.12345678901234566, release)\n').replaceAll('\n','\r\n');
  // Split a multibyte character between the first two checksum slices.
  const at=raw.lastIndexOf('\n',MiB-128)+1;
  const before=raw.slice(0,at);
  return before+'#'.padEnd(MiB-1-Buffer.byteLength(before))+'🎚\r\n'+raw.slice(at);
}
const source=performance();
function input(score=source){
  return {source:score,manual:-1,volume:.75,reduced:false,take:null,decks:['A','B'].map((name,i)=>({
    name,file:new File(['audio '+name],name+'.flac',{type:'audio/flac'}),loop:false,time:i,speed:1,tune:0
  }))};
}
async function inspect(blob){
  const prefix=new DataView(await blob.slice(0,20).arrayBuffer()),end=20+prefix.getUint32(12,true);
  const header=JSON.parse(await blob.slice(20,end).text());
  return {version:prefix.getUint32(8,true),header,end};
}
test('Longplay keeps exact decimal gestures, BOM, Unicode and CRLF outside the metadata',async()=>{
  const blob=await session.pack(input());
  const {version,header,end}=await inspect(blob);
  assert.equal(version,2);
  assert.ok(end<1024);
  const utf8=Buffer.from(source);
  assert.ok(utf8.length>2*MiB);
  assert.deepEqual(header.source,{size:utf8.length,crc:crc32(utf8)});
  assert.ok(utf8.equals(new Uint8Array(await blob.slice(end,end+utf8.length).arrayBuffer())));
  const active=carbon.compile(trace);
  const {data,plan}=await session.stage(blob);
  assert.equal(carbon.current,active);
  assert.equal(data.source,source);
  assert.equal(plan.gestures.length,40013);
  assert.equal(plan.gestures[40000].value,0.12345678901234566);
  for(const i of [0,127,128,39999,1024]){
    assert.equal(carbon.gestureFrame(plan,i/64)['mix.position'],((i%997)+1)/998);
  }
  for(const d of data.decks){
    assert.equal(d.file.name,d.name+'.flac');
    assert.equal(await d.file.text(),'audio '+d.name);
  }
  const repacked=await session.pack(data);
  assert.ok(Buffer.from(await blob.arrayBuffer()).equals(new Uint8Array(await repacked.arrayBuffer())));
});

test('Small scores remain v1 and readers reject unsupported versions and mismatched layouts',async()=>{
  const compact=await session.pack(input(trace)),{version,header}=await inspect(compact);
  assert.equal(version,1);
  assert.equal(header.source,trace);
  assert.equal((await session.unpack(compact)).source,trace);
  const changed=v=>new Blob([compact.slice(0,8),new Uint8Array([v]),compact.slice(9)]);
  await assert.rejects(session.unpack(changed(2)),/score attachment/);
  await assert.rejects(session.unpack(changed(3)),/version/);
});

test('A damaged, truncated, oversized or invalid score cannot pass session staging',async()=>{
  const blob=await session.pack(input()),{end,header}=await inspect(blob);
  const bodyEnd=end+header.source.size;
  const damaged=at=>new Blob([blob.slice(0,at),'!',blob.slice(at+1)]);
  for(const i of [end+15,end+MiB+100,bodyEnd-3])
    await assert.rejects(session.unpack(damaged(i)),/Damaged session score/);
  await assert.rejects(session.unpack(blob.slice(0,bodyEnd-1)),/score attachment/);
  await assert.rejects(session.unpack(damaged(bodyEnd)),/Damaged session audio/);
  await assert.rejects(session.unpack(new Blob([blob,'!'])),/Unexpected bytes/);
  await assert.rejects(session.pack(input('x'.repeat(64*MiB+1))),/64 MiB/);
  await assert.rejects(session.pack(input(source+'\ud800')),/Unicode/);
  const invalid=input(source.replace('625beat, 0.12345678901234566','625beat, 2'));
  const unchecked=createCarbonSession(()=>({ok:true,kind:'carbon'}));
  await assert.rejects(session.unpack(await unchecked.pack(invalid)),/gesture/i);
  await assert.rejects(session.pack(invalid),/gesture/i);
});

test('Even a matching checksum cannot turn malformed UTF-8 into a different score',async()=>{
  const body=Buffer.concat([Buffer.from(trace+'\n# '),Buffer.from([0xf0,0x9f,0x8e])]);
  const inputData=input({size:body.length,crc:crc32(body)});
  for(const deck of inputData.decks)deck.file=null;
  const header=Buffer.from(JSON.stringify(inputData)),prefix=Buffer.alloc(20);
  prefix.write('MLEKOSES');
  prefix.writeUInt32LE(2,8);
  prefix.writeUInt32LE(header.length,12);
  prefix.writeUInt32LE(crc32(header),16);
  await assert.rejects(session.unpack(new Blob([prefix,header,body])),/invalid UTF-8/);
});

test('Reopening the local slot recovers every gesture after an interrupted replacement',async()=>{
  // Model the object store boundary in Node. Browser tests cover IndexedDB itself.
  const rows=new Map();
  const db={open(name){
    const req={result:{close(){},transaction(){
      const tx={objectStore:()=>({
        put(row){rows.set(name,structuredClone(row));return {};},
        get(){return {result:structuredClone(rows.get(name))};},
        delete(){rows.delete(name);return {};}
      })};
      queueMicrotask(()=>tx.oncomplete());
      return tx;
    }}};
    queueMicrotask(()=>req.onsuccess());
    return req;
  }};
  const open=()=>createCarbonSession(carbon.check,db,'mleko.conductor.longplay');
  const first=open(),blob=await first.pack(input());
  await first.save(blob);
  const second=open();
  assert.equal((await second.info()).size,blob.size);
  await assert.rejects(second.save(blob.slice(0,MiB)),/score attachment/);
  assert.equal((await second.unpack(await second.load())).source,source);
  await second.clear();
  assert.equal(await first.load(),null);
});
