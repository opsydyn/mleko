// Retain one record per change. Process 64 seconds at a time with eight
// seconds of real context on either side. Scratch space is duration-neutral.
export function createCarbonTonal(wasm,reserve,refreshViews) {
  const stride=256,pad=32,size=stride+pad*2;
  let input,path,output;
  return function detect(chroma,duration) {
    if(!(chroma instanceof Float32Array)||chroma.length%12||
       !Number.isFinite(duration)||duration<0)
      throw RangeError('Expected 20 Hz pitch classes and a finite duration');
    const frames=chroma.length/12;
    if(!frames||!duration)
      return Object.freeze([Object.freeze({time:0,key:-1,confidence:0})]);
    if(!input){
      input=reserve(Float32Array,size*60);
      path=reserve(Float64Array,size*50);
      output=reserve(Float64Array,size*2);
    }
    refreshViews();
    const spans=[];
    const count=Math.ceil(frames/5);
    for(let i=0;i<count;i+=stride){
      const from=Math.max(0,i-pad),to=Math.min(count,i+stride+pad);
      const block=chroma.subarray(from*60,to*60);
      input.view.set(block);
      const rows=wasm.mleko_carbon_tonal(input.ptr,block.length,path.ptr,path.size,output.ptr,output.size);
      if(rows!==to-from)throw Error('Invalid Carbon pitch-class data');
      for(let j=i;j<Math.min(count,i+stride)&&j/4<duration;j++){
        const at=(j-from)*2,key=output.view[at];
        if(spans.at(-1)?.key!==key)spans.push({time:j/4,key,sum:0,count:0});
        const span=spans.at(-1);
        span.sum+=output.view[at+1];
        span.count++;
      }
    }
    return Object.freeze(spans.map(({time,key,sum,count})=>
      Object.freeze({time,key,confidence:sum/count})));
  };
}
