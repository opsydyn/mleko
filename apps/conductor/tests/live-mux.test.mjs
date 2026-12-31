import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonMatroska} from '../src/carbon-matroska.mjs';

const {sync}=await makeEngine(readFileSync(new URL('../dist/mleko.wasm',import.meta.url)),{events:[],kicks:[]});
const score='score "Live ∆" { # Capture 🎬\n}\n';
const packet=Uint8Array.of(90,1,2,3);
const file=()=>{
  const parts=[];
  let patched=false;
  return {
    write:bytes=>{assert(!patched);parts.push(Buffer.from(bytes));},
    patch:(offset,bytes)=>{
      assert(!patched&&offset+bytes.length<=parts[0].length);
      parts[0].set(bytes,offset);
      patched=true;
    },
    get size(){return parts.reduce((n,p)=>n+p.length,0);},
    get patched(){return patched;},
    read:()=>Buffer.concat(parts)
  };
};

async function record({sampleRate=48000,frames=sampleRate+17,codec='vp9',avcC,video=packet}={}){
  const sink=file(),live=sync.live(sampleRate);
  const mux=await createCarbonMatroska({live:true,sampleRate,codec,avcC,write:sink.write,patch:sink.patch});
  const header=sink.size;
  const pcm=Buffer.alloc(frames*6);
  for(let i=0;i<pcm.length;i++)pcm[i]=(i*23+19)%256;
  let i=0;
  for(;i<live.ready(frames);i++){
    const point=live.at(i),next=live.at(i+1).sample;
    await mux.add(i,true,video,pcm.subarray(point.sample*6,next*6),point);
  }
  const clock=sync.video(frames,sampleRate);
  if(i<clock.count){
    const point=clock.at(i);
    await mux.add(i,true,video,pcm.subarray(point.sample*6),point);
  }
  if(clock.count>=16)assert(sink.size>header,'video must reach the writer before STOP');
  assert(!sink.patched);
  assert(!sink.read().includes(score));
  const audience=await mux.finish({frames,clock,score});
  assert(sink.patched);
  await assert.rejects(mux.finish({frames,clock,score}),/closed/);
  return {movie:sink.read(),clock,pcm,audience};
}

test('Audience view strips all source bytes, keeps identical clusters and index, and rejects a truncated spool',async()=>{
  const {movie,audience}=await record({sampleRate:44101,frames:44101+236});
  const spool=new Blob([movie]);
  const publicMovie=audience(spool);
  assert.equal(publicMovie.type,'video/x-matroska');
  const clean=Buffer.from(await publicMovie.arrayBuffer());
  assert(!clean.includes('Live.mleko')&&!clean.includes(score)&&!clean.includes('text/plain'));
  assert(!clean.includes(Buffer.from('1941a469','hex')));
  const location=(file,id)=>{
    const origin=file.indexOf(Buffer.from('18538067','hex'))+12;
    assert.equal(file.readBigUInt64BE(origin-8)-(1n<<56n),BigInt(file.length-origin));
    const entry=Buffer.from('53ab84'+id+'53ac88','hex'),index=file.indexOf(entry);
    assert(index>=origin);
    const at=origin+Number(file.readBigUInt64BE(index+entry.length));
    assert.equal(file.toString('hex',at,at+4),id);
    return at;
  };
  const info='1549a966',tracks='1654ae6b',scoreId='1941a469',cues='1c53bb6b';
  for(const id of [info,tracks])assert.equal(location(clean,id),location(movie,id));
  assert.deepEqual(clean.subarray(location(clean,info),location(clean,cues)),
    movie.subarray(location(movie,info),location(movie,scoreId)));
  assert.deepEqual(clean.subarray(location(clean,cues)),movie.subarray(location(movie,cues)));
  assert.throws(()=>audience(spool.slice(0,-1)),/movie length/);
  assert.deepEqual(Buffer.from(await spool.arrayBuffer()),movie);
});

for(const [sampleRate,frames] of [[48000,96000],[44101,44101+735],[11025,11026],[359999,6000]]){
  test('Live appends the final score and patches every top-level offset at '+sampleRate+' Hz',async()=>{
    const {movie,clock}=await record({sampleRate,frames});
    const segment=movie.indexOf(Buffer.from('18538067','hex'))+12;
    assert.equal(movie.readBigUInt64BE(segment-8)-(1n<<56n),BigInt(movie.length-segment));
    for(const id of ['1549a966','1654ae6b','1941a469','1c53bb6b']){
      const signature=Buffer.from('53ab84'+id+'53ac88','hex'),at=movie.indexOf(signature);
      assert(at>=segment);
      const destination=segment+Number(movie.readBigUInt64BE(at+signature.length));
      assert.equal(movie.toString('hex',destination,destination+4),id);
    }
    const duration=movie.indexOf(Buffer.from('448988','hex'))+3;
    const end=clock.at(clock.count-1);
    assert.equal(movie.readDoubleBE(duration),end.us+Math.max(1,end.duration));
    assert(movie.includes('Live.mleko'));
    assert(movie.indexOf(score)>movie.lastIndexOf(Buffer.from('1f43b675','hex')));
    assert(movie.indexOf(score)<movie.lastIndexOf(Buffer.from('1c53bb6b','hex')));
  });
}

