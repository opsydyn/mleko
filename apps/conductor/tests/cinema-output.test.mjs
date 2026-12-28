import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openCinemaOutput} from '../src/carbon-movie.mjs';

const bytes=(...values)=>Uint8Array.of(...values);
const read=async blob=>new Uint8Array(await blob.arrayBuffer());

// The picked file is transactional. OPFS additionally gives us a private
// name which must outlive encoding until the download releases its Blob.
function storage(){
  const state={visible:bytes(99),files:new Set(),actions:[],faults:{}};
  function visit(step){
    state.actions.push(step);
    if(state.faults[step])throw state.faults[step];
  }
  const file={
    async createWritable(){
      visit('open');
      let draft=[],at=0,closed=false;
      return {
        async write(command){
          assert(!closed);
          if(command.type==='write'){
            visit('patch');
            at=command.position;
            command=command.data;
          }else visit('append');
          for(const byte of command)draft[at++]=byte;
        },
        async seek(position){visit('seek');at=position;},
        async close(){
          assert(!closed);
          visit('commit');closed=true;
          state.visible=new Uint8Array(draft);
        },
        async abort(){visit('abort');closed=true;draft=[];}
      };
    },
    async getFile(){
      visit('read');
      return new Blob([state.truncate?state.visible.subarray(1):state.visible]);
    }
  };
  const dir={
    async getFileHandle(key,options){
      visit('create');
      assert.equal(key,'movie-unit');assert.deepEqual(options,{create:true});
      state.files.add(key);return file;
    },
    async removeEntry(key){
      visit('remove');
      if(!state.files.delete(key))throw new DOMException('Missing','NotFoundError');
    }
  };
  const root={
    async getDirectoryHandle(path,options){
      visit('directory');
      assert.equal(path,'mleko-cinema');assert.deepEqual(options,{create:true});
      return dir;
    }
  };
  const env={
    navigator:{storage:{async getDirectory(){visit('root');return root;}}},
    crypto:{randomUUID:()=>'unit'},
    async showSaveFilePicker(options){visit('picker');state.options=options;return file;}
  };
  return {env,state,file};
}

for(const direct of [false,true]){
  test('Cinema '+(direct?'direct':'OPFS')+' output backpatches in place and appends at EOF',async()=>{
    const {env,state}=storage(),out=await openCinemaOutput(direct,env);
    assert.equal(out.mode,direct?'disk':'opfs');
    if(direct){
      assert.deepEqual(state.actions,['picker','open']);
      assert.equal(state.options.suggestedName,'Conductor-Cinema.mkv');
      assert.deepEqual(state.options.types[0].accept,{'video/x-matroska':['.mkv']});
    }else{
      assert.deepEqual(state.actions,['root','directory','create','open']);
      assert(state.files.has('movie-unit'));
    }
    await out.write(bytes(1,0,0));
    await out.write(bytes(4,5));
    for(const offset of [-1,NaN,Infinity,1.5,2**53])
      await assert.rejects(out.patch(offset,bytes(0)),/seek/);
    await assert.rejects(out.patch(4,bytes(7,8)),/seek/);
    await out.patch(1,bytes(2,3));
    await out.write(bytes(6));
    assert.deepEqual(state.visible,bytes(99));
    const result=await out.finish();
    assert.equal(result.name,'Conductor-Cinema.mkv');
    assert.equal(result.bytes,6);
    assert.deepEqual(state.visible,bytes(1,2,3,4,5,6));
    assert.deepEqual(state.actions.slice(-7),['append','append','patch','seek','append','commit','read']);
    if(direct)assert.equal(result.blob,null);
    else{
      assert(state.files.has('movie-unit'));
      assert.equal(result.blob.type,'video/x-matroska');
      assert.deepEqual(await read(result.blob),state.visible);
    }
    await assert.rejects(out.write(bytes(7)),/closed/);
    await assert.rejects(out.patch(0,bytes(7)),/closed/);
    await assert.rejects(out.finish(),/closed/);
    await result.remove();
    assert.equal(state.files.size,0);
    assert.equal(state.actions.includes('remove'),!direct);
  });
}

