// Fixed WASM cache for simultaneous audio, gesture and master clocks. The
// native lookup sees just one 512-row page plus its interpolation endpoint.
// Compiling another clock validates in an independent scratch page. No PCM
// or other timeline needs moving, even after a seek or a preview switch.
export function createCarbonSync(wasm,reserve,refreshViews){
  const block=512,slots=32,stride=3*(block+1),resident=Array(slots);
  const pages=reserve(Float64Array,slots*stride);
  const scratch=reserve(Float64Array,stride),header=reserve(Uint8Array,80);
  let next=0;
  function packet(previous,count,total){
    return wasm.mleko_sync_packet(previous,count,total)===1;
  }
  function offset(startFrame,sampleRate,seconds){
    const value=wasm.mleko_sync_offset(startFrame,sampleRate,seconds);
    if(!Number.isSafeInteger(value))throw RangeError('Invalid recording time or sample rate');
    return value;
  }
  function wavHeader(frames,sampleRate){
    refreshViews();
    const length=wasm.mleko_sync_wav(frames,sampleRate,header.ptr,header.size);
    if(!length)throw RangeError('Invalid stereo take length or sample rate');
    return header.view.slice(0,length);
  }
  // One reusable output row. Return values are copied before the next
  // lookup so multiple renders and seeks can share this engine safely.
  const film=reserve(Float64Array,3);
  function video(frames,rate){
    if(!Number.isSafeInteger(frames)||!Number.isSafeInteger(rate))
      throw RangeError('Expected integer recording length and sample rate');
    const count=wasm.mleko_sync_video_count(frames,rate);
    if(!count)throw RangeError('Invalid recording length, sample rate or video duration');
    function at(index){
      refreshViews();
      if(!Number.isSafeInteger(index)||!wasm.mleko_sync_video_frame(frames,rate,index,film.ptr,film.size))
        throw RangeError('Video frame outside the recording');
      const [sample,us,duration]=film.view;
      return {sample,us,duration};
    }
    return Object.freeze({count,at});
  }
  // The live clock has no predicted take length. A caller can request
  // at(i+1) to slice audio through the end of picture i, but must only
  // commit indices below ready(). At STOP use video() for the clipped tail.
  function live(rate){
    if(!Number.isSafeInteger(rate)||wasm.mleko_sync_ready(0,rate,0)!==0)
      throw RangeError('Invalid live recording sample rate');
    function ready(frames,final=false){
      if(!Number.isSafeInteger(frames)||typeof final!=='boolean')
        throw RangeError('Expected integer sample count and boolean final flag');
      const count=wasm.mleko_sync_ready(frames,rate,Number(final));
      if(count<0)throw RangeError('Invalid delivered stereo length');
      return count;
    }
    function at(index){
      refreshViews();
      if(!Number.isSafeInteger(index)||!wasm.mleko_sync_live_frame(rate,index,film.ptr,film.size))
        throw RangeError('Invalid live picture index');
      const [sample,us,duration]=film.view;
      return {sample,us,duration};
    }
    return Object.freeze({ready,at});
  }
  function timeline(data,totalFrames){
    if(!(data instanceof Float64Array)||!data.length||data.length%3||
       !Number.isSafeInteger(totalFrames)||totalFrames<=0)
      throw RangeError('Expected clock triples and a positive recording length');
    const rows=new Float64Array(data),count=rows.length/3;
    if(rows[0]!==0)throw RangeError('A take clock must start at frame zero');
    refreshViews();
    // Validate overlapping pages so ordering is also checked across seams.
    for(let i=0;i<rows.length;i+=3*block){
      const page=rows.subarray(i,i+stride);
      scratch.view.set(page);
      if(!wasm.mleko_sync_validate(scratch.ptr,page.length,totalFrames))
        throw RangeError('Invalid clock anchor near row '+(i/3+1));
    }
    const identity={};
    let slot=-1,from=0,until=0,length=0;
    return function beatAt(frame){
      if(!Number.isFinite(frame))throw RangeError('Expected a finite frame');
      frame=Math.max(0,Math.min(frame,totalFrames));
      refreshViews();
      if(slot<0||resident[slot]!==identity||frame<from||frame>=until){
        let lo=0,hi=Math.ceil(count/block);
        while(hi-lo>1){
          const mid=lo+Math.floor((hi-lo)/2);
          if(rows[mid*block*3]<=frame)lo=mid;
          else hi=mid;
        }
        // Only a tiny identity token survives an unused closure. Recycle a
        // slot when needed. A retained closure can always reload its page.
        if(slot<0||resident[slot]!==identity){
          slot=next;next=(next+1)%slots;
          resident[slot]=identity;
        }
        const start=lo*block*3,end=start+block*3;
        from=rows[start];until=rows[end]??Infinity;
        const page=rows.subarray(start,end+3);
        pages.view.set(page,slot*stride);
        length=page.length;
      }
      const beat=wasm.mleko_sync_beat(pages.ptr+slot*stride*8,length,frame);
      if(!(beat>=0))throw RangeError('Invalid take clock lookup');
      return beat;
    };
  }
  return Object.freeze({packet,offset,wavHeader,timeline,video,live});
}
