import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {makeEngine} from '../src/engine.mjs';
import {createDuplexMap,createDuplexReader} from '../src/carbon-duplex.mjs';
import {createCinemaScene,createCinemaTape} from '../src/carbon-cinema.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';
import {safeguardCapture,safeguardReader} from '../src/carbon-safeguard.mjs';
import {createGesturePass} from '../src/carbon-trace.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Live.mleko').toString();
const session=createCarbonSession(engine.carbon.check,null);
const lane='ring.morph',mix='mix.position';
const targets=engine.carbon.gestureTargets(engine.carbon.check(source));
const morphId=targets.indexOf(lane),mixId=targets.indexOf(mix);
const frames=300;

function fixture(base=5){
  const anchors=Float64Array.of(
    0,0,0, 99,3.96,0, 100,0,1, 199,3.96,0, 200,0,1, 299,3.96,0, 300,0,1);
  // Two simultaneous touches on one lane and a different lane between them.
  const moves=Float64Array.of(
    0,morphId,.25, 115,morphId,.1, 115,mixId,.6, 115,morphId,.3,
    155,morphId,.75, 235,morphId,.5);
  const sync={source,anchors,moves};
  const pcm=Uint8Array.from({length:frames*6},(_,i)=>(i*31)%257);
  const take=new Blob([engine.sync.wavHeader(frames,48000),pcm],{type:'audio/wav'});
  const decks=['A','B'].map(name=>({name,file:new File([name],name+'.wav',{type:'audio/wav'}),
    loop:false,time:0,speed:1,tune:0}));
  if(base>=4){
    const rows=new Float64Array(24*3);
    for(let i=0;i<3;i++)rows.set([100*i,0,11,0,.4],24*i);
    const grids=[0,1].map(()=>({duration:10,events:[]}));
    sync.cinema={rows,grids,score:source};
    if(base===5){
      const file=new File(['old'],'Opening.wav',{type:'audio/wav'});
      Object.assign(sync.cinema,{names:['Opening','B'],files:[file,decks[1].file,decks[0].file],
        loads:[{frame:100,name:'A',deck:0,grid:grids[0]}]});
    }
  }
  return {source,volume:.7,reduced:false,manual:-1,decks,take,sync};
}

test('Perform corrections isolate one repetition on both the take and cinema clocks',()=>{
  const {sync}=fixture(),moves=sync.moves.slice(),rows=sync.cinema.rows.slice();
  const sample=createDuplexReader(engine,sync,frames),passes=sample.passes;
  const scene=createCinemaScene(sync.cinema,engine.carbon.projectionTargets);
  const shot=frame=>scene(sample(frame));
  assert.deepEqual(passes.list(),[0,1,2].map(index=>
    ({index,start:100*index,end:100*(index+1),beat:0,changes:0})));
  assert.deepEqual(passes.points(1,lane),[
    {frame:115,value:.3,curve:'hold',edited:false},
    {frame:155,value:.75,curve:'hold',edited:false}]);
  const before=Array.from({length:frames},(_,frame)=>shot(frame));
  assert(passes.put(1,100,lane,.9,'linear'));
  assert(passes.put(1,100,mix,.125));
  assert(passes.put(1,155,lane,.99));
  assert.equal(passes.info(1).changes,3);
  assert.equal(shot(100).gridIndex,2);
  assert.equal(shot(100).params[lane],.9);
  assert.equal(shot(100).sample.mix,.125);
  assert(Math.abs(shot(110).params[lane]-.5)<1e-14);
  assert.equal(shot(115).params[lane],.3);
  assert.equal(shot(115).sample.mix,.6);
  assert.equal(shot(154).params[lane],.3);
  assert.equal(shot(199).params[lane],.99);
  // Reverse seeks into the two untouched passes exercise cache eviction.
  for(let f=frames-1;f>=0;f--)if(f<100||f>=200)assert.deepEqual(shot(f),before[f]);
  assert.deepEqual(sync.moves,moves);
  assert.deepEqual(sync.cinema.rows,rows);
  assert.equal(sample(200).values[lane],.75);
  assert.equal(sample(235).values[lane],.5);
});

