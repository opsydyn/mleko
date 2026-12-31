import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {makeEngine} from '../src/engine.mjs';
import {createCinemaTape,createCinemaScene} from '../src/carbon-cinema.mjs';
import {createDuplexMap,createDuplexReader} from '../src/carbon-duplex.mjs';
import {createLiveCapture,liveProjector} from '../src/carbon-live.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const rate=48000,targets=engine.carbon.projectionTargets;
const grid=(kind,duration=30)=>({beatAt:t=>2*t,duration,
  sections:[{kind,time:1,end:3,confidence:.9}]});
const start=[grid('flow'),grid('buildup')],names=['First','Second'];
const source=read('Live.mleko').toString();
function observe(tape,sample,leader=0,energy=.3){
  const voice={playing:true,beat:1,bass:0,energy,hit:0,air:0};
  tape.capture(sample/rate,{a:voice,b:voice,mix:.5},leader,0,{},false);
}
function recorded(frame){return {frame,beat:0,values:{}};}

test('Continuous changes survive an idle deck, tied correction offsets, repeated names and reverse seeks',()=>{
  const tape=createCinemaTape(engine,rate,start,names);
  const at=t=>2**32+512+t;
  const timing={startFrame:at(0),sampleRate:rate,corrections:[{at:at(50),offset:40}]};
  const map=createDuplexMap(engine.sync,rate,source);
  map.point(at(0)/rate,1);map.point(at(110)/rate,2);
  observe(tape,at(-1));
  const live=map.liveReader(engine,tape);
  assert.equal(live(0,timing).shot.gridIndex,0);
  // Start A → B, then replace A during B. The active grid stays on B.
  observe(tape,at(10),1);
  const c={name:'Third',grid:grid('drop',50),file:{private:true},split:{private:true}};
  tape.replaceDeck(at(20)/rate,0,c);
  c.grid.sections[0].kind='flow';
  assert.equal(live(20,timing).shot.gridIndex,1);
  observe(tape,at(23),0);
  assert.equal(live(23,timing).shot.grid.performance[0].kind,'drop');
  // All three events inside a skipped device interval land on frame 39.
  for(const [t,i,kind] of [[40,0,'drop'],[42,1,'flow'],[49,0,'breakdown']])
    tape.replaceDeck(at(t)/rate,i,{name:'Third',grid:grid(kind)});
  observe(tape,at(50),0);observe(tape,at(70),1);
  tape.replaceDeck(at(110)/rate,1,{name:'Not captured',grid:grid('drop')});
  assert.equal(live(38,timing).shot.gridIndex,2);
  assert.equal(live(39,timing).shot.gridIndex,5);
  assert.equal(live(60,timing).shot.gridIndex,4);
  const observations=Array.from({length:100},(_,i)=>live(i,timing).shot);
  const take=map.finish({...timing,frames:100},tape);
  assert.deepEqual(take.cinema.names,names);
  assert.deepEqual(take.cinema.loads.map(({frame,deck})=>[frame,deck]),[[20,0],[39,0],[39,1],[39,0]]);
  assert.deepEqual(Object.keys(take.cinema.loads[0]).sort(),['deck','frame','grid','name']);
  const deferred=createCinemaScene(structuredClone(take.cinema),targets);
  const sample=createDuplexReader(engine,take,100);
  for(let n=99;n>=0;n--){
    const rendered=deferred(sample(n));
    assert.equal(rendered.gridIndex,observations[n].gridIndex);
    assert.deepEqual(rendered.grid.performance,observations[n].grid.performance);
    assert.equal(rendered.grid.duration,observations[n].grid.duration);
  }
  assert.equal(deferred(sample(38)).grid.performance[0].kind,'drop');
  assert.equal(deferred(sample(39)).grid.performance[0].kind,'breakdown');
  assert.equal(deferred(sample(60)).grid.performance[0].kind,'flow');
});