test('Blob fallback snapshots every packet, including restricted contexts and missing writable support',async()=>{
  for(const reason of ['absent','SecurityError','NotAllowedError','NotSupportedError','readonly']){
    const {env,state,file}=storage();
    if(reason==='absent')delete env.navigator;
    else if(reason==='readonly')delete file.createWritable;
    else state.faults.root=new DOMException('Unavailable',reason);
    const out=await openCinemaOutput(false,env);
    assert.equal(out.mode,'blob');
    assert.equal(out.patch,undefined);
    assert.equal(state.files.size,0);
    const data=bytes(1,2,3);
    await out.write(data);data.fill(7);await out.write(data.subarray(1));
    const result=await out.finish();
    assert.equal(result.bytes,5);
    assert.equal(result.blob.type,'video/x-matroska');
    assert.deepEqual(await read(result.blob),bytes(1,2,3,7,7));
    await assert.rejects(out.finish(),/closed/);
    await result.remove();
    assert(!state.actions.includes('picker'));
  }
});

test('Cancelling a file picker or selecting an unwritable file never switches to browser storage',async()=>{
  const {env,state,file}=storage();
  state.faults.picker=new DOMException('User cancelled','AbortError');
  await assert.rejects(openCinemaOutput(true,env),{name:'AbortError'});
  delete state.faults.picker;
  delete file.createWritable;
  await assert.rejects(openCinemaOutput(true,env),/cannot write directly/);
  assert.deepEqual(state.actions,['picker','picker']);
});

test('Quota denial during private file creation and writes never falls back to memory',async()=>{
  for(const step of ['root','create','open','append','commit']){
    const {env,state}=storage();
    state.faults[step]=new DOMException('Disk full','QuotaExceededError');
    let out;
    await assert.rejects(async()=>{
      out=await openCinemaOutput(false,env);
      await out.write(bytes(1,2,3));
      await out.finish();
    },{name:'QuotaExceededError'});
    await out?.abort();
    assert.equal(state.files.size,0);
    assert.deepEqual(state.visible,bytes(99));
    assert(!state.actions.includes('picker'));
  }
});

test('Abort preserves the original file on patch, seek or commit failure',async()=>{
  for(const step of ['patch','seek','commit']){
    const {env,state}=storage(),out=await openCinemaOutput(true,env);
    state.faults[step]=new Error('I/O failed');
    await out.write(bytes(0,0,3));
    await assert.rejects(async()=>{
      await out.patch(0,bytes(1,2));await out.finish();
    },/I\/O failed/);
    await out.abort();
    assert.deepEqual(state.visible,bytes(99));
    assert.equal(state.actions.at(-1),'abort');
    await assert.rejects(out.write(bytes(0)),/closed/);
  }
});

test('Cancelling a private export cleans up even if abort rejects, with no double abort',async()=>{
  const {env,state}=storage(),out=await openCinemaOutput(false,env);
  await out.write(bytes(1,2));
  state.faults.abort=new Error('Writer already stopped');
  await out.abort();await out.abort();
  assert.equal(state.actions.filter(s=>s==='abort').length,1);
  assert.equal(state.files.size,0);
  assert(!state.actions.includes('commit'));
  await assert.rejects(out.write(bytes(1)),/closed/);
  await assert.rejects(out.patch(0,bytes(1)),/closed/);
  await assert.rejects(out.finish(),/closed/);
  const blob=await openCinemaOutput(false,{});
  await blob.write(bytes(1));
  await blob.abort();
  await assert.rejects(blob.write(bytes(2)),/closed/);
  await assert.rejects(blob.finish(),/closed/);
});

test('Truncated or unreadable private movies are rejected and released after writer close',async()=>{
  for(const truncate of [true,false]){
    const {env,state}=storage(),out=await openCinemaOutput(false,env);
    state.truncate=truncate;
    if(!truncate)state.faults.read=new Error('Read failed');
    await out.write(bytes(1,2,3));
    await assert.rejects(out.finish(),truncate?/Incomplete/:/Read failed/);
    await out.abort();
    assert(!state.actions.includes('abort'));
    assert.equal(state.files.size,0);
  }
});