test('Perform history coalesces identical edits, can revert one point or a whole pass, and never rewrites the score',()=>{
  const {sync}=fixture(),sample=createDuplexReader(engine,sync,frames),passes=sample.passes;
  assert.equal(passes.canUndo,false);
  assert.equal(passes.put(0,0,lane,.88),true);
  assert.equal(passes.put(0,0,lane,.88),false);
  assert.equal(passes.revision,1);
  assert.equal(sample(0).values[lane],.88);
  assert.equal(sample(100).values[lane],.25);
  assert(passes.put(1,115,lane,.22));
  assert(passes.put(1,115,lane,.23));
  assert.equal(passes.info(1).changes,1);
  assert.equal(passes.points(1,lane)[0].edited,true);
  assert(passes.remove(1,115,lane));
  assert(!passes.remove(1,115,lane));
  assert.equal(sample(115).values[lane],.3);
  assert(passes.undo());
  assert.equal(sample(115).values[lane],.23);
  assert(passes.put(1,120,mix,.95));
  assert(passes.put(2,299,lane,.01));
  assert(passes.reset(1));
  assert(!passes.reset(1));
  assert.equal(passes.info(1).changes,0);
  assert.equal(passes.info(0).changes,1);
  assert.equal(passes.info(2).changes,1);
  assert.equal(sample(120).values[mix],.6);
  assert.equal(sample(299).values[lane],.01);
  while(passes.canUndo)assert(passes.undo());
  assert(!passes.undo());
  assert(!('layers' in sync));
  assert.equal(sync.source,source);
});

test('Hold, manual nudges and Return follow the observed mixer through recovery, export and pass edits',async()=>{
  const rate=48000,grid={duration:10,beatAt:t=>2*t};
  const tape=createCinemaTape(engine,rate,[grid,grid],['A','B']);
  const clock=createDuplexMap(engine.sync,rate,source),live=clock.liveReader(engine,tape);
  const timing={startFrame:0,corrections:[],frames,sampleRate:rate};
  const checkpoint=safeguardCapture(clock,tape);
  const recover=safeguardReader({linked:true,source,rate,names:tape.names,grids:tape.grids},engine,
    {makeMap:createDuplexMap,makeTape:createCinemaTape,makePass:createGesturePass,syntax:carbonSyntax});
  const plan=engine.carbon.check(source);
  const observe=(frame,position,direction)=>{
    const a={playing:true,beat:frame/100,energy:.5,bass:0,air:0,hit:0};
    const output=engine.carbon.frame({a,b:a,mix:position},plan);
    tape.capture(frame/rate,{...output,a,b:a,handoff:{direction}},0,0,{},false);
  };
  for(const [f,b,jump] of [[0,0],[99,1],[100,0,true],[199,1],[200,0,true],[300,1]])
    clock.point(f/rate,b,jump);
  observe(0,.34,'hold');
  assert.notEqual(live(0,timing).values[mix],.34);
  clock.move(31/rate,mixId,.92);
  observe(50,.92,'manual');
  observe(80,.24); // Return clears the live fader without writing a new gesture.
  recover.add(checkpoint(timing));
  observe(100,.2,'hold');
  clock.move(120/rate,mixId,.7);
  observe(140,.7,'manual');
  observe(150,.2);
  observe(200,.5);
  recover.add(checkpoint(timing));
  const cases=[[0,.34],[30,.34],[31,.92],[79,.92],[80,.24],[100,.2],[119,.2],
    [120,.7],[149,.7],[150,.2],[199,.2],[200,.5]];
  for(const [f,value] of cases)assert.equal(live(f,timing).shot.sample.mix,value,'live '+f);
  const sync=clock.finish(timing,tape);
  sync.cinema.score=source;
  assert.deepEqual(recover.finish(frames).sync,sync);
  function render(record){
    const read=createDuplexReader(engine,record,frames);
    const scene=createCinemaScene(record.cinema,engine.carbon.projectionTargets);
    return {read,at:frame=>scene(read(frame)).sample.mix};
  }
  const data={...fixture(),sync};
  const saved=await session.unpack(await session.pack(data));
  const {read,at}=render(saved.sync);
  for(const [f,value] of cases.toReversed())assert.equal(at(f),value,'saved '+f);
  assert.equal(read(80).values[mix],.92,'retain the original gesture in the editor');
  read.passes.put(1,115,mix,0,'linear');
  assert.equal(at(115),0);
  assert(Math.abs(at(118)-.42)<1e-14);
  assert.equal(at(120),.7);
  assert.equal(at(150),.2,'a newer raw movement ends the correction before Return');
  read.passes.put(1,120,mix,.11);
  const edited=render((await session.unpack(await session.pack(saved))).sync);
  assert.equal(edited.at(150),.11);
  assert.equal(edited.at(199),.11);
  assert.equal(edited.at(200),.5);
  edited.read.passes.reset(1);
  assert.equal(edited.at(150),.2);
});

