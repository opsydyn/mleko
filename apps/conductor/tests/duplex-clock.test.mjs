import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createDuplexMap,createDuplexReader,createDuplexPlayback} from '../src/carbon-duplex.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Longplay.mleko').toString();
const clock=engine.sync,rate=48000;
const timeline=()=>createDuplexMap(clock,rate,source);
const capture=(map,startFrame,frames,corrections=[])=>map.finish({sampleRate:rate,startFrame,frames,corrections});
const position=(record,frames)=>clock.timeline(record.anchors,frames);

test('Corrections skip or repeat source frames without stretching the preceding recording',()=>{
  const map=timeline();
  map.point(0,0);
  map.point(2048/rate,256);
  const start=1000,count=96;
  // At local frame 32 the device advances four extra frames. At 64 it
  // backs up four. A gesture in a skipped interval lands on the last
  // delivered sample. A repeated timestamp maps to the newer interval.
  const corrections=[{at:1036,offset:32},{at:1064,offset:64}];
  for(const [t,value] of [[1095,.9],[1032,.1],[1034,.2],[1036,.3],[1063,.4],
                          [1064,.5],[1065,.6],[1096,.8],[999,.7]])map.move(t/rate,0,value);
  const saved=capture(map,start,count,corrections),beat=position(saved,count);
  assert.deepEqual([...saved.moves],[
    31,0,.1,31,0,.2,32,0,.3,59,0,.4,64,0,.5,65,0,.6,95,0,.9
  ]);
  assert.deepEqual([...saved.anchors],[
    0,1000/8,0,31,1031/8,0,32,1036/8,1,
    63,1067/8,0,64,1064/8,1,96,1096/8,0
  ]);
  for(let f=count;f>=0;f--)assert.equal(beat(f),(start+f+(f>=32&&f<64?4:0))/8);
  assert.equal(beat(31.99),1031/8);
  assert.equal(beat(63.99),1067/8);
  const replay=createDuplexReader(engine,saved,count);
  assert.equal(replay(31).values['mix.position'],.2);
  assert.equal(replay(60).values['mix.position'],.4);
  assert.equal(replay(64).values['mix.position'],.5);
});

test('Clock edits replace projected rows, clip exactly to capture bounds and preserve jumps',()=>{
  const map=timeline();
  map.point(100/rate,1);
  map.point(500/rate,5);
  map.point(700/rate,7);
  map.point(900/rate,9);
  // A new seek supersedes a queued future and a second seek replaces the
  // projected anchor at exactly the same timestamp.
  map.point(600/rate,100,true);
  map.point(600/rate,32,true);
  map.point(800/rate,34);
  map.point(1000/rate,12,true);
  map.point(1200/rate,14);
  for(const f of [249,250,1099,1100,1101])map.move(f/rate,1,.25);
  const result=capture(map,250,850),at=position(result,850);
  assert.deepEqual([...result.anchors],[0,2.5,0,250,5,0,350,32,1,550,34,0,750,12,1,850,13,0]);
  assert.deepEqual([...result.moves],[0,1,.25,849,1,.25]);
  assert.equal(at(349.99),5);
  assert.equal(at(350),32);
  assert.equal(at(749.99),34);
  assert.equal(at(750),12);
  assert.equal(at(800),12.5);
  assert.equal(at(850),13);
  assert.throws(()=>capture(timeline(),0,1),/clock/);
  assert.throws(()=>capture(map,0,0),/clock/);
  assert.throws(()=>map.finish({startFrame:0,frames:128,sampleRate:44100}),/clock/);
});

test('Repeated beats during pause and loop replay have distinct sample-timed controller levels',()=>{
  const map=timeline();
  for(const [frame,beat,jump] of [[0,4],[100,8],[300,8],[400,12],[401,4,true],[501,8]])
    map.point(frame/rate,beat,jump);
  for(const [frame,value] of [[100,.1],[199,.2],[200,.3],[400,.4],[500,.5]])map.move(frame/rate,0,value);
  const replay=createDuplexReader(engine,capture(map,0,502),502);
  for(const [frame,value] of [[501,.5],[199,.2],[200,.3],[100,.1],[300,.3]]){
    assert.equal(replay(frame).beat,8);
    assert.equal(replay(frame).values['mix.position'],value);
  }
  assert.equal(replay(400).beat,12);
  assert.equal(replay(401).beat,4);
  assert.equal(replay(401).values['mix.position'],.4);
  assert.equal(replay(0).values['mix.position'],.18);
});

