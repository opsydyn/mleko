// Muted integration tests only. Reuse the project's local recording and
// keep edits in memory. No synthesizer, external assets or saved test audio.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
async function run(name,args,{input}) {
  const child=spawn(name,args,{stdio:[input?'pipe':'ignore','pipe','inherit']});
  if (input) child.stdin.end(input);
  const chunks=[];
  child.stdout.on('data',x=>chunks.push(x));
  const [status]=await once(child,'close');
  if (status!==0) throw Error(name+' failed');
  return Buffer.concat(chunks);
}
import {fileURLToPath, pathToFileURL} from 'node:url';

const rate = 48000;
const path = fileURLToPath(new URL('../assets/loop.mp3',import.meta.url));
const source = await run('ffmpeg',['-v','error','-i',path,'-ar',String(rate),
  '-ac','2','-f','f32le','pipe:1'],{});
const excerpt = (at,length) => source.subarray(Math.round(at*rate)*8,Math.round((at+length)*rate)*8);
const raw = ['-f','f32le','-ar',String(rate),'-ac','2','-i','pipe:0'];
const filter = (input,params) => run('ffmpeg',['-v','error',...raw,'-af',params,
  '-f','f32le','pipe:1'],{input});

export async function fixture({start=0.23,length=3.58,at=7.82,speed=1.2,shift=3,layer=0,eq='',
                         other=false,local=false}={}) {
  const reference = excerpt(start,length);
  const original = other ? excerpt(13.27,length) : reference;
  const process = (part,tempo) => {
    const filters=[];
    if (tempo!==1 || shift) filters.push('rubberband=tempo='+tempo+':pitch='+2**(shift/12));
    if (eq) filters.push(eq);
    return filters.length ? filter(part,filters.join(',')) : part;
  };
  const middle = Math.floor(original.length/16)*8;
  const returned = local ? Buffer.concat([await process(original.subarray(0,middle),speed*1.08),
    await process(original.subarray(middle),speed/1.08)]) : await process(original,speed);
  const before = excerpt(0,at);
  const data = Buffer.concat([before,returned,Buffer.alloc(rate*8)]);
  if (layer) {
    const backing = excerpt(16,returned.length/(rate*8));
    for(let i=0;i<Math.min(returned.length,backing.length);i+=4)
      data.writeFloatLE((returned.readFloatLE(i)+backing.readFloatLE(i)*layer)/(1+layer),before.length+i);
  }
  return {data,at:before.length/(8*rate),duration:returned.length/(8*rate)};
}

export function channels(buffer) {
  const pcm = new Float32Array(buffer.buffer,buffer.byteOffset,buffer.length/4);
  return [0,1].map(k => Float32Array.from({length:pcm.length/2},(_,i)=>pcm[2*i+k]));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const {data}=await fixture({layer:0.26,eq:'highpass=f=95'});
  const wav = await run('ffmpeg',['-v','error',...raw,'-f','wav','pipe:1'],
    {input:data});
  // FFmpeg cannot seek back on stdout. Finalize the RIFF and data sizes.
  const offset = wav.indexOf('data',36);
  if (offset < 0) throw Error('Missing WAV audio chunk');
  wav.writeUInt32LE(wav.length-8,4);
  wav.writeUInt32LE(wav.length-offset-8,offset+4);
  process.stdout.write(wav);
}
