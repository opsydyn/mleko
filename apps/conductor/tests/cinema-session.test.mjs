import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const session=createCarbonSession(engine.carbon.check,null);
const before=read('Duplex.mleko').toString(),edited=before+'# An edit after recording\n';
const recorded='\ufeff'+before.replaceAll('\n','\r\n')+'# Préservé 🎛\r\n';
function capture(n=3,sections=4){
  const frames=n*2;
  const take=new Blob([engine.sync.wavHeader(frames,48000),new Uint8Array(frames*6)],{type:'audio/wav'});
  const rows=new Float64Array(24*n);
  for(let i=0;i<n;i++){
    rows.set([i*2,i%9===3?1e6:i/17,i%32,i%2],i*24);
    for(let j=4;j<24;j++)rows[i*24+j]=j>=13&&(i+j)%2?-1:(i+j)%127/126;
  }
  rows[6]=Number.MIN_VALUE;
  const events=Array.from({length:sections},(_,i)=>({
    kind:['flow','buildup','drop','breakdown'][i%4],time:i,end:i+1,confidence:i%7/6
  }));
  const grids=[{duration:sections,events},{duration:0,events:[]}];
  return {source:edited,manual:-1,volume:.83,reduced:false,take,
    decks:['A','B'].map(name=>({name,file:new File([name],name+'.wav',{type:'audio/wav'}),
      loop:false,time:0,speed:1,tune:0})),
    sync:{source:before,anchors:Float64Array.of(0,0,0,frames,4,0),
      moves:Float64Array.of(1,2,.35,1,2,.65,frames-1,20,.44),cinema:{score:recorded,rows,grids}}};
}
async function parse(blob){
  const prefix=Buffer.from(await blob.slice(0,20).arrayBuffer());
  const first=20+prefix.readUInt32LE(12);
  const header=JSON.parse(await blob.slice(20,first).text());
  const {source,anchors,moves,cinema}=header.sync;
  const start=first+header.source.size+(source?.size??0)+anchors.size+(moves?.size??0);
  const rows=start+(cinema.score.size??0),grids=rows+cinema.rows.size;
  return {prefix,header,first,start,rows,grids};
}
async function patch(blob,edit){
  const meta=await parse(blob),{header,prefix,first}=meta;
  const bytes=Buffer.from(await blob.arrayBuffer());
  edit(meta,bytes,header.sync.cinema);
  const json=Buffer.from(JSON.stringify(header));
  prefix.writeUInt32LE(json.length,12);
  prefix.writeUInt32LE(crc32(json),16);
  return new Blob([prefix,json,bytes.subarray(first)]);
}

test('Cinema v4 stores distinct scores, scene rows and large grid JSON outside the header',async()=>{
  const input=capture(15601,3000);
  const active=engine.compile(before);
  const blob=await session.pack(input);
  const {prefix,header,first,start,rows,grids}=await parse(blob);
  assert.equal(prefix.readUInt32LE(8),4);
  assert(first<4096);
  assert(header.sync.cinema.grids.size>128*1024);
  assert(header.sync.cinema.rows.size>2*1024*1024);
  assert.equal(header.sync.cinema.score.size,Buffer.byteLength(recorded));
  const raw=Buffer.from(await blob.arrayBuffer());
  assert.equal(raw.toString('utf8',start,rows),recorded);
  assert.equal(raw.readDoubleLE(rows+6*8),Number.MIN_VALUE);
  assert.equal(raw.readDoubleLE(rows+25*8),1/17);
  assert.equal(crc32(raw.subarray(rows,grids)),header.sync.cinema.rows.crc);
  const end=grids+header.sync.cinema.grids.size;
  assert.equal(crc32(raw.subarray(grids,end)),header.sync.cinema.grids.crc);
  assert.equal(raw.toString('utf8',end,end+2),'AB');
  const {data}=await session.stage(blob);
  assert.equal(engine.carbon.current,active);
  assert.deepEqual(data.sync,input.sync);
  assert.equal(data.source,edited);
  assert.deepEqual(await data.take.arrayBuffer(),await input.take.arrayBuffer());
  assert.deepEqual(await (await session.pack(data)).arrayBuffer(),await blob.arrayBuffer());
});

test('v4 reuses identical scores with and without a chronological movement stream',async()=>{
  for(const ref of ['source','sync']){
    const data=capture();
    data.sync.cinema.score=ref==='source'?data.source:data.sync.source;
    if(ref==='source')delete data.sync.moves;
    const blob=await session.pack(data);
    const {header,start,rows}=await parse(blob);
    assert.equal(start,rows);
    assert.equal(header.sync.cinema.score,ref);
    assert.deepEqual((await session.unpack(blob)).sync,data.sync);
  }
});

test('Cinema rejects damaged attachments and version changes before publishing a session',async()=>{
  const active=engine.compile(before),blob=await session.pack(capture());
  const {start,rows,grids}=await parse(blob);
  for(const [at,why] of [[start+8,/score/],[rows+11,/scenes/],[grids+2,/grids/]]){
    const damaged=new Blob([blob.slice(0,at),'!',blob.slice(at+1)]);
    await assert.rejects(session.stage(damaged),why);
  }
  for(const change of [
    ({prefix})=>prefix.writeUInt32LE(3,8),
    ({header})=>delete header.sync.cinema,
    ({header})=>header.sync.cinema.score='unknown',
    ({header})=>header.sync.cinema.grids.size=0,
    ({header})=>header.sync.cinema.rows.size-=8,
    (meta,bytes,c)=>{
      bytes.writeDoubleLE(0,rows+24*8);
      c.rows.crc=crc32(bytes.subarray(rows,grids));
    },
    (meta,bytes,c)=>{
      bytes.write('rise',bytes.indexOf('flow',grids));
      c.grids.crc=crc32(bytes.subarray(grids,grids+c.grids.size));
    },
    (meta,bytes,c)=>{
      bytes.fill(32,start,rows);
      c.score.crc=crc32(bytes.subarray(start,rows));
    }
  ])await assert.rejects(session.stage(await patch(blob,change)));
  assert.equal(engine.carbon.current,active);
});

test('Cinema checks each of the 24 scene columns and every section before writing',async()=>{
  const input=capture();
  const bad=async change=>{
    const next=structuredClone(input.sync.cinema);
    change(next);
    await assert.rejects(session.pack({...input,sync:{...input.sync,cinema:next}}));
  };
  for(const [i,value] of [[0,1],[24,0],[24,.25],[48,6],[48,1],[1,-.01],[1,1000001],
                          [2,32],[2,.1],[3,2],[3,-1],[3,.2],[13,-.5],[23,1.01]]){
    await bad(c=>c.rows[i]=value);
  }
  for(let j=4;j<24;j++)await bad(c=>c.rows[j]=j<13?-1:NaN);
  for(const change of [
    c=>c.rows=new Float64Array(0),c=>c.rows=c.rows.subarray(1),c=>c.rows=Array.from(c.rows),
    c=>c.score='invalid score',c=>c.score='\ud800',c=>c.grids.pop(),c=>c.grids[0].duration=1000001,
    c=>c.grids[1].events=null,c=>c.grids[1].events.length=1,
    c=>c.grids[0].events[0].kind='unknown',c=>c.grids[0].events[0].confidence=1.01,
    c=>c.grids[0].events[0].time=-1,c=>c.grids[0].events[0].end=Infinity
  ])await bad(change);
});
