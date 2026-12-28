import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../src/carbon-cinema.js',import.meta.url),'utf8');
async function sealed(available=true){
  const take={frames:800,sampleRate:48000,sync:{cinema:{score:'private'}}};
  const state={deleted:0,saves:[],renders:0};
  const blob=new Blob(['stereo and video, private score']);
  const audience=available?new Blob(['stereo and video']):null;
  const capture={
    prepare(){},read:()=>({status:'ready',written:1,codec:'avc'}),
    finish:()=>({blob,audience,bytes:blob.size,remove(){state.deleted++;}})
  };
  const app={
    AbortController,engine:{carbon:{},sync:{video:()=>({count:1})}},$:()=>({}),
    context:{sampleRate:take.sampleRate},decks:[],binary:null,movieReduced:false,
    document:{querySelector:()=>({textContent:''})},stageControls:{preview(){}},
    notify(){},traceControls:null,takeControls:null,createLiveCapture:()=>capture,
    liveProjector(){},createCarbonMatroska(){},openCinemaOutput(){},
    createCinemaTape:()=>({grids:[]}),createCinemaScene:()=>()=>({}),
    renderCarbonFilm(){state.renders++;},
    window:{async showSaveFilePicker({suggestedName}){
      const chunks=[];
      return {async createWritable(){return new WritableStream({
        write(b){chunks.push(b);},close(){state.saves.push({name:suggestedName,blob:new Blob(chunks)});}
      });}};
    }}
  };
  const cinema=runInNewContext(source+'\ninstallCinema()',app);
  const reader=()=>({});
  await cinema.prepare();
  cinema.set(take,true);
  await cinema.finishLive(take,reader);
  const save=(direct,includeScore)=>cinema.movie(take,reader,direct,
    (blob,name,release)=>state.saves.push({blob,name,release}),includeScore);
  return {cinema,state,save};
}

test('One live encode can serve both movie editions through both output paths until the last pin releases',async()=>{
  const {cinema,state,save}=await sealed();
  for(const direct of [true,false]){
    for(const includeScore of [false,true]){
      assert(await save(direct,includeScore));
      const {blob,name}=state.saves.at(-1);
      assert.equal(name,includeScore?'Conductor-Live.mkv':'Conductor-Live-Audience.mkv');
      assert.equal(await blob.text(),includeScore?'stereo and video, private score':'stereo and video');
      assert.equal(cinema.read().last.includeScore,includeScore);
      assert.equal(cinema.read().last.bytes,blob.size);
    }
  }
  assert.equal(state.renders,0);
  cinema.dispose();
  assert.equal(state.deleted,0);
  state.saves[2].release();
  assert.equal(state.deleted,0);
  state.saves[3].release();
  assert.equal(state.deleted,1);
});

test('Missing audience data never falls back to the private spool',async()=>{
  const {cinema,state,save}=await sealed(false);
  for(const direct of [true,false])await assert.rejects(save(direct,false),/Public movie unavailable/);
  assert.equal(state.saves.length,0);
  await assert.rejects(save(false,'false'),/Choose Public/);
  assert(await save(false));
  assert.equal(state.saves[0].name,'Conductor-Live.mkv');
  state.saves[0].release();
  cinema.dispose();
});