test('Stage journal keeps replacement boundaries out of envelope interpolation and preserves legacy rows',()=>{
  const tape=createCinemaTape(engine,rate,start,names);
  observe(tape,900,0,.2);observe(tape,1100,0,.2);
  tape.replaceDeck(1200/rate,0,{name:'Replacement',grid:grid('breakdown')});
  observe(tape,1200,0,.95);
  for(const [t,i] of [[1050,0],[-1000,1],[1300,2],[Infinity,0]])
    assert.throws(()=>tape.replaceDeck(t/rate,i,{name:'Invalid',grid:start[1]}),/stage source change/);
  const restored=createCinemaTape(engine,rate,[]);
  restored.names.push(...tape.names);
  restored.grids.push(...structuredClone(tape.grids));
  restored.loads.push(...structuredClone(tape.loads));
  restored.restoreJournal(tape.journal());
  const offset=n=>n-1000;
  const saved=restored.finish(offset,300);
  assert.deepEqual(saved,tape.finish(offset,300));
  const reader=createCinemaScene(saved,targets);
  assert.equal(reader(recorded(199)).sample.a.energy,.2);
  assert.equal(reader(recorded(200)).sample.a.energy,.95);
  assert.equal(reader(recorded(199)).gridIndex,0);
  assert.equal(reader(recorded(200)).gridIndex,2);
  const v4=createCinemaScene({rows:saved.rows,grids:saved.grids},targets);
  assert.equal(v4(recorded(299)).gridIndex,0);
  assert.equal(v4(recorded(299)).grid.performance[0].kind,'flow');
});

test('Live projector changes grids on their own frames through backlog and the sealed final tail',async()=>{
  const tape=createCinemaTape(engine,rate,start,names);
  const map=createDuplexMap(engine.sync,rate,source);
  const timing={startFrame:0,sampleRate:rate,corrections:[]};
  const live=map.liveReader(engine,tape);
  map.point(0,0);map.point(1,2);
  const kinds=[],revisions=[];
  class Frame{
    constructor(_,init){this.timestamp=init.timestamp;}
    close(){}
  }
  class Worker{
    constructor(){
      const self={postMessage:data=>{
        const reply={...data,visual:structuredClone(data.visual)};
        // Replies from adjacent workers can arrive out of order.
        (data.i%2?setImmediate:queueMicrotask)(()=>this.onmessage({data:reply}));
      }};
      class Canvas{transferToImageBitmap(){return {close(){}};}}
      // Exercise the real projector entrypoint, isolating only the actuators.
      const art={resize(){},draw(a,p,still,shot){
        if(shot)this.last={kind:shot.grid.performance[0].kind,reduced:still};
      }};
      Function('self','VideoFrame','OffscreenCanvas','createCarbonStageArt','('+liveProjector.toString()+')();')(
        self,Frame,Canvas,async()=>art
      );
      this.send=data=>self.onmessage({data:structuredClone(data)});
    }
    postMessage(data){
      if(data.grid)revisions.push(data.i);
      this.send(data);
    }
    terminate(){}
  }
  class Encoder{
    static async isConfigSupported(config){return {supported:config.codec==='vp8'};}
    constructor({output}){this.output=output;this.encodeQueueSize=0;}
    configure(){}
    encode(frame){
      queueMicrotask(()=>this.output({timestamp:frame.timestamp,type:'key',byteLength:1,copyTo(){}}));
    }
    async flush(){}
    close(){}
  }
  const capture=createLiveCapture({engine,rate,binary:new Uint8Array(1),projector:liveProjector,library:'',
    env:{VideoFrame:Frame,Worker,OffscreenCanvas:class{},VideoEncoder:Encoder,navigator:{hardwareConcurrency:4},URL},
    preview:(_,visual)=>kinds.push(visual.kind),
    open:async()=>({patch(){},finish:async()=>({bytes:1}),abort:async()=>{}}),
    muxer:async()=>({async add(){},async finish(){}})
  });
  await capture.prepare(tape.grids);
  capture.start(live);
  const shot=i=>i*800;
  observe(tape,0);
  capture.pcm(new Uint8Array(shot(15)*6),shot(15),timing);
  assert(capture.backlog>9);
  // No worker has finished painting yet. A global grid swap here would
  // redraw already scheduled pictures against C rather than A.
  tape.replaceDeck(shot(15)/rate,0,{name:'Third',grid:grid('drop')});
  observe(tape,shot(15));
  capture.pcm(new Uint8Array(shot(44)*6),shot(59),timing);
  tape.replaceDeck(shot(59)/rate,0,{name:'Fourth',grid:grid('breakdown')});
  observe(tape,shot(59));
  capture.pcm(new Uint8Array(shot(1)*6),rate,timing);
  const sync=map.finish({...timing,frames:rate},tape);
  sync.cinema.score=source;
  const scene=createCinemaScene(sync.cinema,targets);
  const file=await capture.finish({frames:rate,sampleRate:rate,sync},n=>scene(recorded(n)));
  assert(file,capture.read().error);
  assert.equal(capture.read().written,60);
  assert.deepEqual(kinds,[...Array(15).fill('flow'),...Array(44).fill('drop'),'breakdown']);
  assert(revisions.length<=7,'At most one grid per worker and revision');
});

