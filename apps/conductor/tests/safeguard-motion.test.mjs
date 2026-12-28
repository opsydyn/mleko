import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {makeEngine} from '../src/engine.mjs';
import {createCinemaTape,createCinemaScene} from '../src/carbon-cinema.mjs';

const engine=await makeEngine(readFileSync(new URL('../dist/mleko.wasm',import.meta.url)),{events:[],kicks:[]});
const rate=48000;
const grid={duration:90,beatAt:t=>t*2,sections:[{kind:'drop',time:4,end:10,confidence:.85}]};
const make=()=>createCinemaTape(engine,rate,[grid,grid]);
function observe(tape,i,still){
  const a={beat:i/30,playing:true,bass:.85,hit:1,energy:.63,air:0};
  const b={...a,playing:false};
  tape.capture((i*800+512)/rate,{a,b,mix:.15},0,0,{'ring.morph':(i%20)/20},still);
}
for(const still of [false,true])test('Journal recovers '+(still?'still':'moving')+' cinema across pages and duplicate device times',()=>{
  const input=make(),recovered=make();
  for(let i=0;i<1025;i++)observe(input,i,still);
  const first=input.journal();
  assert.equal(first.length,1025*24);
  observe(input,1024,!still);
  observe(input,1024,still);
  for(let i=1025;i<2050;i++)observe(input,i,still);
  const all=first.slice(0,-24).concat(input.journal(1024));
  assert.deepEqual(all,input.journal());
  recovered.restoreJournal(all);
  all.fill(0);
  assert.equal(recovered.count,input.count);
  for(const tape of [input,recovered])observe(tape,2050,still);
  const position=t=>t-512-(t>120000?128:0);
  const frames=2049*800;
  const data=recovered.finish(position,frames);
  assert.deepEqual(data,input.finish(position,frames));
  const read=createCinemaScene(data,engine.carbon.projectionTargets);
  for(const frame of [0,800,1024*800,frames-1]){
    const shot=read({frame,beat:frame/24000,values:{}});
    assert.equal(shot.reduced,still);
    assert.equal(shot.sample.a.beat,frame/24000);
  }
});

test('Malformed or unordered cinema checkpoints never replace good state',()=>{
  const tape=make();
  observe(tape,1,true);observe(tape,2,true);
  const good=tape.journal();
  for(const bad of [null,good.slice(1),good.with(24,good[0]),good.with(1,Infinity),
    good.with(2,32),good.with(3,-1),good.with(4,-1),good.with(19,1.1)]){
    assert.throws(()=>tape.restoreJournal(bad),/scene journal/);
    assert.deepEqual(tape.journal(),good);
  }
  assert.throws(()=>tape.journal(-1),/cursor/);
  tape.restoreJournal(Float64Array.from(good));
  assert.deepEqual(tape.journal(),good);
});

test('Disk pressure can surrender the live movie without changing the recorded motion or ending scene capture',async()=>{
  const context={sampleRate:rate,currentTime:0};
  const status={status:'arming'};
  const capture={
    read:()=>status,prepare(){status.status='armed';},start(){status.status='recording';},
    abort(e){status.status='failed';status.error=e.message;},finish:async()=>null
  };
  const app={
    context,engine,createCinemaTape,createCinemaScene,plan:{master:0},decks:[{grid},{grid}],
    window:{},document:{querySelector:()=>({textContent:''})},$:()=>({}),
    stageControls:{measure(){}},traceControls:null,takeControls:null,
    createLiveCapture:()=>capture,liveProjector:null,createCarbonMatroska:null,
    openCinemaOutput:null,binary:null,setInterval(){},clearInterval(){},
    reduced:true,movieReduced:false
  };
  const source=readFileSync(new URL('../src/carbon-cinema.js',import.meta.url),'utf8');
  const cinema=runInNewContext(source+'\ninstallCinema()',app);
  assert.equal(cinema.protectAudio(),false);
  await cinema.prepare();
  cinema.arm({liveReader(){}});
  const a={playing:true,beat:1,bass:1,energy:.5,air:.5,hit:.5};
  const observe=()=>cinema.observe({a,b:a,mix:.5},0,{});
  observe();
  assert.equal(cinema.read().motion,'full');
  assert.equal(cinema.running,true);
  assert.equal(cinema.protectAudio('Audio reserve'),true);
  assert.equal(cinema.protectAudio(),false);
  assert.equal(cinema.running,false);
  assert.equal(cinema.read().recording,true);
  app.reduced=false;app.movieReduced=true;
  context.currentTime=.5;
  observe();
  const take={frames:rate,sampleRate:rate,sync:{cinema:cinema.disarm().finish(t=>t,rate)}};
  assert.equal(take.sync.cinema.rows.length,48);
  cinema.set(take,true);
  assert.match(await cinema.finishLive(take),/Audio reserve/);
  assert.equal(cinema.read().motion,'full');
  assert.equal(cinema.shot({frame:rate-1,beat:3,values:{}}).reduced,false);
  // Existing sessions could flip motion during a take. Preserve the cut.
  take.sync.cinema.rows[26]|=4;
  cinema.set(take);
  assert.equal(cinema.read().motion,'mixed');
  assert.equal(cinema.shot({frame:rate-1,beat:3,values:{}}).reduced,true);
});
