import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createSafeguardStore,safeguardBudget,safeguardCapture,safeguardReader} from '../src/carbon-safeguard.mjs';
import {createDuplexMap} from '../src/carbon-duplex.mjs';
import {createCinemaTape} from '../src/carbon-cinema.mjs';
import {createGesturePass} from '../src/carbon-trace.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {rig} from './recorder-rig.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]}),clock=engine.sync;
const rate=48000,slab=6016,origin=2**32+737;
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const reader=info=>safeguardReader(info,engine,{makeMap:createDuplexMap,makeTape:createCinemaTape,
  makePass:createGesturePass,syntax:carbonSyntax});
const recover=(store,id)=>store.recover(id,clock,reader);
const part=n=>String(n).padStart(10,'0');
const bytes=async blob=>new Uint8Array(await blob.arrayBuffer());
const full=()=>new DOMException('Disk full','QuotaExceededError');

// A file exists as soon as the handle is created, but getFile() sees only
// the previous version until close resolves. A new tab shares the same root
// and lock manager. Pending writes and the clock are driven by the tests.
function device(){
  const held=new Map();
  const locks={async request(key,{mode,ifAvailable},callback){
    assert.equal(ifAvailable,true);
    const group=held.get(key)??new Set();
    if(group.size&&(mode==='exclusive'||[...group].some(x=>x.mode==='exclusive')))return callback(null);
    const ticket={mode};
    held.set(key,group);group.add(ticket);
    try{return await callback(ticket);}
    finally{group.delete(ticket);if(!group.size)held.delete(key);}
  }};
  const io={step:async()=>{}};
  function folder(){
    const children=new Map();
    function lookup(name,create,make){
      if(!children.has(name)){
        if(!create)throw new DOMException('Missing','NotFoundError');
        children.set(name,make());
      }
      return children.get(name);
    }
    return {
      kind:'directory',children,entries:()=>children.entries(),
      async getDirectoryHandle(name,{create=false}={}){return lookup(name,create,folder);},
      async removeEntry(name,{recursive}={}){assert.equal(recursive,true);assert(children.delete(name));},
      async getFileHandle(name,{create=false}={}){
        return lookup(name,create,()=>{
          const handle={kind:'file',blob:new Blob(),async getFile(){return handle.blob;},
            async createWritable(){
              let staged,aborted=false;
              return {
                async write(data){await io.step('write',name);staged=new Blob([data]);},
                async close(){
                  await io.step('close',name);
                  if(aborted)throw Error('Cancelled');
                  handle.blob=staged;
                },
                async abort(){aborted=true;}
              };
            }};
          return handle;
        });
      }
    };
  }
  let sequence=0;
  const root=folder(),storage={getDirectory:async()=>root};
  const env={navigator:{storage,locks},crypto:{randomUUID:()=>String(++sequence).padStart(36,'0')}};
  const tab=()=>createSafeguardStore(env);
  const files=id=>root.children.get('mleko-safeguard-v1').children.get(id).children;
  function block(phase,name){
    const gate=Promise.withResolvers();
    let hits=0;
    io.step=async(p,n)=>{if(phase===p&&n===name){hits++;await gate.promise;}};
    return {resume:gate.resolve,get hits(){return hits;}};
  }
  return {tab,files,held,io,block};
}

function timers(){
  let now=0;
  const jobs=new Set();
  return {
    setTimeout(run,delay){const job={run,at:now+delay};jobs.add(job);return job;},
    clearTimeout:job=>jobs.delete(job),
    advance(ms){
      now+=ms;
      for(const job of jobs)if(job.at<=now){jobs.delete(job);job.run();}
    },
    get size(){return jobs.size;}
  };
}

function recorder(t){
  const disk=device(),store=disk.tab(),time=timers(),commits=[];
  const opts={clock,openSink:hz=>store.open(hz,{linked:false},safeguardCapture(),n=>commits.push(n))};
  const {recorder:r,tick}=rig(t,{timers:time,origin,options:opts});
  const audio=new Float32Array(slab).fill(.25);
  const pump=async count=>{for(let i=0;i<count;i++)tick(audio);await settle();};
  return {disk,store,time,r,pump,commits};
}