test('Live never seals a movie with holes, reordered frames, missing gestures or wrong tail',async()=>{
  const sampleRate=48000,frames=801,clock=sync.video(frames,sampleRate);
  const sink=file(),config={live:true,sampleRate,codec:'vp9',write:sink.write,patch:sink.patch};
  await assert.rejects(createCarbonMatroska({...config,patch:null}),/seekable/);
  await assert.rejects(createCarbonMatroska({...config,codec:'avc',avcC:packet}),/AVC/);
  const mux=await createCarbonMatroska(config);
  const a=clock.at(0),b=clock.at(1),pcm=new Uint8Array(4800),last=new Uint8Array(6);
  await assert.rejects(mux.add(0,false,packet,pcm,a),/keyframe/);
  await assert.rejects(mux.add(0,true,packet,pcm.subarray(6),a),/position/);
  await assert.rejects(mux.add(0,true,packet,pcm,{...a,duration:a.duration-1}),/duration/);
  await mux.add(0,true,packet,pcm,a);
  await assert.rejects(mux.add(0,true,packet,pcm,a),/unexpected/);
  await assert.rejects(mux.add(1,false,packet,last,{...b,us:b.us+1}),/discontinuous/);
  await assert.rejects(mux.add(1,false,packet,last,{...b,sample:b.sample-1}),/discontinuous/);
  await assert.rejects(mux.finish({score,clock,frames}),/incomplete/);
  await mux.add(1,false,packet,last,b);
  await assert.rejects(mux.finish({clock,frames}),/score/);
  await assert.rejects(mux.finish({clock:sync.video(802,sampleRate),score,frames:802}),/recorded take/);
  assert(!sink.patched);
  await mux.finish({score,clock,frames});
  assert(sink.patched);
});

test('Live propagates failed backpatches and cannot publish an incomplete retry',async()=>{
  const clock=sync.video(800,48000);
  const mux=await createCarbonMatroska({live:true,sampleRate:48000,codec:'mjpeg',write(){},patch(){throw Error('quota');}});
  await mux.add(0,true,packet,new Uint8Array(4800),clock.at(0));
  await assert.rejects(mux.finish({frames:800,score,clock}),/quota/);
  await assert.rejects(mux.finish({frames:800,score,clock}),/closed/);
});

// Optional independent decoder tests use a self-generated flat video probe.
// Supply TMPDIR for the transient seekable file used by the score extractor.
if(process.env.LIVE_MUX_PROBE==='1'){
  for(const codec of ['vp8','vp9','mjpeg','avc']){
    test('FFmpeg decodes and extracts live '+codec+' with exact stereo and score',async t=>{
      const ffmpeg=(...args)=>execFileSync('ffmpeg',['-v','error',...args]);
      const format=codec==='mjpeg'?['-c:v','mjpeg','-f','mjpeg']:
        codec==='avc'?['-c:v','libx264','-preset','ultrafast','-movflags','empty_moov+frag_keyframe','-f','mp4']:
        ['-c:v',codec==='vp8'?'libvpx':'libvpx-vp9','-deadline','realtime','-f','ivf'];
      const raw=ffmpeg('-f','lavfi','-i','color=c=0x284264:s=1920x1080:r=60','-frames:v','1',...format,'pipe:1');
      function box(id){
        const offset=raw.indexOf(id);
        assert(offset>=4);
        return raw.subarray(offset+4,offset-4+raw.readUInt32BE(offset-4));
      }
      const video=codec==='avc'?box('mdat'):codec==='mjpeg'?raw:raw.subarray(44);
      const avcC=codec==='avc'?Uint8Array.from(box('avcC')).buffer:undefined;
      const sampleRate=44100,frames=sampleRate/2+37;
      const {movie,pcm,clock,audience}=await record({codec,video,avcC,sampleRate,frames});
      const dir=mkdtempSync(join(tmpdir(),'livesink-'));
      t.after(()=>rmSync(dir,{recursive:true,force:true}));
      const path=join(dir,'take.mkv'),source=join(dir,'score.mleko');
      writeFileSync(path,movie);
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-of','json',
        '-show_entries','stream=codec_name,nb_read_frames,sample_rate,width,height,avg_frame_rate:stream_tags=filename:format=duration',path]));
      const [picture,stereo,attached]=probe.streams;
      assert.equal(picture.codec_name,codec==='avc'?'h264':codec);
      assert.equal(picture.nb_read_frames,String(clock.count));
      assert.equal(picture.width,1920);assert.equal(picture.height,1080);
      assert.equal(picture.avg_frame_rate,'60/1');
      assert.equal(stereo.codec_name,'pcm_s24le');assert.equal(stereo.sample_rate,String(sampleRate));
      assert.equal(Math.round(probe.format.duration*1e6),Math.round(frames*1e6/sampleRate));
      assert.equal(attached.tags.filename,'Live.mleko');
      assert.deepEqual(ffmpeg('-dump_attachment:t:0',source,'-i',path,'-map','0:a','-c:a','copy','-f','s24le','pipe:1'),pcm);
      assert.equal(readFileSync(source,'utf8'),score);
      writeFileSync(path,new Uint8Array(await audience(new Blob([movie])).arrayBuffer()));
      const clean=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-of','json',
        '-show_entries','stream=codec_name,nb_read_frames,sample_rate,width,height,avg_frame_rate:stream_tags=filename:format=duration',path]));
      assert.deepEqual(clean.streams,[picture,stereo]);
      assert.equal(clean.format.duration,probe.format.duration);
      assert.deepEqual(ffmpeg('-i',path,'-map','0:a','-c:a','copy','-f','s24le','pipe:1'),pcm);
    });
  }
}

