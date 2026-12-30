import {createCarbonMatroska} from './carbon-matroska.mjs';

// Render on the recording's sample clock. The encoder, paint and disk may
// run at different speeds. None of them is allowed to advance the timeline.
export async function renderCarbonFilm({clock,take,score,includeScore=true,write,patch,paint,progress,signal,
  muxer=createCarbonMatroska,Encoder=globalThis.VideoEncoder,Frame=globalThis.VideoFrame}){
  const {frames,sampleRate,blob}=take,header=blob.size-frames*6;
  const {count}=clock;
  if((header!==44&&header!==80)||!Number.isSafeInteger(count)||count<1)
    throw Error('Expected a complete stereo recording and video clock.');
  if(!Encoder?.isConfigSupported||!Frame)
    throw Error('Video export needs WebCodecs. Try a current Chromium browser on localhost or HTTPS.');

  // Each slot owns at most one encoded packet. A flush is a barrier for
  // delayed callbacks, including the final partial batch. Do not use
  // encodeQueueSize alone, since it excludes frames held by the codec.
  const batch=6,slots=new Map();
  let encoder,codec,failure,rejectFlush;
  function fail(error){
    failure??=error;
    rejectFlush?.(failure);
  }
  function cancel(){fail(signal.reason??new DOMException('Export cancelled','AbortError'));}
  function check(){
    if(signal?.aborted)cancel();
    if(failure)throw failure;
  }
  function output(chunk){
    if(failure)return;
    const slot=slots.get(chunk.timestamp);
    if(!slot||slot.bytes||!chunk.byteLength){
      fail(Error('Video encoder returned an invalid frame at '+chunk.timestamp+' µs.'));
      return;
    }
    try{
      slot.key=chunk.type==='key';
      slot.bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(slot.bytes);
    }catch(error){fail(error);}
  }

  let peakBatch=0,peakQueue=0,keyframes=0,audioReads=0,consumed=0;
  const config={width:1920,height:1080,framerate:60,bitrate:20000000,latencyMode:'realtime'};
  signal?.addEventListener('abort',cancel,{once:true});
  try{
    for(const name of ['vp09.00.41.08','vp8']){
      check();
      const options={...config,codec:name};
      const support=await Encoder.isConfigSupported(options).catch(()=>null);
      check();
      if(!support?.supported)continue;
      const candidate=new Encoder({output,error:fail});
      try{candidate.configure(options);}
      catch{if(candidate.state!=='closed')candidate.close();continue;}
      encoder=candidate;codec=name==='vp8'?'vp8':'vp9';
      break;
    }
    if(!encoder)throw Error('This device has no supported VP9 or VP8 encoder for 1080p60.');
    check();
    const mux=await muxer({write,patch,frames,sampleRate,codec,score:includeScore?score:undefined,includeScore,clock});
    let audio,first=0;
    progress?.(0,codec);
    for(let i=0;i<count;i+=batch){
      check();
      // A single audio read covers up to 60 pictures. The last slice can
      // contain just one stereo sample. Never read or expand the whole WAV.
      if(i%60===0){
        first=consumed;
        const length=Math.min(sampleRate,frames-first)*6;
        const begin=header+first*6;
        audio=new Uint8Array(await blob.slice(begin,begin+length).arrayBuffer());
        check();
        if(audio.byteLength!==length)throw Error('Incomplete stereo recording.');
        audioReads++;
      }
      const end=Math.min(i+batch,count);
      for(let j=i;j<end;j++){
        check();
        const row=clock.at(j);
        const canvas=await paint(j,row.sample);
        check();
        if(canvas.width!==config.width||canvas.height!==config.height)
          throw Error('The movie surface must be 1920 × 1080.');
        const frame=new Frame(canvas,{timestamp:row.us,duration:Math.max(1,row.duration)});
        try{
          slots.set(row.us,{sample:row.sample});
          encoder.encode(frame,{keyFrame:j%120===0});
          peakQueue=Math.max(peakQueue,encoder.encodeQueueSize);
        }finally{frame.close();}
      }
      check();
      peakBatch=Math.max(peakBatch,slots.size);
      try{
        await new Promise((resolve,reject)=>{
          rejectFlush=reject;
          encoder.flush().then(resolve,reject);
        });
      }finally{rejectFlush=null;}
      check();
      for(let j=i;j<end;j++){
        const row=slots.get(clock.at(j).us);
        if(!row?.bytes || (!j&&!row.key))throw Error('Video encoder omitted frame '+j+'. Export stopped.');
        if(row.key)keyframes++;
        const until=j+1<count?clock.at(j+1).sample:frames;
        if(row.sample!==consumed || until<=consumed || (until-first)*6>audio.length)
          throw Error('The movie clock does not match the stereo recording.');
        const pcm=audio.subarray((consumed-first)*6,(until-first)*6);
        await mux.add(j,row.key,row.bytes,pcm);
        check();
        consumed=until;
      }
      slots.clear();
      if(end<count)progress?.(end,codec);
    }
    if(consumed!==frames)throw Error('Incomplete stereo soundtrack.');
    await mux.finish();
    check();
    progress?.(count,codec);
    return {frames:count,codec,keyframes,peakBatch,peakQueue,audioReads,audioFrames:consumed};
  }catch(error){
    throw failure??error;
  }finally{
    signal?.removeEventListener('abort',cancel);
    if(encoder&&encoder.state!=='closed')encoder.close();
    slots.clear();
  }
}