async function saved(store,n=12){
  const sink=await store.open(rate,{linked:false},safeguardCapture());
  const packets=Array.from({length:n},(_,i)=>new Uint8Array(6*128).fill(i+1));
  const pending=packets.map(bytes=>sink.append(bytes,{startFrame:origin,corrections:[]}));
  const body=await sink.finish();
  await Promise.all(pending);
  sink.remove();await settle();
  assert.deepEqual(await bytes(body),await bytes(new Blob(packets)));
  return {id:sink.id,body};
}

test('Storage preflight accounts for full-rate stereo, movie headroom and missing estimates',()=>{
  const MiB=1048576,estimate=mb=>({usage:10*MiB,quota:(10+mb)*MiB});
  for(const entry of [null,{}, {usage:-1,quota:300}, {usage:10,quota:Infinity}]){
    const b=safeguardBudget(entry,rate,true);
    assert.equal(b.free,null);assert.equal(b.seconds,null);assert(!b.stop&&!b.low&&!b.defer);
  }
  for(const mb of [-5,0,16,17,31,32,95,96,8192]){
    const video=safeguardBudget(estimate(mb),rate,true),audio=safeguardBudget(estimate(mb),rate,false);
    assert.equal(video.free,Math.max(0,mb)*MiB);
    assert.equal(video.stop,mb<=16);assert.equal(video.low,mb<32);
    assert.equal(video.defer,mb<96);assert.equal(audio.defer,false);
    assert.equal(audio.seconds,Math.floor(Math.max(0,mb-16)*MiB/(rate*6+65536)));
    assert(audio.seconds>=video.seconds);
  }
  assert(safeguardBudget(estimate(8192),96000,false).seconds<safeguardBudget(estimate(8192),rate,false).seconds);
});

test('Unavailable storage never starts a fictitious recovery slot',async()=>{
  for(const navigator of [{},{locks:{}},{storage:{getDirectory(){assert.fail();}}}]){
    const store=createSafeguardStore({navigator});
    await assert.rejects(store.list(),/private file storage|Web Locks/);
    await assert.rejects(store.open(rate,{},safeguardCapture()),/private file storage|Web Locks/);
  }
});

test('Only inactive takes may be recovered or removed. Shared readers keep separate leases',async()=>{
  const disk=device(),a=disk.tab(),b=disk.tab(),sink=await a.open(rate,{},safeguardCapture());
  await assert.rejects(a.erase('../foreign'),/Invalid take ID/);
  await assert.rejects(b.erase(sink.id),/in use/);
  await assert.rejects(recover(b,sink.id),/in use/);
  const pending=sink.append(new Uint8Array(6),{startFrame:origin,corrections:[]});
  await sink.finish();await pending;
  sink.remove();await settle();
  const first=await recover(a,sink.id),second=await recover(b,sink.id);
  assert(first.complete&&second.complete);
  await assert.rejects(a.erase(sink.id),/in use/);
  first.release();first.release();await settle();
  await assert.rejects(a.erase(sink.id),/in use/);
  second.release();await settle();
  await b.erase(sink.id);
  assert.deepEqual(await a.list(),[]);
  await assert.rejects(recover(a,sink.id),{name:'NotFoundError'});
  assert.equal(disk.held.size,0);
});