test('Held controls seed the exact first recorded frame and yield to later or simultaneous touches',()=>{
  const map=timeline();
  map.point(0,0);
  map.point(1024/rate,2);
  map.initial(0,64/127);
  map.initial(1,.75);
  map.move(500/rate,0,.125);
  map.move(512/rate,1,.875);
  map.move(513/rate,0,.625);
  const saved=capture(map,512,256),replay=createDuplexReader(engine,saved,256);
  assert.equal(replay(0).values['mix.position'],64/127);
  assert.equal(replay(0).values['mix.volume'],.875);
  assert.equal(replay(1).values['mix.position'],.625);
  assert.equal(replay(255).values['mix.volume'],.875);
});

// Simulate the Web Audio nodes and range reads only. The reader decodes
// real signed PCM24 triples and schedules all starts on the device clock.
function playback(t,{frames,start,short=false}){
  const header=clock.wavHeader(frames,rate).length,requests=[],nodes=[],ended=[];
  const master={};
  const context={
    currentTime:101.75,
    async resume(){},
    createBuffer(channels,length,hz){
      assert.equal(channels,2);assert.equal(hz,rate);
      const data=[new Float32Array(length),new Float32Array(length)];
      return {data,length,getChannelData:i=>data[i]};
    },
    createBufferSource(){
      const node={connect(dest){assert.equal(dest,master);},disconnect(){this.disconnected=true;},
        start(time){this.when=time;nodes.push(this);},stop(){this.stopped=true;}};
      return node;
    }
  };
  const blob={size:header+frames*6,slice(first,last){
    assert(first>=header&&last<=this.size);
    assert((last-first)%6===0&&last-first<=6*rate/2);
    requests.push([first,last]);
    return {async arrayBuffer(){
      const data=new Uint8Array(last-first);
      data.set([255,255,127,0,0,128]);
      data.set([1,0,0,255,255,255],data.length-6);
      return short?data.buffer.slice(0,-1):data.buffer;
    }};
  }};
  const player=createDuplexPlayback(context,master,clock,{blob,frames,sampleRate:rate},e=>ended.push(e));
  t.after(()=>player.stop());
  return {player,context,requests,nodes,ended,header,start};
}

for(const [format,start] of [['RIFF',700000000],['RF64',2**32+32769]]){
  test(format+' seeks by absolute frame, decodes signed stereo and schedules the final short window',async t=>{
    const frames=start+rate+17;
    const {player,context,requests,nodes,ended,header}=playback(t,{frames,start});
    assert.equal(header,format==='RIFF'?44:80);
    await player.play(start);
    assert.equal(player.frame(),start);
    assert.equal(player.queued,3);
    const launch=context.currentTime+.065;
    for(const [i,node] of nodes.entries()){
      const first=header+(start+i*rate/2)*6,last=Math.min(first+rate*3,header+frames*6);
      assert.deepEqual(requests[i],[first,last]);
      assert.equal(node.when,launch+i/2);
      assert.equal(node.buffer.length,(last-first)/6);
      const [left,right]=node.buffer.data;
      assert.equal(left[0],8388607/8388608);
      assert.equal(right[0],-1);
      assert.equal(left.at(-1),1/8388608);
      assert.equal(right.at(-1),-1/8388608);
    }
    context.currentTime=launch+(rate+16)/rate;
    assert.equal(player.frame(),frames-1);
    nodes[0].onended();nodes[1].onended();
    assert.equal(player.queued,1);assert.equal(ended.length,0);
    context.currentTime=launch+2;
    assert.equal(player.frame(),frames);
    nodes[2].onended();
    assert.equal(player.queued,0);assert.deepEqual(ended,[undefined]);
    assert(nodes.every(n=>n.disconnected));
  });
}

test('Long previews bound reads to two seconds and refuse truncated PCM',async t=>{
  const frames=2**32+rate*60,start=2**32+41;
  const {player,requests,nodes}=playback(t,{frames,start});
  await player.play(start);
  assert.equal(player.queued,4);
  assert.equal(requests.length,4);
  assert.equal(requests[3][1]-requests[0][0],rate*2*6);
  player.stop();player.stop();
  assert(nodes.every(n=>n.stopped&&n.disconnected));
  const short=playback(t,{frames,start,short:true});
  await assert.rejects(short.player.play(start),/Incomplete stereo recording/);
  assert.equal(short.nodes.length,0);
});