test('Small clock corrections stay within a pass, backwards jumps split and a jump at STOP has no length',()=>{
  const rate=48000,clock=createDuplexMap(engine.sync,rate,source);
  const at=f=>f/rate;
  clock.point(at(0),0);
  clock.point(at(95),2);
  clock.point(at(100),1.99,true);
  clock.point(at(120),5,true);
  clock.point(at(150),4.875,true);
  clock.point(at(250),7,false);
  clock.point(at(300),0,true);
  clock.move(at(150),morphId,.2);
  const sync=clock.finish({startFrame:0,frames,sampleRate:rate});
  const sample=createDuplexReader(engine,sync,frames);
  assert.equal(sample.passes.count,2);
  assert.equal(sample.passes.info(1).start,150);
  assert.equal(sample.passes.info(1).end,300);
  assert.equal(sample(150).values[lane],.2);
  sample.passes.put(0,149,lane,.94);
  assert.equal(sample(150).values[lane],.2);
});

test('Invalid edits fail before replacing active take automation',()=>{
  const {sync}=fixture(),sample=createDuplexReader(engine,sync,frames),p=sample.passes;
  assert(p.put(1,120,lane,.44));
  const edits=sync.layers;
  for(const args of [[1,99,lane,.2],[1,200,lane,.2],[3,200,lane,.2],[.5,120,lane,.2],
    [1,NaN,lane,.2],[1,150.5,lane,.2],[1,120,'unknown',.2],[1,120,lane,-.1],
    [1,120,lane,1.1],[1,120,lane,NaN],[1,120,lane,.2,'bounce']]){
    assert.throws(()=>p.put(...args),RangeError);
  }
  assert.throws(()=>p.remove(2,120,lane),RangeError);
  assert.throws(()=>p.points(-1,lane),RangeError);
  assert.throws(()=>p.reset(3),RangeError);
  assert.equal(p.revision,1);
  assert.equal(sync.layers,edits);
  assert.equal(sample(120).values[lane],.44);
});

test('Late RF64 passes preserve adjacent frames beyond 32 bits and bound the undo history',()=>{
  const start=2**32+7,end=start+200;
  const anchors=Float64Array.of(0,0,0,start-1,4,0,start,0,1,end-1,4,0,end,0,1);
  const moves=Float64Array.of(0,morphId,.25);
  const sync={source,anchors,moves};
  const sample=createDuplexReader(engine,sync,end+10),p=sample.passes;
  assert.equal(p.info(1).start,start);
  for(let i=0;i<60;i++)assert(p.put(1,start+i,lane,i/60));
  assert.equal(sample(start-1).values[lane],.25);
  assert.equal(sample(start).values[lane],0);
  assert.equal(sample(start+1).values[lane],1/60);
  assert.equal(sample(end-1).values[lane],59/60);
  assert.equal(sample(end).values[lane],.25);
  for(let i=0;i<48;i++)assert(p.undo());
  assert(!p.undo());
  assert.equal(p.info(1).changes,12);
  assert.equal(sample(end-1).values[lane],11/60);
  assert.equal(sample(end).values[lane],.25);
});

