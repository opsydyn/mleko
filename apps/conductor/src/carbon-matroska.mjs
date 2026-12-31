// Streaming Matroska muxer. One cluster per picture keeps 1 µs ticks
// within the signed 16-bit Block timecode range even for fractional-rate
// audio. Batch adjacent clusters to keep disk traffic off the frame clock.
export async function createCarbonMatroska({write,patch,frames,sampleRate,codec,score,clock,live=false,avcC,includeScore=true}){
  function check(ok,reason){if(!ok)throw Error('Cinema MKV: '+reason);}
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  check(typeof write==='function'&&(!patch||typeof patch==='function'),'invalid output');
  check(typeof includeScore==='boolean','invalid movie privacy option');
  check(!live||typeof patch==='function','live recording requires a seekable output');
  check(positive(sampleRate)&&sampleRate>=8000&&sampleRate<=384000,'invalid stereo format');
  const codecs={vp8:'V_VP8',vp9:'V_VP9',mjpeg:'V_MJPEG',avc:'V_MPEG4/ISO/AVC'};
  check(Object.hasOwn(codecs,codec)&&(!avcC||codec==='avc'),'invalid codec');
  if(avcC instanceof ArrayBuffer)avcC=new Uint8Array(avcC);
  check(!avcC||(avcC instanceof Uint8Array&&avcC.length>=7&&avcC[0]===1),'invalid AVC configuration');
  function endpoint(frames,score,clock){
    check(positive(frames)&&(!includeScore||typeof score==='string'),'invalid stereo length or score');
    check(positive(clock?.count)&&clock.count===Math.ceil(frames*60/sampleRate),'invalid frame count');
    const last=clock.at(clock.count-1);
    const stop=last.us+Math.max(1,last.duration);
    check(positive(stop)&&Math.abs(stop-frames/sampleRate*1e6)<=1.5,'invalid clock duration');
    return stop;
  }
  // The first live packet arrives before the final length and score exist.
  // An eight-byte Duration and fixed-width SeekHead allow one short patch.
  const stop=live?0:endpoint(frames,score,clock);

  const encoder=new TextEncoder();
  const bytes=(...args)=>Uint8Array.of(...args);
  // Arithmetic instead of bitwise offsets: byte positions and absolute
  // timestamps routinely exceed 32 bits. Reserve all-one VINTs for unknown.
  function uint(n,width=1){
    check(Number.isSafeInteger(n)&&n>=0,'unsafe integer');
    while(n>=256**width)width++;
    const result=new Uint8Array(width);
    for(let i=width-1;i>=0;i--){result[i]=n%256;n=Math.floor(n/256);}
    return result;
  }
  function size(n,width=1){
    while(n>=2**(width*7)-1)width++;
    const out=uint(n,width);
    out[0]+=2**(8-width);
    return out;
  }
  function join(...parts){
    let length=0;
    for(const part of parts)length+=part.length;
    const result=new Uint8Array(length);
    let offset=0;
    for(const part of parts){result.set(part,offset);offset+=part.length;}
    return result;
  }
  const head=(id,n)=>join(uint(id),size(n));
  const tag=(id,data)=>join(head(id,data.length),data);
  const group=(id,...parts)=>tag(id,join(...parts));
  const number=(id,n,width)=>tag(id,uint(n,width));
  const text=(id,s)=>tag(id,encoder.encode(s));
  function real(id,n){
    const value=new Uint8Array(8);
    new DataView(value.buffer).setFloat64(0,n,false);
    return tag(id,value);
  }

  const ebml=group(0x1a45dfa3,number(0x4286,1),number(0x42f7,1),
    number(0x42f2,4),number(0x42f3,8),text(0x4282,'matroska'),number(0x4287,4),number(0x4285,2));
  const describe=stop=>group(0x1549a966,number(0x2ad7b1,1000),real(0x4489,stop),
    text(0x4d80,'Mleko'),text(0x5741,live?'Conductor Live':'Conductor Cinema'));
  const info=describe(stop);
  const tracks=group(0x1654ae6b,
    group(0xae,number(0xd7,1),number(0x73c5,1),number(0x83,1),number(0x9c,0),
      text(0x86,codecs[codec]),...(avcC?[tag(0x63a2,avcC)]:[]),number(0x23e383,Math.round(1e9/60)),
      group(0xe0,number(0xb0,1920),number(0xba,1080))),
    group(0xae,number(0xd7,2),number(0x73c5,2),number(0x83,2),number(0x9c,0),
      text(0x86,'A_PCM/INT/LIT'),group(0xe1,real(0xb5,sampleRate),number(0x9f,2),number(0x6264,24))));
  // Stream the UTF-8 attachment separately so a large .mleko score is
  // never copied for each enclosing EBML element.
  function attach(score){
    const source=encoder.encode(score);
    const file=join(text(0x466e,live?'Live.mleko':'Cinema.mleko'),text(0x4660,'text/plain'),number(0x46ae,3),head(0x465c,source.length));
    const attachment=join(head(0x61a7,file.length+source.length),file);
    const attachments=join(head(0x1941a469,attachment.length+source.length),attachment);
    return {source,attachments};
  }
  function directory(start,cues,scoreAt=start+info.length+tracks.length,withScore=includeScore){
    const entry=(id,at)=>group(0x4dbb,tag(0x53ab,uint(id)),number(0x53ac,at,8));
    return group(0x114d9b74,entry(0x1549a966,start),entry(0x1654ae6b,start+info.length),
      ...(withScore?[entry(0x1941a469,scoreAt)]:[]),...(patch?[entry(0x1c53bb6b,cues)]:[]));
  }
  const start=directory(0,0).length;
  const unknown=bytes(1,255,255,255,255,255,255,255);
  const {source,attachments}=live||!includeScore?{source:bytes(),attachments:bytes()}:attach(score);
  const header=join(ebml,uint(0x18538067),unknown,directory(start,0),info,tracks,attachments);
  await write(header);
  if(!live&&includeScore)await write(source);
  // Cues and SeekHead offsets are relative to the Segment payload.
  let position=start+info.length+tracks.length+attachments.length+source.length;
  let index=0,prior,finished=false,pending=0,endSample=0,endUs=0;
  const queue=[],cues=[];
  async function flush(){
    if(queue.length)await write(join(...queue));
    queue.length=pending=0;
  }
  async function add(i,key,encoded,pcm,point){
    check(!finished&&i===index&&(live||i<clock.count),'unexpected frame');
    check(typeof key==='boolean'&&(i>0&&codec!=='mjpeg'||key),'expected a keyframe');
    check(encoded instanceof Uint8Array&&encoded.length,'empty video frame');
    check(pcm instanceof Uint8Array&&positive(pcm.length/6),'wrong stereo packet length');
    if(!live)point=clock.at(i);
    check(point?.sample===endSample&&point.us===endUs,'discontinuous stereo or video clock');
    check(Number.isSafeInteger(point.duration)&&point.duration>=0,'invalid frame duration');
    const next=live?{sample:endSample+pcm.length/6,us:endUs+Math.max(1,point.duration)}:
      i+1===clock.count?{sample:frames,us:stop}:clock.at(i+1);
    check(positive(next.sample-point.sample)&&positive(next.us-point.us)&&
      next.us-point.us===Math.max(1,point.duration),'invalid frame interval');
    check(pcm.length===6*(next.sample-point.sample),'wrong stereo packet length');
    if(live){
      // Guard the open-ended stream until the final Blood clock is known.
      // A partial picture is legal only at the end of the take. Its PCM
      // length must explain the clipped time, including sub-µs tails.
      const full=Math.floor((i+1)*sampleRate/60);
      const complete=next.sample===full&&next.us===Math.round((i+1)*1e6/60);
      check(point.sample===Math.floor(i*sampleRate/60)&&point.us===Math.round(i*1e6/60)&&
        (complete||next.sample<=full&&next.us===Math.max(point.us+1,Math.round(next.sample*1e6/sampleRate))),
        'invalid live sample position or duration');
    }
    // Audio can lead video by a fraction of a sample at non-integral rates.
    // Round absolute positions independently, never a cumulative duration.
    const audio=Math.round(point.sample/sampleRate*1e6);
    const base=Math.min(audio,point.us);
    check(Math.abs(audio-point.us)<32768,'invalid stereo timestamp');
    const frame=join(bytes(0x81),uint(point.us-base,2),bytes(0));
    const length=number(0x9b,next.us-point.us);
    const ref=key?bytes():number(0xfb,65536+prior-point.us,2);
    const block=head(0xa1,frame.length+encoded.length);
    const video=head(0xa0,block.length+frame.length+encoded.length+length.length+ref.length);
    const stereo=join(head(0xa3,4+pcm.length),bytes(0x82),uint(audio-base,2),bytes(0x80));
    const time=number(0xe7,base);
    const total=time.length+video.length+block.length+frame.length+encoded.length+length.length+ref.length+stereo.length+pcm.length;
    const cluster=join(head(0x1f43b675,total),time,video,block,frame,encoded,length,ref,stereo,pcm);
    // All JPEGs are random access. One cue per second suffices and
    // prevents the index from retaining a separate object per picture.
    if(key&&(codec!=='mjpeg'||i%60===0))cues.push(group(0xbb,number(0xb3,point.us),group(0xb7,number(0xf7,1),number(0xf1,position))));
    queue.push(cluster);
    position+=cluster.length;
    pending+=cluster.length;
    prior=point.us;endSample=next.sample;endUs=next.us;
    index++;
    if(queue.length>=16||pending>=1024*1024)await flush();
  }
  async function finish(final){
    check(!finished&&index===(live?final?.clock?.count:clock.count),'incomplete or closed movie');
    let scoreAt;
    if(live){
      const end=endpoint(final.frames,final.score,final.clock);
      check(endSample===final.frames&&endUs===end,'live movie does not match the recorded take');
      check(final.clock.at(index-1).us===prior,'wrong final video timestamp');
    }
    finished=true;
    await flush();
    if(live&&includeScore){
      scoreAt=position;
      const {source,attachments}=attach(final.score);
      await write(attachments);
      await write(source);
      position+=attachments.length+source.length;
    }
    // Build the seek table in chunks, even if the encoder made every
    // picture a keyframe. Its location is unknown until the last frame.
    const cueBytes=cues.reduce((sum,cue)=>sum+cue.length,0);
    const cueHeader=head(0x1c53bb6b,cueBytes);
    await write(cueHeader);
    for(let i=0;i<cues.length;i+=4096)await write(join(...cues.slice(i,i+4096)));
    if(patch){
      const length=position+cueHeader.length+cueBytes;
      await patch(ebml.length+4,join(size(length,8),directory(start,position,scoreAt),...(live?[describe(endUs)]:[])));
      // The private live spool puts the score between clusters and cues.
      // Export a second view by slicing out that entire attachment. Replace
      // the removed Seek entry with an EBML Void so existing cluster offsets
      // remain exact even for multi-hour recordings. Never scan media bytes.
      if(live&&includeScore){
        const origin=ebml.length+12;
        const publicLength=length-(position-scoreAt);
        const seek=directory(start,scoreAt,undefined,false);
        const space=tag(0xec,new Uint8Array(start-seek.length-2));
        const prefix=join(ebml,uint(0x18538067),size(publicLength,8),seek,space,describe(endUs),tracks);
        check(prefix.length===header.length,'invalid audience header');
        return blob=>{
          check(blob?.size===origin+length,'incorrect private movie length');
          const clean=new Blob([prefix,blob.slice(prefix.length,origin+scoreAt),
            blob.slice(origin+position)],{type:'video/x-matroska'});
          check(clean.size===origin+publicLength,'incorrect audience movie length');
          return clean;
        };
      }
    }
  }
  return {add,finish};
}