test('A complete take survives reopening. Missing or corrupt middle segments never splice later PCM',async()=>{
  const disk=device(),store=disk.tab();
  const {id,body}=await saved(store),files=disk.files(id);
  const [detail]=await store.list();
  assert.equal(detail.frames,12*128);assert.equal(detail.bytes,body.size);
  const opened=await recover(disk.tab(),id);
  assert(opened.complete);assert.equal(opened.startFrame,origin);
  assert.deepEqual(await bytes(opened.blob.slice(44)),await bytes(body));
  opened.release();
  const second=files.get(part(1)),original=second.blob;
  const bad=await bytes(original);
  bad[bad.length-2]^=1;
  for(const replacement of [null,new Blob(),original.slice(0,9),original.slice(0,-1),new Blob([bad]),files.get(part(2)).blob]){
    if(replacement)files.set(part(1),{getFile:async()=>replacement});
    else files.delete(part(1));
    const partial=await recover(disk.tab(),id);
    assert(!partial.complete);
    assert.equal(partial.frames,2*128);
    assert.deepEqual(await bytes(partial.blob.slice(44)),await bytes(body.slice(0,2*128*6)));
    partial.release();
  }
  files.set(part(1),second);files.delete('end');
  const stale=await recover(disk.tab(),id);
  assert(!stale.complete);assert.equal(stale.frames,12*128);
  stale.release();await settle();
  files.delete(part(0));
  await assert.rejects(recover(store,id),/No intact audio checkpoint/);
  files.get('info').blob=new Blob();
  assert.equal((await store.list())[0].broken,true);
  await assert.rejects(recover(store,id),/checkpoint/);
  await store.erase(id);assert.equal(disk.held.size,0);
});

test('A valid checkpoint copied from another recording fails identity checks',async()=>{
  const disk=device(),store=disk.tab(),a=await saved(store),b=await saved(store);
  disk.files(a.id).set(part(1),disk.files(b.id).get(part(1)));
  const partial=await recover(store,a.id);
  assert.equal(partial.frames,256);assert(!partial.complete);
  partial.release();await settle();
  disk.files(a.id).set('info',disk.files(b.id).get('info'));
  await assert.rejects(recover(store,a.id),/metadata/);
  assert.equal(disk.held.size,0);
});

test('A five-second blocked writer can catch up without a lost slab, even at STOP',async t=>{
  const {disk,store,time,r,pump,commits}=recorder(t);
  await r.start();
  await pump(2);
  assert.equal(r.state.committed,2*slab);
  const gate=disk.block('write',part(1));
  await pump(40);
  time.advance(5000);
  assert.equal(gate.hits,1);
  assert.equal(r.state.committed,2*slab);
  assert.equal(r.state.frames,42*slab);
  assert.equal(r.state.status,'recording');
  const stop=r.stop();
  await settle();
  assert.equal(r.state.status,'stopping');
  time.advance(7999);
  gate.resume();
  const take=await stop;
  assert.equal(time.size,0);
  assert.equal(take.frames,42*slab+128);
  assert.deepEqual(commits,[2,10,18,26,34,42].map(n=>n*slab).concat(take.frames));
  r.clear();await settle();
  const restored=await recover(store,take.id);
  assert(restored.complete);
  assert.deepEqual(await bytes(restored.blob),await bytes(take.blob));
  const pcm=await bytes(restored.blob.slice(44));
  assert(pcm.slice(0,128*6).every(x=>x===0));
  assert(pcm.slice(128*6).every((x,i)=>x===(i%3===2?32:0)));
  restored.release();
});

test('Exhausting 64 recorder slabs leaves earlier checkpoints recoverable',async t=>{
  const {disk,store,r,pump,commits}=recorder(t);
  await r.start();await pump(2);
  const gate=disk.block('write',part(1));
  await pump(8);await pump(57);
  assert.equal(gate.hits,1);
  assert.equal(r.state.status,'error');
  await assert.rejects(r.stop(),/queue full/);
  const [{id}]=await store.list();
  const saved=await recover(disk.tab(),id);
  assert(!saved.complete);assert.equal(saved.frames,2*slab);
  saved.release();
  gate.resume();await settle();
  assert.deepEqual(commits,[2*slab],'late return may not publish a detached run');
  const retry=await recover(store,id);
  assert.equal(retry.frames,saved.frames);
  retry.release();
  assert.equal(r.state.status,'error');
});

