// Bounded per-deck Wasm workspace. Only the neighbourhood of each grain
// crosses the boundary. Sources and separated roles may be paged.
export function createCarbonStretch(wasm, reserve, refreshViews) {
  const hop = 960, rate = 48000, width = 5 * hop;
  const input = reserve(Float32Array, 2 * width);
  const tail = reserve(Float32Array, 2 * hop);
  const output = reserve(Float32Array, 2 * hop);
  // Only shifted decks need the larger source window and resampling bank.
  let raw, tuned, bank, bankShift, pitch, spectrum, residual, bass;
  let passes;
  function workspace(colour, low, separate) {
    if (separate && !passes) {
      passes = {
        history: Array.from({length:3},()=>reserve(Float32Array,6*hop)),
        work:reserve(Float32Array,16*hop), dst:reserve(Float32Array,4*hop)
      };
    }
    if (colour && !spectrum) {
      spectrum = reserve(Float64Array, 11264);
      residual = reserve(Float32Array, 2 * hop);
    }
    if (low && !bass) bass = reserve(Float32Array, 20160);
    refreshViews();
  }
  function prepare(shift) {
    if (!bank) {
      raw = reserve(Float32Array, 24 * hop);
      tuned = reserve(Float32Array, 16 * hop);
      bank = reserve(Float32Array, 512 * 32);
      refreshViews();
    }
    if (bankShift !== shift) {
      const kernel = Number.isInteger(shift) ? wasm.mleko_carbon_kernel : wasm.mleko_carbon_glide_kernel;
      pitch = kernel(shift, bank.ptr, bank.size);
      if (!pitch) throw Error('Invalid Carbon pitch kernel');
      bankShift = shift;
    }
  }

  return function attach(buffer) {
    if (buffer?.sampleRate !== rate || !(buffer?.length > 0) || !(buffer.numberOfChannels >= 1))
      throw RangeError('Carbon stretch requires decoded 48 kHz audio');
    // A fresh deck using the same workspace must not inherit an old tail.
    const saved = new Float32Array(2 * hop);
    // Voices may alternate on the same Wasm workspace. Only the small
    // overlap histories persist between calls, including tile boundaries.
    const colourTail = new Float32Array(2 * hop);
    const lowTail = new Float32Array(4 * hop);
    let histories, tile;
    let last = null, next = null, pending = false;
    function reset() {
      last = next = null;
      saved.fill(0);
      colourTail.fill(0);
      lowTail.fill(0);
      pending = false;
      if(histories)for(const history of histories)history.fill(0);
    }
    // Only the transport opts in. It copies each borrowed channel into a
    // Web Audio buffer before requesting another tile on this attachment.
    // Other callers retain ownership of their returned Float32Arrays.
    function render(positions,phrase=false,shifts=undefined,glide=false,timbre=undefined,compare=false,parts=undefined,reuse=false,region=undefined) {
      if(region && !(Number.isInteger(region.start) && Number.isInteger(region.end) &&
          region.start>=0 && region.start<region.end && region.end<=buffer.length))
        throw RangeError('Invalid Carbon loop frame range');
      const count = positions?.length;
      if (!Number.isInteger(count) || count < 1 || count > 128)
        throw RangeError('Use 1 to 128 Carbon grain positions');
      if (shifts !== undefined && shifts?.length !== count)
        throw RangeError('Expected one semitone offset per Carbon grain');
      for (let i = 0; i < count; i++) {
        if (shifts !== undefined && (!Number.isFinite(shifts[i]) || (!glide && !Number.isInteger(shifts[i])) || Math.abs(shifts[i]) > 6))
          throw RangeError('Carbon tuning requires whole semitones from -6 to 6');
        if (!Number.isFinite(positions[i]) || Math.abs(positions[i]) > Number.MAX_SAFE_INTEGER / rate)
          throw RangeError('Invalid Carbon grain position');
      }
      // Browsers may detach channel views when an AudioBuffer is
      // acquired by a source node. Borrow the current views for this block.
      const left = buffer.getChannelData(0);
      const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
      const policy = compare || timbre?.enabled ? timbre : null;
      if (policy && ![policy.formants,policy.bass,policy.transients].every(n=>n>=0 && n<=1 && Number.isFinite(n)))
        throw RangeError('Carbon Timbre strengths must be between zero and one');
      const low = policy?.bass > 0;
      const colour = policy?.formants > 0;
      const process = colour && (pending || shifts?.some(s=>s!==0));
      // The fourth channel is the exact complementary signal after
      // projection. Do not estimate independent lags or pitch curves.
      if (parts && (parts.length!==4 || parts.some(p=>
        p.readResidual ? p.length!==buffer.length :
        p.left.length!==buffer.length || p.right.length!==buffer.length)))
        throw RangeError('Expected four stereo components aligned with the source');
      workspace(process,low,!!parts);
      if (parts) {
        histories ??= passes.history.map(h=>new Float32Array(h.size));
        passes.history.forEach((h,j)=>h.view.set(histories[j]));
      } else histories=undefined;
      const channels=compare?4:2;
      let result=reuse?tile:null;
      if(!result || result.length!==channels || result[0].length!==count*hop || !!result.parts!==!!parts){
        const allocate=()=>Array.from({length:channels},()=>new Float32Array(count*hop));
        result=allocate();
        if(parts)result.parts=parts.map(allocate);
        if(reuse)tile=result;
      }
      const layers=result.parts;
      if (low) bass.view.set(lowTail);
      else lowTail.fill(0);
      if (process) residual.view.set(colourTail);
      else { colourTail.fill(0); pending = false; }
      tail.view.set(saved);
      const [l,r,dl,dr]=result;
      for (let i = 0; i < count; i++) {
        const exact = positions[i] * rate;
        const centre = Math.round(exact);
        const shift = shifts?.[i] ?? 0;
        if (shift) prepare(shift);
        const source = shift ? raw : input;
        const plane = shift ? 12 * hop : width;
        const first = centre - (shift ? 2112 : hop), stop = first + plane;
        const at = i * hop;
        if (centre >= buffer.length || centre <= -hop) {
          // A track can finish part way through a scheduled chunk.
          // Silence the skipped grains even on a recycled tile.
          if(reuse){
            for(const lane of result)lane.fill(0,at,at+hop);
            if(layers)for(const layer of layers)for(const lane of layer)lane.fill(0,at,at+hop);
          }
          last = next = null;
          continue;
        }
        const speed = last === null ? 1 : (exact - last) / hop;
        const wrap = speed < 0.25 || speed > 2.25;
        const mode = last === null ? 0 : wrap ? (phrase?4:2) : !shift && next === centre && Math.abs(speed-1) < 1e-7 ? 3 : 1;
        // Grains straddle their 20 ms trigger and the tuning filter can
        // read even further ahead. Keep all input planes inside the cut.
        // Reflect the small overhang at each edge rather than splicing a
        // discontinuity into a grain. Blood crossfades at the clock wrap.
        const begin=region && centre>=region.start?region.start:0;
        const end=region?.end??buffer.length;
        const lo = Math.max(begin, first), hi = Math.min(stop, end);
        if (first < 0 || stop > buffer.length) source.view.fill(0);
        function sample(laneL,laneR,part) {
          function copy(at,base,length,reverse=false){
            if(length<1)return;
            const pos=at-first;
            if(part){
              part.readResidual(0,base,source.view.subarray(pos,pos+length));
              part.readResidual(1,base,source.view.subarray(plane+pos,plane+pos+length));
            }else{
              source.view.set(laneL.subarray(base,base+length),pos);
              source.view.set(laneR.subarray(base,base+length),pos+plane);
            }
            if(reverse){
              source.view.subarray(pos,pos+length).reverse();
              source.view.subarray(plane+pos,plane+pos+length).reverse();
            }
          }
          copy(lo,lo,hi-lo);
          if(region && (first<begin || stop>end)){
            // Reflect runs of contiguous samples. A streamed channel has no
            // random indexed reads, and a loop may be shorter than a grain.
            const width=end-begin,period=width*2;
            function reflect(a,b){
              let j=a;
              while(j<b&&j-a<period){
                const offset=((j-begin)%period+period)%period;
                const reverse=offset>=width;
                const length=Math.min(b-j,a+period-j,(reverse?period:width)-offset);
                copy(j,begin+(reverse?period-offset-length:offset),length,reverse);
                j+=length;
              }
              while(j<b){
                const n=Math.min(j-a,b-j);
                source.view.copyWithin(j-first,a-first,a-first+n);
                source.view.copyWithin(plane+j-first,plane+a-first,plane+a-first+n);
                j+=n;
              }
            }
            if(centre>=region.start)reflect(first,lo);
            reflect(Math.max(first,hi),stop);
          }
          if (shift && wasm.mleko_carbon_resample(raw.ptr,raw.size,bank.ptr,bank.size,
              pitch,exact-centre,tuned.ptr,tuned.size) !== 8 * hop)
            throw Error('Invalid Carbon resampling block');
        }
        sample(left,right);
        const block = shift ? tuned : input;
        const ratio = wrap ? 1 : shift ? speed / pitch : speed;
        const pos = wasm.mleko_carbon_stretch(block.ptr,block.size,ratio,mode,
          tail.ptr,tail.size,output.ptr,output.size);
        if (!pos) throw Error('Invalid Carbon stretch frame');
        if (compare) {
          l.set(output.view.subarray(0,hop),at);
          r.set(output.view.subarray(hop),at);
        }
        if (low && !wasm.mleko_carbon_bass(block.ptr,block.size,ratio,mode,pos,policy.bass,
              bass.ptr,bass.size,output.ptr,output.size))
          throw Error('Invalid Carbon bass frame');
        if (process && (shift || pending)) {
          const status = wasm.mleko_carbon_colour(block.ptr,block.size,pos,mode,shift ? pitch : 1,
            policy.formants,policy.transients,spectrum.ptr,spectrum.size,
            residual.ptr,residual.size,output.ptr,output.size);
          if (!status) throw Error('Invalid Carbon formant frame');
          pending = status === 2;
        }
        last = exact;
        next = shift ? null : first + pos - 1 + hop;
        if (compare) {
          for (let j = 0; j < hop; j++) {
            dl[at+j] = output.view[j] - l[at+j];
            dr[at+j] = output.view[hop+j] - r[at+j];
          }
        } else {
          l.set(output.view.subarray(0,hop),at);
          r.set(output.view.subarray(hop),at);
        }
        if (layers) {
          const sums=result;
          for(let k=0;k<3;k++) {
            const part=parts[k];
            if(part.readResidual)sample(null,null,part);
            else sample(part.left,part.right);
            const {history,work,dst}=passes, h=history[k];
            if (!wasm.mleko_carbon_project(block.ptr,block.size,pos,low?bass.view[20159]:pos,mode,
                low?policy.bass:0,Number(pending),spectrum?.ptr??0,spectrum?.size??0,
                h.ptr,h.size,work.ptr,work.size,dst.ptr,dst.size))
              throw Error('Invalid Carbon component projection');
            for(let c=0;c<sums.length;c++){
              const lane=layers[k][c];
              lane.set(dst.view.subarray(c*hop,(c+1)*hop),at);
              if (!compare && policy) for(let j=0;j<hop;j++)lane[at+j]+=dst.view[(c+2)*hop+j];
            }
          }
          for(let c=0;c<sums.length;c++) {
            const a=layers[0][c], b=layers[1][c], d=layers[2][c], rest=layers[3][c];
            for(let j=at;j<at+hop;j++)rest[j]=sums[c][j]-a[j]-b[j]-d[j];
          }
        }
      }
      if (layers) histories.forEach((v,i)=>v.set(passes.history[i].view));
      if (low) lowTail.set(bass.view.subarray(0,4 * hop));
      if (process) colourTail.set(residual.view);
      saved.set(tail.view);
      // The scheduler already renders ahead of the audible playhead. Warm
      // the next source tiles while it plays. On a seek, demand reads still
      // produce identical samples even if this speculative pass is delayed.
      if(reuse){
        const frame=Math.floor(positions[count-1]*rate);
        const next=region&&frame>=region.end-rate/2?region.start:frame;
        if(parts?.[0]?.warm)parts[0].warm(next/rate).catch(()=>{});
        else if(buffer.prefetch&&next<buffer.length){
          const base=Math.max(0,next-8192);
          buffer.prefetch(base,Math.min(buffer.length-base,rate*2)).catch(()=>{});
        }
      }
      return result;
    }
    return Object.freeze({hop,render,reset,get tileBytes(){
      return tile?tile[0].byteLength*tile.length*(1+(tile.parts?.length??0)):0;
    }});
  };
}
