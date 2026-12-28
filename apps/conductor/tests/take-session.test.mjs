import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';

const file=path=>readFileSync(new URL('../'+path,import.meta.url));
const {carbon}=await makeEngine(file('dist/mleko.wasm'),{events:[],kicks:[]});
const source=file('Cue.mleko').toString().replace('score "Cue"','score "Écoute"').replaceAll('\n','\r\n');
const session=createCarbonSession(carbon.check,null);
const bytes=async blob=>new Uint8Array(await blob.arrayBuffer());
const basic=()=>({
  source,decks:[
    {name:'Night Current',file:null,time:11.125,speed:.7,tune:-6,loop:true},
    {name:'Last Ride',file:null,time:9.9,speed:1.5,tune:5.321,loop:false}
  ],volume:0,manual:-1,reduced:true,take:null,
});
function take(frames=1200,rate=48000){
  const wav=new Uint8Array(44+frames*6),v=new DataView(wav.buffer);
  const tag=(i,s)=>wav.set(new TextEncoder().encode(s),i);
  const put=(i,n)=>v.setUint32(i,n,true),short=(i,n)=>v.setUint16(i,n,true);
  tag(0,'RIFF');put(4,wav.length-8);tag(8,'WAVEfmt ');put(16,16);
  short(20,1);short(22,2);put(24,rate);put(28,rate*6);short(32,6);short(34,24);
  tag(36,'data');put(40,wav.length-44);
  for(let i=44;i<wav.length;i++)wav[i]=i%251;
  return new Blob([wav],{type:'audio/wav'});
}
function tracks(){
  const data=basic();
  data.source=file('StemRelay.mleko').toString();
  data.manual=.832;
  data.previous=.356;
  data.handoff={leader:33.1,follower:40,elapsed:2.89,landed:false};
  data.decks[0].file=new File(['123456789'],'A 🎚.flac',{type:'audio/flac'});
  data.decks[0].name='A 🎚';
  data.decks[1].file=take(190000);
  data.take=take(2000,44100);
  return data;
}
test('Bundled decks only retain the checked score and mixer state, including CRLF and Unicode',async()=>{
  const input=basic();
  const blob=await session.pack({...input,phones:{mode:'four'},playing:true});
  assert.ok(blob.size<20000);
  assert.equal(blob.type,'application/x-mleko-session');
  assert.deepEqual(await session.unpack(blob),{...input,previous:.72,phase:null,handoff:null,takeInfo:null});
  const struck=await session.unpack(await session.pack({...input,phase:'strike'}));
  assert.equal(struck.phase,'strike');
});
test('Session round trip preserves both source files, exact WAV bytes and a handoff pair',async()=>{
  const input=tracks();
  const blob=await session.pack(input),header=new DataView(await blob.slice(0,20).arrayBuffer());
  const json=JSON.parse(await blob.slice(20,20+header.getUint32(12,true)).text());
  assert.equal(json.decks[0].file.crc,0xcbf43926);
  const out=await session.unpack(blob);
  assert.equal(out.source,input.source);
  assert.deepEqual(out.handoff,input.handoff);
  assert.equal(out.decks[0].name,input.decks[0].name);
  assert.equal(out.decks[0].file.name,input.decks[0].file.name);
  assert.equal(out.decks[0].file.type,'audio/flac');
  assert.equal(out.manual,input.manual);
  assert.equal(out.previous,input.previous);
  assert.deepEqual(out.takeInfo,{sampleRate:44100,frames:2000,seconds:2000/44100,format:'RIFF'});
  for(const i of [0,1])assert.deepEqual(await bytes(out.decks[i].file),await bytes(input.decks[i].file));
  assert.deepEqual(await bytes(out.take),await bytes(input.take));
  assert.deepEqual(await bytes(await session.pack(out)),await bytes(blob));
});
test('Damage to header, version, either source, take, trailing bytes or truncation is rejected',async()=>{
  const blob=await session.pack(tracks()),data=await bytes(blob);
  const end=20+new DataView(data.buffer).getUint32(12,true);
  for(const i of [0,8,13,15,16,end-1,end+1,end+10,end+1048671,blob.size-1]){
    const corrupt=data.slice();corrupt[i]^=0x11;
    await assert.rejects(session.unpack(new Blob([corrupt])));
  }
  for(const short of [0,1,20,21,blob.size-1])await assert.rejects(session.unpack(blob.slice(0,short)));
  await assert.rejects(session.unpack(new Blob([blob,'!'])),/Unexpected/);
});
test('A valid container still requires a valid Blood score and safe transport values',async()=>{
  const unchecked=createCarbonSession(()=>({ok:true,kind:'carbon'}));
  const invalid=await unchecked.pack({...basic(),source:source.replace('pad: 1','pad: 99')});
  const active=carbon.compile(source);
  await assert.rejects(session.unpack(invalid));
  assert.equal(carbon.current,active);
  for(const patch of [{volume:-.1},{previous:Infinity},{manual:-.5},{manual:1.1},{reduced:1},
    {handoff:{leader:0,follower:1,elapsed:-1,landed:true}},{phase:'unknown'},{decks:[]},
    {decks:new Array(2)},{take:'file:/tmp/media'},{source:'x'.repeat(16386)}])
    await assert.rejects(session.pack({...basic(),...patch}));
  for(const patch of [{name:'../clip'},{name:'\u0000'},{name:' '},{time:NaN},{speed:.6},{speed:1.51},
    {tune:6.1},{loop:'false'},{file:new Blob()},{file:new File(['x'],'../clip.wav')}]){
    const data=basic();Object.assign(data.decks[1],patch);
    await assert.rejects(session.pack(data));
  }
});
test('Rejects invalid WAV format and frame counts even when the body is otherwise readable',async()=>{
  const original=await bytes(take());
  for(const offset of [0,4,8,16,20,22,24,28,32,34,36,40]){
    const data=original.slice();data[offset]^=0x80;
    await assert.rejects(session.pack({...basic(),take:new Blob([data])}),/PCM/);
  }
  await assert.rejects(session.pack({...basic(),take:take(0)}));
  for(const rate of [8000,44100,48000,96000,192000]){
    const value=await session.unpack(await session.pack({...basic(),take:take(128,rate)}));
    assert.equal(value.takeInfo.sampleRate,rate);
  }
});
test('Unavailable local storage never blocks a portable export or score recall',async()=>{
  const blob=await session.pack(basic());
  for(const call of ['save','load','info','clear'])await assert.rejects(session[call](blob),/storage is unavailable/);
  assert.equal((await session.unpack(blob)).source,source);
});
