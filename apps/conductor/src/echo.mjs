// Host glue only. Blood owns search, scoring, path selection and both
// directions of the same musical clock. No PCM survives in the score.
export function createEcho(wasm, reserve, refreshViews) {
  let rms, pitch, grid, rows, winners, output;
  const knots = reserve(Float64Array,65);
  const grow = (old, Type, length) =>
    old && old.size >= length ? old : reserve(Type, 2 ** Math.ceil(Math.log2(length)));

  function map(times, value, inverse) {
    refreshViews();
    knots.view.set(times);
    const n = wasm.mleko_echo_map(knots.ptr, times.length, value, Number(inverse));
    if (!(n >= 0)) throw RangeError('Invalid Refrain alignment');
    return n;
  }

  function detect(features, timeline, config, measurements) {
    const {power, low, air, chroma, duration} = features;
    const {span, step, threshold, follow:{tempo,key,arrangement}} = config;
    const n = power.length, count = chroma.length/12;
    const beats = Math.min(65536,Math.floor(timeline.beatAt(duration)+1e-8));
    if (beats < span || count < 28) return [];
    refreshViews();
    rms = grow(rms, Float32Array, n*3);
    pitch = grow(pitch, Float32Array, chroma.length);
    grid = grow(grid, Float64Array, beats+1);
    rows = grow(rows, Float64Array, count*18);
    winners = grow(winners, Float64Array, count*8);
    const width = span+14;
    output = grow(output, Float64Array, width*Math.min(1024, Math.floor(count/12)));
    rms.view.set(power);
    rms.view.set(low,n);
    rms.view.set(air,2*n);
    pitch.view.set(chroma);
    for (let i=0;i<=beats;i++) grid.view[i] = Math.max(0,timeline.secondsAt(i));
    const code = wasm.mleko_echo_find(rms.ptr,n*3,pitch.ptr,chroma.length,grid.ptr,beats+1,
      duration,span,step,tempo,key,arrangement,threshold,
      rows.ptr,rows.size,winners.ptr,winners.size,output.ptr,output.size);
    if (!code || code > 1025) throw Error('Invalid Refrain search');
    const changes = measurements.changes = new Float64Array(5*(code-1));
    return Array.from({length:code-1},(_,i)=>{
      const row = output.view.slice(i*width,(i+1)*width);
      const [from,similarity,semitones,tonal,difference,rhythm,harmony,speed] = row;
      changes.set(row.subarray(8,13),5*i);
      const times = Object.freeze(Array.from(row.subarray(13)));
      const midpoint = map(times,span*0.5,false);
      const alignment = Object.freeze({times,midpoint,tempo:speed,semitones,tonal:!!tonal,
        transpose:semitones/6,arrangement:difference,rhythm,harmony});
      const start = times[0], end = times[span], at = timeline.beatAt(start);
      return {from,at,beats:span,returnBeats:timeline.beatAt(end)-at,similarity,start,end,alignment};
    });
  }
  return {detect,map};
}