test('Both checkpoint close and final marker close have a bounded STOP watchdog',async t=>{
  for(const name of [part(1),'end']){
    const {disk,store,time,r,pump}=recorder(t);
    await r.start();await pump(2);
    const gate=disk.block('close',name);
    const stopping=r.stop();
    const error=assert.rejects(stopping,/Storage did not finish in time/);
    await settle();
    assert.equal(gate.hits,1);
    time.advance(7999);
    assert.equal(r.state.status,'stopping');
    time.advance(1);
    await error;
    assert.equal(r.state.status,'error');
    assert.equal(time.size,0);
    const [{id}]=await store.list();
    const saved=await recover(disk.tab(),id);
    assert(!saved.complete);assert.equal(saved.frames,2*slab+(name==='end'?128:0));
    saved.release();
    // The operator may have already started again when the drive responds.
    await r.start();
    gate.resume();await settle();
    assert.equal(r.state.status,'recording');
    const retry=await recover(store,id);
    assert(!retry.complete);assert.equal(retry.frames,saved.frames);
    retry.release();
    const next=await r.stop();
    assert.equal(next.frames,128);assert.notEqual(next.id,id);
  }
});

test('Quota failures before arm and on a replacement preserve the preceding take and the intact prefix',async t=>{
  const {disk,store,r,pump}=recorder(t);
  disk.io.step=async()=>{throw full();};
  await assert.rejects(r.start(),/Insufficient recording space/);
  assert.deepEqual(await store.list(),[]);
  assert.equal(disk.held.size,0);
  disk.io.step=async()=>{};
  await r.start();await pump(1);
  const last=await r.stop(),unpin=last.pin();
  await r.start();await pump(2);
  disk.io.step=async(op,name)=>{if(op==='write'&&name===part(1))throw full();};
  await pump(8);
  await assert.rejects(r.stop(),/Insufficient recording space/);
  assert.equal(r.state.frames,last.frames);
  const items=await store.list();
  assert.equal(items.length,2);
  const partial=await recover(store,items.find(item=>item.id!==last.id).id);
  assert.equal(partial.frames,2*slab);assert(!partial.complete);
  partial.release();
  disk.io.step=async()=>{};
  await r.start();
  const newer=await r.stop();
  assert.notEqual(newer.id,last.id);
  await assert.rejects(store.erase(last.id),/in use/);
  unpin();await settle();
  const reopened=await recover(store,last.id);
  assert.deepEqual(await bytes(reopened.blob),await bytes(last.blob));
  reopened.release();await settle();
  assert.equal((await store.list()).length,3);
  await store.erase(last.id);
  assert.equal((await store.list()).length,2);
});

test('Linked reopening restores sample moves, edited score, replaced future anchors and the captured scene',async()=>{
  const disk=device(),store=disk.tab();
  const source=read('Live.mleko').toString(),map=createDuplexMap(clock,rate,source);
  const grid={beatAt:t=>2*t,duration:20,performance:[]},tape=createCinemaTape(engine,rate,[grid,grid]);
  const sink=await store.open(rate,{source,linked:true,grids:tape.grids},safeguardCapture(map,tape));
  const timing={startFrame:origin,corrections:[],sampleRate:rate};
  const push=()=>sink.append(new Uint8Array(128*6),timing);
  const at=n=>(origin+n)/rate;
  function paint(frame,amplitude){
    const deck={playing:true,beat:4,energy:amplitude,bass:.1,air:.2,hit:.3};
    tape.capture(at(frame),{a:deck,b:deck,mix:.75},0,0,{'ring.ripple':amplitude},false);
  }
  map.point(at(0),0);map.point(at(2000),6);
  map.initial(1,.125);
  map.move(at(12),0,.45);map.edit(2.2,.25);
  map.move(at(14),0,.65);map.edit(2.2,.25);
  paint(0,.1);paint(120,.2);
  await Promise.all([push(),push()]);
  map.point(at(300),8,true);map.point(at(800),10);
  map.move(at(363),1,.8);map.edit(4.5,.25);
  map.move(at(8192),0,.99);map.edit(62.5,.25);
  timing.corrections.push({at:origin+350,offset:300});
  paint(120,.85);paint(620,.5);
  await Promise.all(Array.from({length:8},push));
  // Simulate exit before the next slab or end marker arrives.
  sink.remove();await settle();
  const recovered=await recover(disk.tab(),sink.id);
  const expected=map.finish({...timing,frames:1280},tape);
  assert(!recovered.complete&&recovered.frames===1280);
  assert.deepEqual(recovered.sync.anchors,expected.anchors);
  assert.deepEqual(recovered.sync.moves,expected.moves);
  assert.deepEqual([...recovered.sync.moves],[0,1,.125,12,0,.45,14,0,.65,313,1,.8]);
  assert.deepEqual(recovered.sync.cinema.rows,expected.cinema.rows);
  assert.deepEqual(recovered.sync.cinema.grids,expected.cinema.grids);
  assert.equal(recovered.sync.cinema.rows[24+5],.85);
  const score=engine.carbon.check(recovered.sync.cinema.score);
  assert(score.ok,score.message);
  assert(score.gestures.some(x=>x.target==='mix.position'&&x.beat===2.25&&x.value===.65));
  assert(score.gestures.some(x=>x.target==='mix.volume'&&x.beat===4.5&&x.value===.8));
  assert(!score.gestures.some(x=>x.beat===62.5&&x.value===.99));
  recovered.release();
});