async function parse(blob){
  const bytes=Buffer.from(await blob.arrayBuffer());
  const first=20+bytes.readUInt32LE(12);
  const header=JSON.parse(bytes.toString('utf8',20,first));
  const {source,anchors,moves}=header.sync;
  const layers=first+header.source.size+(source?.size??0)+anchors.size+(moves?.size??0);
  return {bytes,header,first,layers,version:bytes.readUInt32LE(8)};
}

for(const base of [3,4,5])test('Edited v'+base+' takes round-trip in v6 with exact stereo and restore the old format after reset',async()=>{
  const data=fixture(base);
  if(base===3)delete data.sync.moves;
  if(base===4)data.source+='# later edit\n';
  const original=await session.pack(data);
  assert.equal((await parse(original)).version,base);
  const sample=createDuplexReader(engine,data.sync,frames);
  assert(sample.passes.put(1,105,lane,.123456789012345,'linear'));
  assert(sample.passes.put(1,105,mix,.78));
  const packed=await session.pack(data);
  const {header,version,bytes,layers}=await parse(packed);
  assert.equal(version,6);
  assert.equal(header.sync.base,base);
  assert.equal(header.sync.layers.size,64);
  assert.equal(header.sync.layers.crc,crc32(bytes.subarray(layers,layers+64)));
  const restored=await session.unpack(packed);
  assert.deepEqual(await restored.take.arrayBuffer(),await data.take.arrayBuffer());
  assert.deepEqual(restored.sync.layers,data.sync.layers);
  assert.deepEqual(restored.sync.moves,data.sync.moves);
  assert.deepEqual(restored.sync.anchors,data.sync.anchors);
  const replay=createDuplexReader(engine,restored.sync,frames);
  for(const f of [299,200,199,115,113,105,104,100,99,0]){
    assert.deepEqual(replay(f).values,sample(f).values);
  }
  if(base===5)assert.equal(await restored.sync.cinema.files[0].text(),'old');
  assert.deepEqual(await (await session.pack(restored)).arrayBuffer(),await packed.arrayBuffer());
  assert(replay.passes.reset(1));
  assert.deepEqual(await (await session.pack(restored)).arrayBuffer(),await original.arrayBuffer());
});

test('v6 validates pass edits and detects damaged, malformed and mis-versioned payloads',async()=>{
  const data=fixture();
  const invalid=[
    [],[0,0,.2],[frames,0,0,0],[-1,0,0,0],[.5,0,.4,0],[10,21,.2,0],[10,0,NaN,0],
    [10,0,1.01,0],[10,0,.5,2],[10,0,.2,0,10,0,.3,1],[10,1,.2,0,10,0,.3,1],[11,1,.2,0,10,1,.3,1]
  ];
  for(const rows of invalid){
    data.sync.layers=Float64Array.from(rows);
    await assert.rejects(session.pack(data),/pass edits/);
    if(rows.length)assert.throws(()=>createDuplexReader(engine,data.sync,frames),RangeError);
  }
  data.sync.layers=Float64Array.of(101,morphId,.8,1);
  const packed=await session.pack(data);
  for(const mutate of [
    ({header})=>delete header.sync.layers,
    ({header})=>header.sync.base=7,
    ({header})=>header.sync.layers.size-=1,
    ({bytes,layers})=>bytes[layers+9]^=1,
    ({bytes})=>bytes.writeUInt32LE(5,8),
    ({bytes,layers,header})=>{
      bytes.writeDoubleLE(300,layers);
      header.sync.layers.crc=crc32(bytes.subarray(layers,layers+32));
    }
  ]){
    const packet=await parse(packed),{header,bytes,first}=packet;
    mutate(packet);
    const json=Buffer.from(JSON.stringify(header));
    bytes.writeUInt32LE(json.length,12);
    bytes.writeUInt32LE(crc32(json),16);
    const broken=new Blob([bytes.subarray(0,20),json,bytes.subarray(first)]);
    await assert.rejects(session.stage(broken),/pass edits|recorded layers/);
  }
});