test('Continuous arms with source names and captures a fresh scene only when a load actually commits',()=>{
  const code=read('src/carbon-cinema.js').toString();
  const context={sampleRate:rate,currentTime:0};
  let measurements=0;
  const app={context,engine,createCinemaTape,createCinemaScene,plan:{master:0},
    decks:start.map((grid,i)=>({name:names[i],grid})),movieReduced:false,
    stageControls:{measure(){measurements++;}},
    window:{},$:()=>({}),setInterval(){},clearInterval(){}};
  const cinema=runInNewContext(code+'\ninstallCinema()',app);
  const third={name:'Third',grid:grid('breakdown')};
  assert.equal(cinema.replaceDeck(.5,0,third),undefined);
  cinema.arm({});
  assert.deepEqual(cinema.tape.names,names);
  assert.equal(measurements,1);
  context.currentTime=1;
  cinema.replaceDeck(1,0,third);
  assert.equal(measurements,2);
  const tape=cinema.disarm();
  assert.equal(cinema.replaceDeck(2,0,third),undefined);
  assert.equal(tape.loads.length,1);
  assert.equal(tape.loads[0].frame,rate);
});

test('A rotated master follows its local grid even when the linked gesture clock is far ahead',()=>{
  const code=read('src/carbon-cinema.js').toString();
  const context={sampleRate:rate,currentTime:0};
  const plan={master:0};
  const app={context,engine,createCinemaTape,createCinemaScene,plan,transport:{runtimePlan:plan},
    decks:start.map((grid,i)=>({name:names[i],grid})),movieReduced:false,
    stageControls:{measure(){}},window:{},$:()=>({}),setInterval(){},clearInterval(){}};
  const cinema=runInNewContext(code+'\ninstallCinema()',app);
  const a={playing:true,beat:8},b={playing:true,beat:3};
  cinema.arm({});
  cinema.observe({a,b,mix:.5},0,{});
  context.currentTime=1;
  app.transport.runtimePlan={master:1};
  cinema.replaceDeck(1,0,{name:'Third',grid:grid('drop')});
  cinema.observe({a,b,mix:1},1,{});
  const data=cinema.disarm().finish(n=>n,rate*2);
  const sample=createCinemaScene(data,targets);
  assert.equal(sample({frame:0,beat:8.1,values:{}}).sample.a.beat,8.1);
  assert.equal(sample({frame:rate,beat:84.5,values:{}}).sample.b.beat,3);
  assert.equal(sample({frame:rate,beat:84.5,values:{}}).gridIndex,1);
  // A second take starts on an already rotated pair without a new load.
  cinema.arm({});
  cinema.observe({a,b,mix:1},1,{});
  const next=cinema.disarm().finish(n=>n-rate,rate);
  assert.equal(createCinemaScene(next,targets)({frame:0,beat:85,values:{}}).sample.b.beat,3);
});