test('A snapshot failure rejects every queued slab and keeps the previous checkpoint',async()=>{
  const disk=device(),store=disk.tab();
  let first=true;
  const sink=await store.open(rate,{},()=>{
    if(!first)throw Error('Missing clock');
    first=false;return {startFrame:origin,changes:[]};
  });
  const put=()=>Promise.resolve().then(()=>sink.append(new Uint8Array(128*6),{startFrame:origin}));
  await Promise.all([put(),put()]);
  const rows=await Promise.allSettled(Array.from({length:8},put));
  assert(rows.every(row=>row.status==='rejected'&&row.reason.message==='Missing clock'));
  sink.remove();await settle();
  const take=await recover(store,sink.id);
  assert(!take.complete);assert.equal(take.frames,256);
  take.release();
});

// Run the real desk policy, advancing its periodic estimate by hand. None of
// the preflight or emergency-stop logic depends on the hardware renderer.
test('A shrinking quota defers video once, then closes the audio take at the reserve',async()=>{
  let free=20,poll;
  const actions=[],store=device().tab();
  const navigator={storage:{estimate:async()=>({usage:0,quota:free*1048576})}};
  const install=Function('createSafeguardStore','safeguardBudget','navigator','context','$','setInterval','clearInterval',
    read('src/carbon-safety-desk.js')+'\nreturn installSafetyDesk;')(
      ()=>store,safeguardBudget,navigator,{sampleRate:rate},()=>({}),
      fn=>{assert(!poll);poll=fn;return fn;},
      id=>{if(id===poll)poll=null;});
  const desk=install({
    cinema:{read:()=>({enabled:true}),protectAudio:()=>actions.push('defer')},
    linked:()=>true,read:()=>({status:'recording'}),sync(){},
    act(key){actions.push(key);desk.finish();}
  });
  await settle();
  await assert.rejects(desk.preflight(),/Free storage/);
  assert(!poll);
  free=80;
  assert.equal(await desk.preflight(),false);
  desk.finish();assert(!poll);
  free=2048;
  assert.equal(await desk.preflight(),true);
  free=90;await poll();await poll();
  assert.deepEqual(actions,['defer']);
  free=15;await poll();
  assert.deepEqual(actions,['defer','stop']);
  assert(!poll);
  desk.dispose();
});

test('Temporary recording only uses volatile chunks after the caller explicitly selects it',async t=>{
  const {recorder:r,tick}=rig(t,{options:{clock,
    openSink:async()=>null,storage:{getDirectory(){assert.fail('unexpected persistent write');}}}});
  await r.start();
  tick(new Float32Array(320).fill(.25));
  const take=await r.stop();
  assert.equal(take.storage,'blob');
  assert.equal(take.frames,448);
  assert.equal(take.id,undefined);
});