if(process.env.LIVE_LONG_MUX==='1')test('Live >4 GiB offsets remain exact when the score follows the final packet',async t=>{
  const sampleRate=48000,frames=sampleRate*5000+41,live=sync.live(sampleRate);
  const payload=Buffer.alloc(12000,128),audio=Buffer.alloc(4800);
  let header,size=0,attachmentAt=-1,cuesAt=-1,maxWrite=0;
  const mux=await createCarbonMatroska({live:true,sampleRate,codec:'mjpeg',
    write:data=>{
      if(!header)header=Buffer.from(data);
      const id=Buffer.from(data.buffer,data.byteOffset,data.byteLength).readUInt32BE();
      if(id===0x1941a469)attachmentAt=size;
      if(id===0x1c53bb6b)cuesAt=size;
      size+=data.length;
      maxWrite=Math.max(maxWrite,data.length);
    },
    patch:(offset,data)=>header.set(data,offset)
  });
  for(let i=0;i<live.ready(frames);i++)
    await mux.add(i,true,payload,audio,live.at(i));
  const clock=sync.video(frames,sampleRate),last=clock.count-1;
  await mux.add(last,true,payload,audio.subarray(0,41*6),clock.at(last));
  const audience=await mux.finish({clock,frames,score});
  const origin=header.indexOf(Buffer.from('18538067','hex'))+12;
  assert.equal(header.readBigUInt64BE(origin-8)-(1n<<56n),BigInt(size-origin));
  for(const [id,at] of [['1941a469',attachmentAt],['1c53bb6b',cuesAt]]){
    assert(at>2**32);
    const signature=Buffer.from('53ab84'+id+'53ac88','hex');
    const off=header.indexOf(signature)+signature.length;
    assert.equal(header.readBigUInt64BE(off),BigInt(at-origin));
  }
  assert(maxWrite<=1024*1024);
  // Node 24 native Blob.slice requires uint32 offsets. Model a >4 GiB
  // source by checking the true slice boundaries and returning repeated
  // immutable blocks of the requested size without a second 5 GB buffer.
  const block=new Blob([new Uint8Array(4194304)]);
  const spans=[];
  const file={size,slice(from,to=size){
    spans.push([from,to]);
    const n=to-from;
    return new Blob([...Array(Math.floor(n/block.size)).fill(block),block.slice(0,n%block.size)]);
  }};
  const clean=audience(file);
  assert.deepEqual(spans,[[header.length,attachmentAt],[cuesAt,size]]);
  assert.equal(clean.size,size-(cuesAt-attachmentAt));
  const prefix=Buffer.from(await clean.slice(0,header.length).arrayBuffer());
  assert.equal(prefix.readBigUInt64BE(origin-8)-(1n<<56n),BigInt(clean.size-origin));
  const cueEntry=Buffer.from('53ab841c53bb6b53ac88','hex');
  assert.equal(prefix.readBigUInt64BE(prefix.indexOf(cueEntry)+cueEntry.length),BigInt(attachmentAt-origin));
  t.diagnostic(JSON.stringify({bytes:size,publicBytes:clean.size,frames:clock.count,attachmentAt,cuesAt,maxWrite}));
});
