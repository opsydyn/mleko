// Rest reads the existing stereo 10 ms envelope pass. Its grid contains
// actual seconds, not a single BPM estimate. Only Blood selects gaps.
export function createAbsence(wasm, reserve, refreshViews) {
  let hops, grid, work, output;
  const grow = (old, Type, n) =>
    old && old.size >= n ? old : reserve(Type, 2 ** Math.ceil(Math.log2(n)));
  const empty = Object.freeze([]);
  const bands = ['all', 'kick', 'snare', 'accent'];
  return function detect(input, timeline, config) {
    if (!input || !timeline || !config) return empty;
    const {power,low,air,duration} = input;
    if (!power?.length || low?.length !== power.length || air?.length !== power.length ||
        !(duration > 0) || !Number.isFinite(duration)) return empty;
    const {cycle,step,history,threshold,band} = config;
    const selected = bands.indexOf(band);
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 16 ||
        ![0.25,0.5,1].includes(step) || !Number.isInteger(history) || history < 2 || history > 8 ||
        !Number.isFinite(threshold) || threshold < 0.5 || threshold > 1 || selected < 0)
      throw RangeError('Invalid Rest settings');
    const end = Math.min(duration,power.length/100);
    const count = Math.ceil(Math.min(65536,timeline.beatAt(end))/step - 1e-9);
    if (!Number.isFinite(count) || count <= cycle*history/step) return empty;
    const n = Math.min(power.length,Math.ceil(timeline.secondsAt(count*step)*100));
    if (!Number.isFinite(n) || n <= 0) return empty;
    const width = 8+2*history;
    refreshViews();
    grid = grow(grid, Float64Array, count+1);
    hops = grow(hops, Float32Array, n*3);
    work = grow(work, Float64Array, 6*(cycle*history/step+1));
    output = grow(output, Float64Array, width*Math.min(4096,count));
    for (let i=0;i<=count;i++) grid.view[i] = Math.max(0,timeline.secondsAt(i*step));
    hops.view.set(power.subarray(0,n));
    hops.view.set(low.subarray(0,n),n);
    hops.view.set(air.subarray(0,n),2*n);
    const code = wasm.mleko_absence(hops.ptr,n*3,grid.ptr,count+1,cycle,1/step,history,
      threshold,selected,work.ptr,work.size,output.ptr,output.size);
    if (!code || code>4097) throw Error('Invalid Rest measurements');
    return Object.freeze(Array.from({length:code-1},(_,i)=>{
      const row = output.view.slice(i*width,(i+1)*width);
      const [slot,time,kind,confidence,source,sourceTime,expected,observed] = row;
      return Object.freeze({
        beat:timeline.beatAt(time),time,band:bands[kind+1],confidence,
        sourceTime,sourceBeat:timeline.beatAt(sourceTime),
        gridBeat:slot*step,sourceGridBeat:source*step,expected,observed,
        history:Object.freeze(Array.from(row.subarray(8,8+history))),
        historyTimes:Object.freeze(Array.from(row.subarray(8+history))),
      });
    }));
  };
}
